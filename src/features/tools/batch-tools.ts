import type { WireTool } from "../../core/api/request-builder";
import type { ApprovalItem, UndoOp } from "../../core/db/types";
import { Phone, type PhoneContact, type PhoneEvent } from "../../core/platform/phone";
import { fmtEventWhen } from "../phone/format";
import { baseName, blockedReason, dirName, safeFileName, toAbs, toRel } from "../phone/paths";
import { withApproval, type ExecResult, type PhoneState } from "./phone-tools";
import type { ToolContext, ToolOutcome } from "./registry";

// Alat batch v1.5 (docs/BLUEPRINT.md 15.N; mockup v1.5 nomor 3, 6, 7): ganti nama dengan pola, hapus
// atau ubah banyak acara, tambah dan ubah kontak. Semua lewat kartu persetujuan dan bisa diurungkan.

export const BATCH_TOOLS = new Set(["rename_files", "delete_events", "update_events", "add_contact", "update_contact"]);

const str = (description: string) => ({ type: "string", description });
const fn = (name: string, description: string, properties: Record<string, unknown>, required: string[] = []): WireTool => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

export function batchToolDefinitions(state: PhoneState): WireTool[] {
  const t: WireTool[] = [];
  if (state.files === "on") {
    t.push(
      fn(
        "rename_files",
        "Rename many files with a pattern. Variables: {nama} (old name without extension), {nomor} (1, 2, … padded), {tanggal} (YYYY-MM-DD of the file), {jam} (HHmm), {folder} (parent folder name), {ext}. Files are numbered in date order. Needs user approval.",
        {
          paths: { type: "array", items: { type: "string" }, description: "Files to rename." },
          pattern: str('e.g. "{tanggal}_{nomor}.{ext}" or "Liburan Bali {nomor}.{ext}". If {ext} is missing, the old extension is kept.'),
          start: { type: "integer", description: "First number for {nomor}. Default 1." },
        },
        ["paths", "pattern"],
      ),
    );
  }
  if (state.calendar === "on") {
    t.push(
      fn(
        "delete_events",
        "Delete several calendar events at once. For a repeating event, only the given occurrence is cancelled unless whole_series is true. Needs user approval.",
        {
          events: {
            type: "array",
            items: { type: "object", properties: { id: { type: "integer" }, start: { type: "integer", description: "Start (epoch ms) from list_events, identifies the occurrence." } }, required: ["id"] },
          },
          whole_series: { type: "boolean", description: "Delete entire repeating series. Default false." },
        },
        ["events"],
      ),
      fn(
        "update_events",
        "Change several events at once: shift their time and/or set the location. Repeating events can only be changed as a whole series. Needs user approval.",
        {
          ids: { type: "array", items: { type: "integer" } },
          shift_minutes: { type: "integer", description: "Move start and end by this many minutes (negative = earlier)." },
          location: str("New location. Optional."),
        },
        ["ids"],
      ),
    );
  }
  if (state.contacts === "on") {
    t.push(
      fn(
        "add_contact",
        "Add a new contact to the phone. Search first to avoid duplicates. Needs user approval.",
        {
          name: str("Display name."),
          phones: { type: "array", items: { type: "string" } },
          emails: { type: "array", items: { type: "string" } },
          note: str("Optional, e.g. who this is."),
        },
        ["name"],
      ),
      fn(
        "update_contact",
        "Change one existing contact: rename, replace or add a number/email, or set the note. Contacts are never deleted. Needs user approval.",
        {
          id: { type: "integer", description: "Contact id from search_contacts." },
          name: str("New name. Optional."),
          phone_old: str("Number to replace (exactly as shown). Omit to add a new number."),
          phone_new: str("New number. Optional."),
          email_old: str("Optional."),
          email_new: str("Optional."),
          note: str("New note. Optional."),
        },
        ["id"],
      ),
    );
  }
  return t;
}

class BatchError extends Error {}

const p2 = (n: number) => String(n).padStart(2, "0");

// ---- Ganti nama massal ----

async function renameFiles(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const pattern = String(a.pattern ?? "").trim();
  if (!pattern) throw new BatchError("Pattern is empty.");
  const input = Array.isArray(a.paths) ? a.paths.map(String).slice(0, 500) : [];
  if (!input.length) throw new BatchError("No paths given.");
  const files: { abs: string; name: string; modified: number }[] = [];
  const bad: string[] = [];
  for (const p of input) {
    const abs = toAbs(p);
    const why = blockedReason(abs, ctx.settings.excludedFolders);
    if (why) {
      bad.push(`${p}: ${why}`);
      continue;
    }
    const s = await Phone.stat({ path: abs });
    if (!s.exists || !s.file) bad.push(`${p}: not found`);
    else if (s.file.dir) bad.push(`${p}: is a folder`);
    else if (!files.some((f) => f.abs === abs)) files.push({ abs, name: s.file.name, modified: s.file.modified });
  }
  if (!files.length) throw new BatchError(`Nothing to rename.${bad.length ? `\n${bad.join("\n")}` : ""}`);
  files.sort((x, y) => x.modified - y.modified || x.name.localeCompare(y.name));
  const first = Math.max(0, Math.floor(Number(a.start) || 1));
  const width = String(first + files.length - 1).length < 2 ? 2 : String(first + files.length - 1).length;
  // {nomor} dihitung per tanggal jika pola memakai {tanggal}, agar 2026-12-03_01, 2026-12-04_01.
  const perDate = pattern.includes("{tanggal}");
  const counters = new Map<string, number>();
  const plan = files.map((f) => {
    const dot = f.name.lastIndexOf(".");
    const stem = dot > 0 ? f.name.slice(0, dot) : f.name;
    const ext = dot > 0 ? f.name.slice(dot + 1) : "";
    const d = new Date(f.modified);
    const date = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
    const key = perDate ? date : "";
    const n = (counters.get(key) ?? first - 1) + 1;
    counters.set(key, n);
    let out = pattern
      .replace(/\{nama\}/g, stem)
      .replace(/\{nomor\}/g, String(n).padStart(width, "0"))
      .replace(/\{tanggal\}/g, date)
      .replace(/\{jam\}/g, `${p2(d.getHours())}${p2(d.getMinutes())}`)
      .replace(/\{folder\}/g, baseName(dirName(f.abs)))
      .replace(/\{ext\}/g, ext);
    if (!pattern.includes("{ext}") && ext) out = `${out}.${ext}`;
    return { ...f, to: `${dirName(f.abs)}/${safeFileName(out)}` };
  });
  // Bentrok: nama tujuan sudah ada (dan bukan file yang sedang diganti), atau dua file ke nama sama.
  const sources = new Set(plan.map((x) => x.abs));
  const seen = new Set<string>();
  const items: ApprovalItem[] = [];
  for (const [i, x] of plan.entries()) {
    let clash = seen.has(x.to.toLowerCase());
    if (!clash && x.to !== x.abs && !sources.has(x.to)) clash = (await Phone.stat({ path: x.to })).exists;
    if (sources.has(x.to) && x.to !== x.abs) clash = true;
    seen.add(x.to.toLowerCase());
    items.push({ id: String(i), label: x.name, to: clash ? `${baseName(x.to)} · sudah ada, dilewati` : baseName(x.to), checked: !clash && x.to !== x.abs, clash });
  }
  const runnable = items.filter((i) => i.checked).length;
  if (!runnable) throw new BatchError("Every new name already exists or equals the old name. Choose another pattern.");
  const folders = [...new Set(plan.map((x) => toRel(dirName(x.abs)) || "penyimpanan utama"))];
  return withApproval(
    ctx,
    {
      kind: "files",
      op: "rename",
      title: `Ganti nama ${files.length} file`,
      subtitle: `Pola ${pattern} · di ${folders.length === 1 ? folders[0] : `${folders.length} folder`}`,
      pattern,
      items,
    },
    async (ids, progress): Promise<ExecResult> => {
      const failed: string[] = [];
      const undo: UndoOp[] = [];
      const done: string[] = [];
      const chosen = plan.filter((_, i) => ids.has(String(i)) && !items[i].clash);
      for (const [k, x] of chosen.entries()) {
        progress?.(k, chosen.length);
        try {
          await Phone.fileOp({ op: "move", from: x.abs, to: x.to });
          undo.push({ op: "move", from: x.to, to: x.abs });
          done.push(`${x.name} → ${baseName(x.to)}`);
        } catch (e) {
          failed.push(`${x.name}: ${(e as Error).message}`);
        }
      }
      return {
        result: `${done.length} file diganti namanya`,
        detail: `Pola ${pattern}`,
        failed,
        undo,
        details: done,
        text: `Done: renamed ${done.length} file(s):\n${done.map((d) => `- ${d}`).join("\n")}${bad.length ? `\nSkipped: ${bad.join("; ")}` : ""}`,
      };
    },
  );
}

// ---- Kalender ----

async function deleteEvents(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const raw = Array.isArray(a.events) ? (a.events as { id?: unknown; start?: unknown }[]).slice(0, 100) : [];
  if (!raw.length) throw new BatchError("No events given.");
  const whole = a.whole_series === true;
  const list: { ev: PhoneEvent; begin: number | null }[] = [];
  const bad: string[] = [];
  for (const r of raw) {
    const id = Number(r.id);
    const ev = (await Phone.calendarEvent({ id })).event;
    if (!ev) {
      bad.push(`${r.id}: not found`);
      continue;
    }
    const recurring = !!ev.rrule;
    const begin = recurring && !whole ? Number(r.start) || null : null;
    if (recurring && !whole && !begin) {
      bad.push(`${ev.title}: repeating event needs the occurrence start, or whole_series`);
      continue;
    }
    // Untuk satu kejadian, tampilkan waktunya (bukan awal seri).
    const dur = ev.end - ev.start;
    list.push({ ev: begin ? { ...ev, start: begin, end: begin + (dur > 0 ? dur : 3600_000) } : ev, begin });
  }
  if (!list.length) throw new BatchError(`Nothing to delete.\n${bad.join("\n")}`);
  const items: ApprovalItem[] = list.map((x, i) => ({
    id: String(i),
    label: x.ev.title || "(tanpa judul)",
    from: `${fmtEventWhen(x.ev)}${x.ev.rrule ? (x.begin ? " · berulang, hanya kejadian ini" : " · seluruh seri berulang") : ""}`,
    checked: true,
  }));
  const days = list.map((x) => x.ev.start).sort((p, q) => p - q);
  const fmt = (ms: number) => new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  return withApproval(
    ctx,
    {
      kind: "calendar",
      op: "event-delete",
      title: `Hapus ${list.length} acara`,
      subtitle: `${fmt(days[0])}${days.length > 1 && fmt(days[0]) !== fmt(days[days.length - 1]) ? `–${fmt(days[days.length - 1])}` : ""} · bisa dikembalikan dengan Urungkan`,
      items,
    },
    async (ids, progress): Promise<ExecResult> => {
      const failed: string[] = [];
      const undo: UndoOp[] = [];
      const done: string[] = [];
      const chosen = list.filter((_, i) => ids.has(String(i)));
      for (const [k, x] of chosen.entries()) {
        progress?.(k, chosen.length);
        try {
          if (x.begin) {
            const { id } = await Phone.cancelEventInstance({ id: x.ev.id, begin: x.begin });
            undo.push({ op: "event-exception-delete", id });
          } else {
            const full = (await Phone.calendarEvent({ id: x.ev.id })).event ?? x.ev;
            await Phone.calendarWrite({ op: "delete", id: x.ev.id });
            undo.push({
              op: "event-insert",
              calendarId: full.calendarId ?? 0,
              event: { title: full.title, start: full.start, end: full.end, allDay: full.allDay, location: full.location ?? "", description: full.description ?? "", ...(full.rrule ? { rrule: full.rrule } : {}) },
            });
          }
          done.push(`${x.ev.title} · ${fmtEventWhen(x.ev)}`);
        } catch (e) {
          failed.push(`${x.ev.title}: ${(e as Error).message}`);
        }
      }
      return {
        result: `${done.length} acara dihapus`,
        failed,
        undo,
        details: done,
        text: `Done: deleted ${done.length} event(s).${bad.length ? `\nSkipped: ${bad.join("; ")}` : ""}`,
      };
    },
  );
}

async function updateEvents(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const ids = (Array.isArray(a.ids) ? a.ids : []).map(Number).filter((n) => n > 0).slice(0, 100);
  if (!ids.length) throw new BatchError("No events given.");
  const shift = Math.round(Number(a.shift_minutes) || 0) * 60_000;
  const location = typeof a.location === "string" ? a.location : undefined;
  if (!shift && location === undefined) throw new BatchError("Nothing to change: give shift_minutes or location.");
  const list: PhoneEvent[] = [];
  for (const id of ids) {
    const ev = (await Phone.calendarEvent({ id })).event;
    if (ev) list.push(ev);
  }
  if (!list.length) throw new BatchError("Events not found.");
  const change = [shift ? `geser ${shift > 0 ? "+" : ""}${shift / 60_000} menit` : "", location !== undefined ? `lokasi: ${location || "(kosong)"}` : ""].filter(Boolean).join(" · ");
  const items: ApprovalItem[] = list.map((ev, i) => {
    const after = { ...ev, start: ev.start + shift, end: ev.end + shift };
    return { id: String(i), label: ev.title, from: fmtEventWhen(ev), to: shift ? fmtEventWhen(after) : undefined, checked: true };
  });
  return withApproval(
    ctx,
    { kind: "calendar", op: "event-update", title: `Ubah ${list.length} acara`, subtitle: change, items },
    async (sel, progress): Promise<ExecResult> => {
      const failed: string[] = [];
      const undo: UndoOp[] = [];
      const done: string[] = [];
      const chosen = list.filter((_, i) => sel.has(String(i)));
      for (const [k, ev] of chosen.entries()) {
        progress?.(k, chosen.length);
        const patch: Partial<PhoneEvent> = {};
        if (shift) {
          patch.start = ev.start + shift;
          patch.end = ev.end + shift;
          patch.allDay = ev.allDay;
          if (ev.rrule) patch.rrule = ev.rrule;
        }
        if (location !== undefined) patch.location = location;
        try {
          await Phone.calendarWrite({ op: "update", id: ev.id, event: patch });
          undo.push({ op: "event-update", id: ev.id, before: { start: ev.start, end: ev.end, allDay: ev.allDay, location: ev.location ?? "", ...(ev.rrule && shift ? { rrule: ev.rrule } : {}) } });
          done.push(ev.title);
        } catch (e) {
          failed.push(`${ev.title}: ${(e as Error).message}`);
        }
      }
      return { result: `${done.length} acara diubah`, detail: change, failed, undo, details: done.map((d) => `${d}: ${change}`), text: `Done: changed ${done.length} event(s) (${change}).` };
    },
  );
}

// ---- Kontak ----

async function contactById(id: number): Promise<PhoneContact | undefined> {
  const { contacts } = await Phone.searchContacts({ query: "", limit: 1, id });
  return contacts[0];
}

async function addContact(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const name = String(a.name ?? "").trim().slice(0, 120);
  if (!name) throw new BatchError("Name is empty.");
  const phones = (Array.isArray(a.phones) ? a.phones : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 5);
  const emails = (Array.isArray(a.emails) ? a.emails : []).map((x) => String(x).trim()).filter(Boolean).slice(0, 5);
  const note = String(a.note ?? "").trim().slice(0, 300);
  const fields = [{ label: "Nama", value: name }, ...phones.map((p) => ({ label: "Telepon", value: p })), ...emails.map((m) => ({ label: "Email", value: m })), ...(note ? [{ label: "Catatan", value: note }] : [])];
  return withApproval(
    ctx,
    { kind: "contacts", op: "contact-add", title: "Tambah kontak", fields, items: [{ id: "0", label: name, checked: true }] },
    async (): Promise<ExecResult> => {
      const { rawId } = await Phone.contactWrite({ op: "insert", name, phones, emails, note });
      return {
        result: "Kontak ditambahkan",
        detail: [name, ...phones].join(" · "),
        failed: [],
        undo: rawId ? [{ op: "contact-delete-raw", rawId }] : [],
        details: [[name, ...phones, ...emails].join(" · ")],
        text: `Done: added contact "${name}".`,
      };
    },
  );
}

async function updateContact(a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  const id = Number(a.id);
  const c = await contactById(id);
  if (!c) throw new BatchError(`No contact with id ${a.id}. Use the id from the latest search_contacts result.`);
  const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const changes: { kind: "name" | "phone" | "email" | "note"; oldValue: string | null; newValue: string; label: string }[] = [];
  if (s(a.name) && s(a.name) !== c.name) changes.push({ kind: "name", oldValue: c.name, newValue: s(a.name), label: "Nama" });
  const same = (x: string, y: string) => x.replace(/[^\d+]/g, "") === y.replace(/[^\d+]/g, "");
  if (s(a.phone_new)) {
    const old = s(a.phone_old) ? (c.phones.find((p) => same(p, s(a.phone_old))) ?? null) : null;
    if (s(a.phone_old) && !old) throw new BatchError(`The contact has no number ${s(a.phone_old)}. Numbers: ${c.phones.join(", ") || "none"}.`);
    changes.push({ kind: "phone", oldValue: old, newValue: s(a.phone_new), label: "Telepon" });
  }
  if (s(a.email_new)) {
    const old = s(a.email_old) ? (c.emails.find((m) => m.toLowerCase() === s(a.email_old).toLowerCase()) ?? null) : null;
    changes.push({ kind: "email", oldValue: old, newValue: s(a.email_new), label: "Email" });
  }
  if (typeof a.note === "string") changes.push({ kind: "note", oldValue: c.note ?? null, newValue: a.note.trim(), label: "Catatan" });
  if (!changes.length) throw new BatchError("Nothing to change.");
  return withApproval(
    ctx,
    {
      kind: "contacts",
      op: "contact-update",
      title: `Ubah kontak · ${c.name}`,
      fields: changes.map((x) => ({ label: x.label, value: x.newValue || "(kosong)", old: x.oldValue ?? undefined })),
      items: [{ id: "0", label: c.name, checked: true }],
    },
    async (): Promise<ExecResult> => {
      const undo: UndoOp[] = [];
      for (const x of changes) {
        await Phone.contactWrite({ op: "update", id, kind: x.kind, oldValue: x.oldValue, newValue: x.newValue });
        // Kebalikannya: nilai baru diganti nilai lama (atau dihapus jika sebelumnya tidak ada).
        undo.push({ op: "contact-update", id, kind: x.kind, oldValue: x.newValue, newValue: x.oldValue ?? "" });
      }
      const desc = changes.map((x) => `${x.label}: ${x.oldValue ? `${x.oldValue} → ` : ""}${x.newValue}`).join("; ");
      return { result: "Kontak diubah", detail: `${c.name} · ${desc}`, failed: [], undo, details: [`${c.name}: ${desc}`], text: `Done: updated contact "${c.name}" (${desc}).` };
    },
  );
}

export async function runBatchTool(name: string, a: Record<string, unknown>, ctx: ToolContext): Promise<ToolOutcome> {
  try {
    if (name === "rename_files") return await renameFiles(a, ctx);
    if (name === "delete_events") return await deleteEvents(a, ctx);
    if (name === "update_events") return await updateEvents(a, ctx);
    if (name === "add_contact") return await addContact(a, ctx);
    if (name === "update_contact") return await updateContact(a, ctx);
    return { content: `Error: unknown tool ${name}.`, step: { status: "error", summary: "Alat tidak dikenal", error: name } };
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    const msg = String((e as Error)?.message ?? e);
    return { content: `Error: ${msg}`, step: { status: "error", summary: "Gagal", error: msg } };
  }
}
