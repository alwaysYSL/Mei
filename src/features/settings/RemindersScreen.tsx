import { Check, MessageSquare, SkipForward, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { inputClass } from "../../components/ui/classes";
import { Button, Segmented } from "../../components/ui/controls";
import { Group } from "../../components/ui/list";
import { Sheet, SheetRow } from "../../components/ui/overlay";
import type { Reminder } from "../../core/db/types";
import { useUi } from "../../stores/ui";
import { deleteReminder, markDone, markSkipped, nextOccurrence, reminderBucket, reschedule, useReminders } from "../reminders/reminders";

// Pengaturan → Pengingat (docs/BLUEPRINT.md 15.M; mockup v1.9 nomor 7): segmen status, dikelompokkan per hari,
// jam sebagai kotak kecil di kiri.

type Tab = "upcoming" | "done" | "skipped";

const DAY = 86_400_000;
const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(".", ":");
const startOfDay = (ms: number) => new Date(new Date(ms).toDateString()).getTime();

function dayLabel(ms: number, now: number): string {
  const d = Math.round((startOfDay(ms) - startOfDay(now)) / DAY);
  if (d === 0) return "Hari ini";
  if (d === 1) return "Besok";
  if (d === -1) return "Kemarin";
  return new Date(ms).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", ...(new Date(ms).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

function repeatLabel(r: Reminder): string {
  const d = new Date(r.at);
  switch (r.repeat) {
    case "daily":
      return "Setiap hari";
    case "weekly":
      return `Setiap ${d.toLocaleDateString("id-ID", { weekday: "long" })}`;
    case "monthly":
      return `Setiap tanggal ${d.getDate()}`;
    case "yearly":
      return `Setiap ${d.toLocaleDateString("id-ID", { day: "numeric", month: "long" })}`;
    default:
      return "Sekali";
  }
}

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
  const list = (reminders ?? []).filter((r) => reminderBucket(r, now) === tab).sort((a, b) => (tab === "upcoming" ? nextOccurrence(a, now) - nextOccurrence(b, now) : b.at - a.at));
  const when = (r: Reminder) => (tab === "upcoming" ? nextOccurrence(r, now) : (r.doneAt ?? r.at));
  const groups: { label: string; items: Reminder[] }[] = [];
  for (const r of list) {
    const label = dayLabel(when(r), now);
    const g = groups[groups.length - 1];
    if (g?.label === label) g.items.push(r);
    else groups.push({ label, items: [r] });
  }

  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Pengingat" />
      <div className="px-4 pb-1">
        <Segmented<Tab>
          full
          label="Status"
          value={tab}
          onChange={setTab}
          options={[
            { value: "upcoming", label: "Akan datang" },
            { value: "done", label: "Selesai" },
            { value: "skipped", label: "Dilewati" },
          ]}
        />
      </div>
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {reminders && !list.length && (
          <p className="px-6 pt-8 text-center text-[14px] leading-relaxed text-muted">
            {tab === "upcoming" ? 'Belum ada pengingat. Minta Mei, misalnya "ingatkan saya bayar listrik tanggal 20 jam 7 pagi".' : "Kosong."}
          </p>
        )}
        {groups.map((g, gi) => (
          <Group key={g.label} label={g.label} hint={gi === groups.length - 1 ? "Pengingat dibuat lewat chat dengan Mei." : undefined}>
            {g.items.map((r) => (
              <button key={r.id} type="button" onClick={() => setOpen(r)} className="ripple flex min-h-[60px] w-full items-center gap-3.5 px-[18px] py-2.5 text-left">
                <span className="grid h-9 w-[52px] shrink-0 place-items-center rounded-[10px] bg-surface-2 text-[13.5px] font-semibold tabular-nums">{hhmm(when(r))}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15.5px] font-medium">{r.title}</span>
                  <span className="block truncate text-[13px] text-muted">{repeatLabel(r)}</span>
                </span>
              </button>
            ))}
          </Group>
        ))}
      </main>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.title}>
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
    <div className="overflow-y-auto">
      {r.message && <p className="mb-3 text-[13.5px] text-muted">{r.message}</p>}
      <div className="mx-0.5 mb-1.5 text-[12px] text-muted">{r.repeat !== "none" ? `Waktu · ${repeatLabel(r).toLowerCase()}` : "Waktu"}</div>
      <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={inputClass} />
      {changed && (
        <Button variant="primary" className="mt-3 w-full font-semibold" onClick={() => act(reschedule(r.id, new Date(at).getTime()), "Waktu diubah")}>
          Simpan waktu
        </Button>
      )}
      <div className="mt-2 flex flex-col">
        {r.status === "pending" && <SheetRow icon={<Check size={20} />} label="Tandai selesai" onClick={() => act(markDone(r.id), "Ditandai selesai")} />}
        {r.status === "pending" && r.repeat === "none" && <SheetRow icon={<SkipForward size={20} />} label="Lewati" onClick={() => act(markSkipped(r.id), "Dilewati")} />}
        {r.conversationId && (
          <SheetRow
            icon={<MessageSquare size={20} />}
            label="Buka chat"
            onClick={() => {
              onClose();
              navigate(`/c/${r.conversationId}`);
            }}
          />
        )}
        <SheetRow icon={<Trash2 size={20} />} danger label="Hapus" onClick={() => act(deleteReminder(r.id), "Pengingat dihapus")} />
      </div>
    </div>
  );
}
