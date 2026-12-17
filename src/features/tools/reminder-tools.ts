import type { WireTool } from "../../core/api/request-builder";
import { db } from "../../core/db/db";
import type { ReminderRepeat } from "../../core/db/types";
import { isNative } from "../../core/platform";
import { isoLocal } from "../phone/format";
import { createReminder, deleteReminder, nextOccurrence, REPEAT_LABEL, reminderBucket } from "../reminders/reminders";
import { withApproval } from "./phone-tools";
import type { ToolContext, ToolOutcome } from "./registry";

// Alat pengingat (docs/BLUEPRINT.md 15.M). Membuat dan membatalkan lewat kartu persetujuan.

export const REMINDER_TOOLS = new Set(["set_reminder", "list_reminders", "cancel_reminder"]);

export function reminderToolDefinitions(): WireTool[] {
  if (!isNative) return [];
  return [
    {
      type: "function",
      function: {
        name: "set_reminder",
        description: "Create a reminder: a phone notification at a time, optionally repeating. It does not go into the calendar. Needs user approval.",
        parameters: {
          type: "object",
          properties: {
            title: { type: "string", description: 'Short title, e.g. "Bayar listrik".' },
            at: { type: "string", description: 'Local datetime of the (first) reminder, e.g. "2026-12-20T07:00".' },
            message: { type: "string", description: "Optional extra line shown in the notification." },
            repeat: { type: "string", enum: ["none", "daily", "weekly", "monthly", "yearly"], description: "Default none." },
          },
          required: ["title", "at"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "list_reminders",
        description: "List the user's reminders: upcoming, done, and missed.",
        parameters: { type: "object", properties: {} },
      },
    },
    {
      type: "function",
      function: {
        name: "cancel_reminder",
        description: "Delete a reminder. Needs user approval.",
        parameters: { type: "object", properties: { id: { type: "string", description: "Reminder id from list_reminders." } }, required: ["id"] },
      },
    },
  ];
}

export const REMINDER_GUIDE = `- Reminders: use set_reminder for "ingatkan saya …" (a notification,
  not a calendar event; use the calendar only when the user asks for an
  event). Pick a sensible time if the user gives only a day, and say it.`;

const REPEATS: ReminderRepeat[] = ["none", "daily", "weekly", "monthly", "yearly"];

const whenText = (at: number, repeat: ReminderRepeat) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  if (repeat === "daily") return `Setiap hari · ${time}`;
  if (repeat === "weekly") return `Setiap ${d.toLocaleDateString("id-ID", { weekday: "long" })} · ${time}`;
  if (repeat === "monthly") return `Setiap tanggal ${d.getDate()} · ${time}`;
  if (repeat === "yearly") return `Setiap ${d.toLocaleDateString("id-ID", { day: "numeric", month: "long" })} · ${time}`;
  return `${d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short" })} · ${time}`;
};

export async function runReminderTool(name: string, a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "set_reminder") {
      const title = String(a.title ?? "").trim().slice(0, 120);
      if (!title) throw new Error("Title is empty.");
      const at = new Date(String(a.at ?? "").replace(" ", "T")).getTime();
      if (Number.isNaN(at)) throw new Error(`Invalid time: ${String(a.at)}`);
      const repeat = REPEATS.includes(a.repeat as ReminderRepeat) ? (a.repeat as ReminderRepeat) : "none";
      if (repeat === "none" && at < Date.now() - 60_000) throw new Error("That time has already passed.");
      const message = String(a.message ?? "").trim().slice(0, 200);
      const first = nextOccurrence({ at, repeat });
      return await withApproval(
        ctx,
        {
          kind: "calendar",
          op: "reminder-add",
          title: "Buat pengingat",
          subtitle: "Notifikasi di HP ini, tidak masuk kalender",
          items: [{ id: "0", label: title, from: `${whenText(at, repeat)}${repeat !== "none" ? ` · mulai ${new Date(first).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}` : ""}${message ? ` · ${message}` : ""}`, checked: true }],
        },
        async () => {
          const r = await createReminder({ title, message, at, repeat, conversationId: ctx.conversationId ?? null });
          return {
            result: "Pengingat dibuat",
            detail: `${title} · ${whenText(at, repeat)}`,
            failed: [],
            undo: [{ op: "reminder-cancel", id: r.id }],
            details: [`${title} · ${whenText(at, repeat)}`],
            text: `Done: reminder ${r.id.slice(0, 8)} "${title}" at ${isoLocal(first)}${repeat !== "none" ? `, repeating ${repeat}` : ""}.`,
          };
        },
      );
    }
    if (name === "list_reminders") {
      const all = await db.reminders.orderBy("at").toArray();
      if (!all.length) return { content: "No reminders.", step: { status: "done", summary: "Kosong" } };
      const now = Date.now();
      const line = (r: (typeof all)[number]) =>
        `- id ${r.id.slice(0, 8)} · ${r.title} · next ${isoLocal(nextOccurrence(r, now))}${r.repeat !== "none" ? ` · ${r.repeat}` : ""} · ${reminderBucket(r, now)}${r.message ? ` · ${r.message}` : ""}`;
      return { content: all.map(line).join("\n"), step: { status: "done", summary: `${all.length} pengingat` } };
    }
    if (name === "cancel_reminder") {
      const s = String(a.id ?? "").trim();
      const r = (await db.reminders.toArray()).find((x) => x.id === s || x.id.startsWith(s));
      if (!s || !r) throw new Error("No reminder with that id. Use list_reminders.");
      return await withApproval(
        ctx,
        {
          kind: "calendar",
          op: "reminder-cancel",
          title: "Hapus pengingat",
          items: [{ id: "0", label: r.title, from: `${whenText(r.at, r.repeat)}${r.repeat !== "none" ? ` (${REPEAT_LABEL[r.repeat]})` : ""}`, checked: true }],
        },
        async () => {
          const old = await deleteReminder(r.id);
          return {
            result: "Pengingat dihapus",
            detail: r.title,
            failed: [],
            undo: old ? [{ op: "reminder-restore", reminder: old }] : [],
            details: [r.title],
            text: `Done: deleted reminder "${r.title}".`,
          };
        },
      );
    }
    return { content: `Error: unknown tool ${name}.`, step: { status: "error", summary: "Alat tidak dikenal", error: name } };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    const msg = String((e as Error)?.message ?? e);
    return { content: `Error: ${msg}`, step: { status: "error", summary: "Gagal", error: msg } };
  }
}
