import { App } from "@capacitor/app";
import { ForegroundService, Importance } from "@capawesome-team/capacitor-android-foreground-service";
import { LocalNotifications } from "@capacitor/local-notifications";
import { db } from "../../core/db/db";
import type { ImagineJob } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { useLive } from "../../stores/live";
import { stopAll } from "./chat.service";
import { handleReminderAction, setupReminders } from "../reminders/reminders";

// Mei tetap bekerja di latar belakang (docs/BLUEPRINT.md 15.A).
// - Selama ada jawaban yang berjalan (streaming atau antrean), foreground service aktif dengan
//   notifikasi "Mei sedang menjawab…" dan tombol Hentikan. Android tidak menghentikan prosesnya.
// - Jawaban yang selesai (atau gagal) saat Mei di latar belakang memunculkan notifikasi yang
//   membuka chat-nya.
// - Jawaban yang terputus di latar belakang ditandai, agar Mei bisa menawarkan pengecualian
//   optimasi baterai saat aplikasi dibuka lagi.

const FGS_ID = 7101;
const FGS_CHANNEL = "mei-answering";
const DONE_CHANNEL = "mei-done";
const STOP_BUTTON = 1;
/** Kode error yang menandakan koneksi atau proses terhenti, bukan kesalahan request. */
const KILLED_CODES = new Set(["interrupted", "network", "timeout"]);

let appActive = true;
let fgsRunning = false;
let fgsBody = "";
let onBackgroundFailure: (() => void) | null = null;

export function isAppActive() {
  return appActive;
}

async function setupChannels() {
  await ForegroundService.createNotificationChannel({
    id: FGS_CHANNEL,
    name: "Mei sedang menjawab",
    description: "Tampil selama Mei menyusun jawaban",
    importance: Importance.Low,
  }).catch(() => {});
  await LocalNotifications.createChannel({
    id: DONE_CHANNEL,
    name: "Jawaban selesai",
    description: "Saat Mei selesai menjawab di latar belakang",
    importance: 3,
  }).catch(() => {});
}

/** Izin notifikasi (Android 13+). Diminta saat pertama kali mengirim pesan; di Android 12 ke bawah selalu diizinkan. */
export async function ensureNotificationPermission() {
  if (!isNative) return;
  try {
    const s = await LocalNotifications.checkPermissions();
    if (s.display === "prompt" || s.display === "prompt-with-rationale") await LocalNotifications.requestPermissions();
  } catch {
    // Tidak kritis: tanpa izin, foreground service tetap berjalan, hanya notifikasinya tersembunyi.
  }
}

async function syncService(active: Record<string, string>, imagine: number) {
  const count = Object.keys(active).length;
  if (count === 0 && imagine === 0) {
    if (!fgsRunning) return;
    fgsRunning = false;
    fgsBody = "";
    await ForegroundService.stopForegroundService().catch(() => {});
    return;
  }
  // Imagine (docs/BLUEPRINT.md 15.W) memakai layanan yang sama selama tugas dibuat atau diunduh.
  const parts = [count > 1 ? `${count} percakapan sedang diproses` : "", imagine ? `${imagine} hasil Imagine sedang dibuat` : ""].filter(Boolean);
  const body = parts.join(" · ") || "Ketuk untuk membuka Mei";
  const title = count === 0 ? "Mei sedang membuat…" : "Mei sedang menjawab…";
  if (fgsRunning && `${title}|${body}` === fgsBody) return;
  const opts = {
    id: FGS_ID,
    title,
    body,
    smallIcon: "ic_stat_mei",
    notificationChannelId: FGS_CHANNEL,
    buttons: [{ id: STOP_BUTTON, title: "Hentikan" }],
    silent: true,
  };
  fgsBody = `${title}|${body}`;
  if (fgsRunning) await ForegroundService.updateForegroundService(opts).catch(() => {});
  else {
    fgsRunning = true;
    await ForegroundService.startForegroundService(opts).catch(() => {
      fgsRunning = false;
    });
  }
}

function preview(text: string) {
  const one = text.replace(/[#*_`>|[\]]+/g, "").replace(/\s+/g, " ").trim();
  return one.length > 110 ? `${one.slice(0, 107).trimEnd()}…` : one;
}

/** Dipanggil saat sebuah job selesai. Pesannya sudah tersimpan dengan status akhirnya. */
async function onJobFinished(conversationId: string, messageId: string) {
  if (appActive || messageId === "pending") return;
  const [msg, conv] = await Promise.all([db.messages.get(messageId), db.conversations.get(conversationId)]);
  if (!msg || !conv) return;
  if (msg.status === "stopped") return;
  const failed = msg.status === "error" || msg.status === "interrupted";
  if (failed && msg.error && KILLED_CODES.has(msg.error.code)) onBackgroundFailure?.();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.floor(Math.random() * 1_000_000_000),
        title: failed ? "Jawaban Mei terputus" : "Mei selesai menjawab",
        body: failed ? conv.title : preview(msg.content) || conv.title,
        largeBody: failed ? undefined : preview(msg.content),
        summaryText: conv.title,
        smallIcon: "ic_stat_mei",
        channelId: DONE_CHANNEL,
        autoCancel: true,
        // Tampil seketika; tidak perlu alarm tepat waktu.
        isExactNotification: false,
        extra: { conversationId },
      },
    ],
  }).catch(() => {});
}

/** Notifikasi hasil Imagine yang selesai saat Mei di latar belakang. */
export async function notifyImagineDone(job: ImagineJob) {
  if (!isNative || appActive) return;
  const ok = job.state === "success";
  const what = job.kind === "video" ? "Video" : "Gambar";
  await LocalNotifications.schedule({
    notifications: [
      {
        id: Math.floor(Math.random() * 1_000_000_000),
        title: ok ? `${what} Imagine selesai` : `${what} Imagine gagal`,
        body: ok ? preview(job.prompt) || "Ketuk untuk melihat" : job.failMsg || preview(job.prompt),
        smallIcon: "ic_stat_mei",
        channelId: DONE_CHANNEL,
        autoCancel: true,
        isExactNotification: false,
        extra: { imagineId: job.id },
      },
    ],
  }).catch(() => {});
}

/**
 * Dipasang sekali di AppShell. `open` membuka percakapan; `onFailure` dipanggil saat jawaban
 * terputus di latar belakang (untuk menawarkan pengecualian optimasi baterai).
 */
export function installBackgroundWork(open: (conversationId: string) => void, onFailure: () => void, openImagine: (jobId: string) => void = () => {}): () => void {
  if (!isNative) return () => {};
  onBackgroundFailure = onFailure;
  const handles: Promise<{ remove: () => Promise<void> }>[] = [];
  void setupChannels();
  void setupReminders();

  handles.push(
    App.addListener("appStateChange", ({ isActive }) => {
      appActive = isActive;
    }),
  );
  handles.push(
    ForegroundService.addListener("buttonClicked", ({ buttonId }) => {
      if (buttonId === STOP_BUTTON) void stopAll();
    }),
  );
  handles.push(
    LocalNotifications.addListener("localNotificationActionPerformed", ({ actionId, notification }) => {
      const extra = (notification.extra ?? {}) as { conversationId?: string | null; reminderId?: string; imagineId?: string };
      if (extra.imagineId) return void openImagine(extra.imagineId);
      // Pengingat (docs/BLUEPRINT.md 15.M): tombol Selesai/Tunda/Besok tidak membuka chat.
      if (extra.reminderId) {
        void handleReminderAction(actionId, extra).then((id) => id && open(id));
        return;
      }
      if (extra.conversationId) open(extra.conversationId);
    }),
  );

  let prev = useLive.getState().active;
  let prevImagine = useLive.getState().imagine;
  const unsub = useLive.subscribe((s) => {
    if (s.imagine !== prevImagine) {
      prevImagine = s.imagine;
      if (s.active === prev) return void syncService(s.active, s.imagine);
    }
    if (s.active === prev) return;
    const before = prev;
    prev = s.active;
    void syncService(s.active, s.imagine);
    for (const [conversationId, messageId] of Object.entries(before)) {
      if (!(conversationId in s.active)) void onJobFinished(conversationId, messageId);
    }
  });

  return () => {
    unsub();
    onBackgroundFailure = null;
    for (const h of handles) void h.then((x) => x.remove());
  };
}
