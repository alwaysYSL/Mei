import { LocalNotifications, type Schedule } from "@capacitor/local-notifications";
import { useLiveQuery } from "dexie-react-hooks";
import { db, newId } from "../../core/db/db";
import type { Reminder, ReminderRepeat } from "../../core/db/types";
import { isNative } from "../../core/platform";

// Pengingat (docs/BLUEPRINT.md 15.M; mockup v1.4 nomor 9–11). Notifikasi lokal yang dijadwalkan
// Android sendiri, jadi tetap muncul walau Mei ditutup atau HP dinyalakan ulang. Pengingat berulang
// memakai jadwal berulang bawaan; tunda membuat notifikasi sekali jalan terpisah.

const CHANNEL = "mei-reminder";
const ACTION_TYPE = "mei-reminder";
const HOUR = 3600_000;

export const REPEAT_LABEL: Record<ReminderRepeat, string> = { none: "", daily: "harian", weekly: "mingguan", monthly: "bulanan", yearly: "tahunan" };

/** Id notifikasi: bilangan bulat positif 31-bit yang belum dipakai. */
const notifId = () => 100_000 + Math.floor(Math.random() * 2_000_000_000);

function scheduleFor(r: Pick<Reminder, "at" | "repeat">): Schedule {
  const d = new Date(r.at);
  const time = { hour: d.getHours(), minute: d.getMinutes() };
  switch (r.repeat) {
    case "daily":
      return { on: time, allowWhileIdle: true };
    case "weekly":
      return { on: { weekday: d.getDay() + 1, ...time }, allowWhileIdle: true };
    case "monthly":
      return { on: { day: d.getDate(), ...time }, allowWhileIdle: true };
    case "yearly":
      return { on: { month: d.getMonth() + 1, day: d.getDate(), ...time }, allowWhileIdle: true };
    default:
      return { at: d, allowWhileIdle: true };
  }
}

async function notify(id: number, r: Reminder, schedule: Schedule) {
  await LocalNotifications.schedule({
    notifications: [
      {
        id,
        title: r.title,
        body: r.message || "Ketuk untuk membuka chat",
        smallIcon: "ic_stat_mei",
        channelId: CHANNEL,
        actionTypeId: ACTION_TYPE,
        autoCancel: true,
        schedule,
        extra: { reminderId: r.id, conversationId: r.conversationId },
      },
    ],
  });
}

export async function setupReminders(): Promise<void> {
  if (!isNative) return;
  await LocalNotifications.createChannel({ id: CHANNEL, name: "Pengingat", description: "Pengingat yang dibuat lewat Mei", importance: 4, vibration: true }).catch(() => {});
  await LocalNotifications.registerActionTypes({
    types: [
      {
        id: ACTION_TYPE,
        actions: [
          { id: "done", title: "Selesai" },
          { id: "snooze", title: "Tunda 1 jam" },
          { id: "tomorrow", title: "Besok" },
        ],
      },
    ],
  }).catch(() => {});
}

/** Waktu kejadian berikutnya setelah `from` (untuk tampilan daftar). */
export function nextOccurrence(r: Pick<Reminder, "at" | "repeat">, from = Date.now()): number {
  if (r.repeat === "none" || r.at > from) return r.at;
  const d = new Date(r.at);
  while (d.getTime() <= from) {
    if (r.repeat === "daily") d.setDate(d.getDate() + 1);
    else if (r.repeat === "weekly") d.setDate(d.getDate() + 7);
    else if (r.repeat === "monthly") d.setMonth(d.getMonth() + 1);
    else d.setFullYear(d.getFullYear() + 1);
  }
  return d.getTime();
}

export async function createReminder(v: { title: string; message: string; at: number; repeat: ReminderRepeat; conversationId: string | null }): Promise<Reminder> {
  const r: Reminder = { id: newId(), ...v, status: "pending", notificationId: notifId(), snoozeId: null, createdAt: Date.now(), doneAt: null };
  if (isNative) await notify(r.notificationId, r, scheduleFor(r));
  await db.reminders.add(r);
  return r;
}

/** Menjadwalkan ulang pengingat yang dipulihkan (Urungkan pembatalan). */
export async function restoreReminder(r: Reminder): Promise<void> {
  const fresh = { ...r, notificationId: notifId(), snoozeId: null, status: "pending" as const };
  if (isNative && (fresh.repeat !== "none" || fresh.at > Date.now())) await notify(fresh.notificationId, fresh, scheduleFor(fresh));
  await db.reminders.put(fresh);
}

async function cancelNotifications(r: Reminder) {
  if (!isNative) return;
  const ids = [r.notificationId, r.snoozeId].filter((x): x is number => typeof x === "number").map((id) => ({ id }));
  if (ids.length) await LocalNotifications.cancel({ notifications: ids }).catch(() => {});
}

export async function deleteReminder(id: string): Promise<Reminder | undefined> {
  const r = await db.reminders.get(id);
  if (!r) return undefined;
  await cancelNotifications(r);
  await db.reminders.delete(id);
  return r;
}

/** Selesai: pengingat sekali jalan ditutup; yang berulang tetap berjalan untuk kejadian berikutnya. */
export async function markDone(id: string): Promise<void> {
  const r = await db.reminders.get(id);
  if (!r) return;
  if (r.snoozeId && isNative) await LocalNotifications.cancel({ notifications: [{ id: r.snoozeId }] }).catch(() => {});
  if (r.repeat === "none") {
    await cancelNotifications(r);
    await db.reminders.update(id, { status: "done", doneAt: Date.now(), snoozeId: null });
  } else {
    await db.reminders.update(id, { doneAt: Date.now(), snoozeId: null });
  }
}

export async function markSkipped(id: string): Promise<void> {
  const r = await db.reminders.get(id);
  if (!r) return;
  if (r.repeat === "none") await cancelNotifications(r);
  await db.reminders.update(id, { status: r.repeat === "none" ? "skipped" : r.status, snoozeId: null });
}

export async function snooze(id: string, ms: number): Promise<void> {
  const r = await db.reminders.get(id);
  if (!r) return;
  const snoozeId = r.snoozeId ?? notifId();
  if (isNative) await notify(snoozeId, r, { at: new Date(Date.now() + ms), allowWhileIdle: true });
  await db.reminders.update(id, { snoozeId, ...(r.repeat === "none" ? { at: Date.now() + ms, status: "pending" as const } : {}) });
}

/** Mengubah waktu pengingat dari layar Pengingat. */
export async function reschedule(id: string, at: number, repeat?: ReminderRepeat): Promise<void> {
  const r = await db.reminders.get(id);
  if (!r) return;
  await cancelNotifications(r);
  const next = { ...r, at, repeat: repeat ?? r.repeat, status: "pending" as const, snoozeId: null, notificationId: notifId() };
  if (isNative) await notify(next.notificationId, next, scheduleFor(next));
  await db.reminders.put(next);
}

/** Tombol di notifikasi. Mengembalikan id percakapan jika notifikasinya diketuk (bukan tombol). */
export async function handleReminderAction(actionId: string, extra: { reminderId?: string; conversationId?: string | null }): Promise<string | null> {
  if (!extra.reminderId) return null;
  if (actionId === "done") await markDone(extra.reminderId);
  else if (actionId === "snooze") await snooze(extra.reminderId, HOUR);
  else if (actionId === "tomorrow") await snooze(extra.reminderId, 24 * HOUR);
  else return extra.conversationId ?? null;
  return null;
}

export async function cancelAllReminders(): Promise<void> {
  for (const r of await db.reminders.toArray()) await cancelNotifications(r);
}

export function useReminders(): Reminder[] | undefined {
  return useLiveQuery(() => db.reminders.orderBy("at").toArray(), []);
}

/** Pengelompokan untuk layar Pengingat: yang lewat tanpa ditandai dianggap dilewati. */
export function reminderBucket(r: Reminder, now = Date.now()): "upcoming" | "done" | "skipped" {
  if (r.status === "done") return "done";
  if (r.status === "skipped") return "skipped";
  if (r.repeat === "none" && r.at < now - HOUR) return "skipped";
  return "upcoming";
}
