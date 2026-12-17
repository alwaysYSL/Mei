import { Bell, Repeat } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button } from "../../components/ui/controls";
import { Group } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import type { Reminder } from "../../core/db/types";
import { useUi } from "../../stores/ui";
import { deleteReminder, markDone, markSkipped, nextOccurrence, REPEAT_LABEL, reminderBucket, reschedule, useReminders } from "../reminders/reminders";

// Pengaturan → Pengingat (docs/BLUEPRINT.md 15.M; mockup v1.4 nomor 11).

type Tab = "upcoming" | "done" | "skipped";

const fmt = (ms: number) => new Date(ms).toLocaleString("id-ID", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function localInput(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function RemindersScreen() {
  const reminders = useReminders();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [open, setOpen] = useState<Reminder | null>(null);
  const [now] = useState(() => Date.now());
  const counts = { upcoming: 0, done: 0, skipped: 0 };
  for (const r of reminders ?? []) counts[reminderBucket(r, now)]++;
  const list = (reminders ?? []).filter((r) => reminderBucket(r, now) === tab).sort((a, b) => (tab === "upcoming" ? nextOccurrence(a, now) - nextOccurrence(b, now) : b.at - a.at));
  const week = now + 7 * 24 * 3600 * 1000;
  const groups = tab === "upcoming" ? [{ label: "Minggu ini", items: list.filter((r) => nextOccurrence(r, now) < week) }, { label: "Nanti", items: list.filter((r) => nextOccurrence(r, now) >= week) }] : [{ label: "", items: list }];

  const tabBtn = (t: Tab, label: string) => (
    <button
      key={t}
      type="button"
      onClick={() => setTab(t)}
      className={`ripple rounded-pill border px-[13px] py-[7px] text-[13px] ${tab === t ? "border-transparent bg-fg font-semibold text-on-accent" : "border-line text-muted"}`}
    >
      {label}
      {counts[t] ? ` · ${counts[t]}` : ""}
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Pengingat" />
      <div className="flex gap-1.5 px-4 pb-3">{[tabBtn("upcoming", "Akan datang"), tabBtn("done", "Selesai"), tabBtn("skipped", "Dilewati")]}</div>
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {reminders && !list.length && (
          <p className="px-6 pt-6 text-center text-[14px] leading-relaxed text-muted">
            {tab === "upcoming" ? 'Belum ada pengingat. Minta Mei, misalnya "ingatkan saya bayar listrik tanggal 20 jam 7 pagi".' : "Kosong."}
          </p>
        )}
        {groups.map(
          (g) =>
            g.items.length > 0 && (
              <Group key={g.label || "all"} label={g.label || undefined}>
                {g.items.map((r) => (
                  <button key={r.id} type="button" onClick={() => setOpen(r)} className="ripple flex w-full items-center gap-3 px-3.5 py-2.5 text-left">
                    <Bell size={18} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14.5px]">{r.title}</div>
                      <div className="flex items-center gap-1.5 text-[12px] text-muted">
                        {fmt(tab === "upcoming" ? nextOccurrence(r, now) : (r.doneAt ?? r.at))}
                        {r.repeat !== "none" && (
                          <span className="flex items-center gap-1">
                            <Repeat size={11} /> {REPEAT_LABEL[r.repeat]}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </Group>
            ),
        )}
        <p className="mx-5 mt-1 text-[12px] leading-[1.45] text-muted">Ketuk untuk mengubah waktu, menandai selesai, atau menghapus. Pengingat dibuat lewat chat dengan Mei.</p>
      </main>
      <Sheet open={open !== null} onClose={() => setOpen(null)}>
        {open && <ReminderSheet reminder={open} onClose={() => setOpen(null)} />}
      </Sheet>
    </div>
  );
}

function ReminderSheet({ reminder: r, onClose }: { reminder: Reminder; onClose: () => void }) {
  const showToast = useUi((s) => s.showToast);
  const navigate = useNavigate();
  const [at, setAt] = useState(localInput(nextOccurrence(r)));
  const changed = at !== localInput(nextOccurrence(r));
  const act = (p: Promise<unknown>, msg: string) => {
    void p.then(() => showToast(msg)).catch((e) => showToast(String((e as Error)?.message ?? e)));
    onClose();
  };
  return (
    <div className="px-5 pb-5">
      <h2 className="text-[17px] font-semibold">{r.title}</h2>
      {r.message && <p className="mt-1 text-[13.5px] text-muted">{r.message}</p>}
      <div className="mx-0.5 mt-3.5 mb-1.5 text-[12px] text-muted">{r.repeat !== "none" ? `Waktu (berulang ${REPEAT_LABEL[r.repeat]})` : "Waktu"}</div>
      <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={inputClass} />
      <div className="mt-4 flex flex-wrap gap-2">
        {changed && (
          <Button variant="primary" className="font-semibold" onClick={() => act(reschedule(r.id, new Date(at).getTime()), "Waktu diubah")}>
            Simpan waktu
          </Button>
        )}
        {r.status === "pending" && (
          <Button onClick={() => act(markDone(r.id), "Ditandai selesai")}>Tandai selesai</Button>
        )}
        {r.status === "pending" && r.repeat === "none" && <Button onClick={() => act(markSkipped(r.id), "Dilewati")}>Lewati</Button>}
        {r.conversationId && (
          <Button
            onClick={() => {
              onClose();
              navigate(`/c/${r.conversationId}`);
            }}
          >
            Buka chat
          </Button>
        )}
        <Button className="!text-danger" onClick={() => act(deleteReminder(r.id), "Pengingat dihapus")}>
          Hapus
        </Button>
      </div>
    </div>
  );
}
