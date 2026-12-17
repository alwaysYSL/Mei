import type { PluginListenerHandle } from "@capacitor/core";
import { isNative } from "../../core/platform";
import { MeiSystem } from "../../core/platform/mei-system";

// Dikte untuk composer (docs/BLUEPRINT.md 15.M; mockup v1.4 nomor 1–4). Memakai pengenal suara
// bawaan Android lewat plugin MeiSystem. Android mengakhiri satu sesi saat pengguna diam beberapa
// detik; selama mic masih ditahan atau dikunci, sesi baru dimulai otomatis dan teksnya disambung.

type SpeechEvent = { type: "ready" | "partial" | "final" | "level" | "error"; text?: string; value?: number; code?: number };

interface Plugin {
  speechAvailable(): Promise<{ available: boolean; permission: boolean }>;
  requestMicrophone(): Promise<{ granted: boolean }>;
  startListening(o: { language: string }): Promise<void>;
  stopListening(): Promise<void>;
  cancelListening(): Promise<void>;
  addListener(e: "speech", cb: (ev: SpeechEvent) => void): Promise<PluginListenerHandle>;
}

const Speech = MeiSystem as unknown as Plugin;

/** Kode error SpeechRecognizer: tidak ada suara atau tidak dikenali (normal saat diam). */
const QUIET_ERRORS = new Set([6, 7]);
const ERROR_TEXT: Record<number, string> = {
  1: "Koneksi pengenal suara terputus.",
  2: "Pengenal suara butuh internet.",
  3: "Mikrofon tidak bisa dipakai.",
  4: "Server pengenal suara bermasalah.",
  5: "Pengenal suara gagal.",
  8: "Pengenal suara sedang sibuk.",
  9: "Izin mikrofon belum diberikan.",
  12: "Bahasa Indonesia belum tersedia di pengenal suara HP ini.",
  13: "Bahasa Indonesia belum tersedia di pengenal suara HP ini.",
};

export async function micReady(): Promise<"ok" | "unavailable" | "denied"> {
  if (!isNative) return "unavailable";
  try {
    const s = await Speech.speechAvailable();
    if (!s.available) return "unavailable";
    if (s.permission) return "ok";
    return (await Speech.requestMicrophone()).granted ? "ok" : "denied";
  } catch {
    return "unavailable";
  }
}

export interface DictationCallbacks {
  /** Seluruh teks sejauh ini: yang sudah pasti dan yang masih sementara. */
  onText: (committed: string, partial: string) => void;
  /** Level suara 0–1, untuk gelombang. */
  onLevel: (v: number) => void;
  /** Sesi selesai. `error` jika berhenti karena kegagalan. */
  onEnd: (text: string, error?: string) => void;
}

const join = (a: string, b: string) => (a && b ? `${a} ${b}` : a || b).trim();

export class Dictation {
  private committed = "";
  private partial = "";
  private keepGoing = true;
  private finishing = false;
  private ended = false;
  private handle: Promise<PluginListenerHandle> | null = null;
  private finishTimer: ReturnType<typeof setTimeout> | null = null;

  private cb: DictationCallbacks;

  constructor(cb: DictationCallbacks) {
    this.cb = cb;
  }

  async start() {
    this.handle = Speech.addListener("speech", (ev) => this.onEvent(ev));
    await this.listen();
  }

  private async listen() {
    try {
      await Speech.startListening({ language: "id-ID" });
    } catch (e) {
      this.end(String((e as Error)?.message ?? e));
    }
  }

  private onEvent(ev: SpeechEvent) {
    if (this.ended) return;
    if (ev.type === "partial") {
      this.partial = ev.text ?? "";
      this.cb.onText(this.committed, this.partial);
    } else if (ev.type === "level") {
      // rmsdB kira-kira -2 sampai 10.
      this.cb.onLevel(Math.max(0, Math.min(1, ((ev.value ?? 0) + 2) / 12)));
    } else if (ev.type === "final") {
      this.committed = join(this.committed, ev.text ?? this.partial);
      this.partial = "";
      this.cb.onText(this.committed, "");
      if (this.finishing || !this.keepGoing) this.end();
      else void this.listen();
    } else if (ev.type === "error") {
      const code = ev.code ?? 0;
      if (this.finishing) return this.end();
      if (QUIET_ERRORS.has(code) && this.keepGoing) {
        // Diam terlalu lama: dengarkan lagi selama mic masih ditahan atau dikunci.
        this.committed = join(this.committed, this.partial);
        this.partial = "";
        void this.listen();
        return;
      }
      this.end(QUIET_ERRORS.has(code) ? undefined : (ERROR_TEXT[code] ?? "Pengenal suara gagal."));
    }
  }

  /** Selesai mendengar; teks terakhir masih ditunggu sebentar dari Android. */
  async stop() {
    if (this.ended) return;
    this.keepGoing = false;
    this.finishing = true;
    await Speech.stopListening().catch(() => {});
    this.finishTimer = setTimeout(() => this.end(), 1500);
  }

  /** Batal: teks dibuang. */
  async cancel() {
    this.keepGoing = false;
    this.committed = "";
    this.partial = "";
    await Speech.cancelListening().catch(() => {});
    this.end();
  }

  private end(error?: string) {
    if (this.ended) return;
    this.ended = true;
    if (this.finishTimer) clearTimeout(this.finishTimer);
    void this.handle?.then((h) => h.remove());
    this.cb.onEnd(join(this.committed, this.partial), error);
  }
}
