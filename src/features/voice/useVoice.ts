import { useEffect, useRef, useState, type PointerEvent } from "react";
import { haptic } from "../../core/platform/native";
import { Dictation, micReady } from "./dictation";

// Gestur tombol kirim/mic (keputusan 17 Desember 2026, mockup v1.4 nomor 1–4):
// - Ketuk: kirim (jika ada isi), atau petunjuk "Tahan untuk bicara" (jika kosong).
// - Tahan: Mei mendengarkan; teks muncul langsung. Lepas = teks masuk kotak untuk diedit.
// - Geser ke atas saat menahan: terkunci, jari boleh dilepas. Geser ke kiri: batal.

const HOLD_MS = 220;
const LOCK_DY = 70;
const CANCEL_DX = 90;

export type VoiceMode = "idle" | "hold" | "locked";

export interface VoiceState {
  mode: VoiceMode;
  committed: string;
  partial: string;
  level: number;
  startedAt: number;
  /** Geseran jari sejak mulai menahan, untuk umpan balik visual. */
  dx: number;
  dy: number;
}

const IDLE: VoiceState = { mode: "idle", committed: "", partial: "", level: 0, startedAt: 0, dx: 0, dy: 0 };

export function useVoice(opts: {
  enabled: boolean;
  onTap: () => void;
  /** Teks hasil dikte; `send`: langsung kirim (tombol panah saat terkunci). */
  onResult: (text: string, send: boolean) => void;
  onMessage: (text: string) => void;
}) {
  const [state, setState] = useState<VoiceState>(IDLE);
  const dict = useRef<Dictation | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const modeRef = useRef<VoiceMode>("idle");
  const sendAfter = useRef(false);
  const held = useRef(false);
  const cb = useRef(opts);
  useEffect(() => {
    cb.current = opts;
  });

  const setMode = (mode: VoiceMode) => {
    modeRef.current = mode;
    setState((s) => ({ ...s, mode }));
  };

  const begin = async () => {
    const ready = await micReady();
    if (ready !== "ok") {
      modeRef.current = "idle";
      setState(IDLE);
      cb.current.onMessage(ready === "denied" ? "Izin mikrofon ditolak. Bisa diubah di Info aplikasi, bagian Izin." : "Pengenal suara tidak tersedia di HP ini.");
      return;
    }
    // Izin baru saja diminta: jari biasanya sudah dilepas, jadi jangan mulai diam-diam.
    if (modeRef.current === "idle") {
      cb.current.onMessage("Mikrofon siap. Tahan tombolnya untuk bicara.");
      return;
    }
    haptic.tap();
    const d = new Dictation({
      onText: (committed, partial) => setState((s) => ({ ...s, committed, partial })),
      onLevel: (level) => setState((s) => ({ ...s, level })),
      onEnd: (text, error) => {
        dict.current = null;
        const send = sendAfter.current;
        sendAfter.current = false;
        modeRef.current = "idle";
        setState(IDLE);
        if (error) cb.current.onMessage(error);
        if (text) cb.current.onResult(text, send);
      },
    });
    dict.current = d;
    await d.start();
  };

  const cancel = () => {
    haptic.tap();
    void dict.current?.cancel();
    modeRef.current = "idle";
    setState(IDLE);
  };

  const finish = (send = false) => {
    sendAfter.current = send;
    void dict.current?.stop();
  };

  const handlers = {
    onClick: () => {
      // Click setelah menahan (dikte) diabaikan.
      if (held.current) {
        held.current = false;
        return;
      }
      cb.current.onTap();
    },
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      held.current = false;
      if (!cb.current.enabled || modeRef.current !== "idle") return;
      e.currentTarget.setPointerCapture(e.pointerId);
      origin.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        held.current = true;
        modeRef.current = "hold";
        setState({ ...IDLE, mode: "hold", startedAt: Date.now() });
        void begin();
      }, HOLD_MS);
    },
    onPointerMove: (e: PointerEvent<HTMLButtonElement>) => {
      if (modeRef.current !== "hold") return;
      const dx = Math.max(0, origin.current.x - e.clientX);
      const dy = Math.max(0, origin.current.y - e.clientY);
      if (dy > LOCK_DY) {
        haptic.tap();
        setState((s) => ({ ...s, dx: 0, dy: 0 }));
        setMode("locked");
      } else if (dx > CANCEL_DX) {
        cancel();
      } else {
        setState((s) => ({ ...s, dx, dy }));
      }
    },
    onPointerUp: () => {
      if (timer.current) {
        // Ketukan biasa: ditangani di onClick. Kalau kirim dijalankan di sini, tombol berubah
        // menjadi Stop sebelum event click datang, lalu click itu menghentikan jawaban.
        clearTimeout(timer.current);
        timer.current = null;
        return;
      }
      if (modeRef.current === "hold") {
        if (dict.current) finish(false);
        else {
          // Masih menunggu izin atau pengenal siap.
          modeRef.current = "idle";
          setState(IDLE);
        }
      }
    },
    onPointerCancel: () => {
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      if (modeRef.current === "hold") finish(false);
    },
    // Menahan tombol tidak membuka menu konteks atau seleksi.
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  };

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void dict.current?.cancel();
    },
    [],
  );

  return { state, handlers, cancel, finish };
}
