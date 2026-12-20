import { useLiveQuery } from "dexie-react-hooks";
import { Bell, CalendarDays, GitPullRequest, MessageSquare, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { db } from "../../core/db/db";
import { useConversations } from "../../core/db/repositories/conversations";
import { useSettings } from "../../core/db/repositories/settings";
import { haptic } from "../../core/platform/native";
import { accessStatus, Phone, phoneAvailable, type PhoneEvent } from "../../core/platform/phone";
import { BusyError, NoModelError, sendMessage } from "./chat.service";
import { useGitHub } from "../github/auth";
import { GithubIcon } from "../github/GithubIcon";
import { usePrLive } from "../github/pr-live";
import { fmtBytes } from "../phone/format";
import { nextOccurrence, reminderBucket } from "../reminders/reminders";
import { useUi } from "../../stores/ui";

// Beranda opsi D (mockup v1.9 nomor 30): maksimal 2 ubin "hari ini" dan 2 chat terakhir.
// Ubin hanya dari data di HP (pengingat, kalender, PR GitHub milik Mei, sampah) dan hanya tampil
// jika ada isinya. Tidak ada request ke model sampai ubin diketuk.

const DAY = 86_400_000;
const PR_DAYS = 14;

interface Tile {
  key: string;
  icon: ReactNode;
  label: string;
  sub: string;
  ok?: boolean;
  warn?: boolean;
  onTap: () => void;
}

function endOfToday(now: number) {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

const hhmm = (ts: number) => new Date(ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(".", ":");

function ago(ts: number, now: number): string {
  const m = Math.round((now - ts) / 60_000);
  if (m < 1) return "Baru saja";
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.floor(h / 24);
  return d <= 1 ? "Kemarin" : d < 7 ? `${d} hari lalu` : new Date(ts).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

/** Acara kalender sisa hari ini. Hanya jika akses kalender dinyalakan dan izinnya ada. */
function useTodayEvents(enabled: boolean, now: number): PhoneEvent[] {
  const [events, setEvents] = useState<PhoneEvent[]>([]);
  useEffect(() => {
    if (!enabled || !phoneAvailable) return;
    let alive = true;
    void (async () => {
      try {
        if (!(await accessStatus()).calendar) return;
        const r = await Phone.calendarEvents({ start: now, end: endOfToday(now) });
        if (alive) setEvents(r.events.filter((e) => !e.allDay || e.end > now).sort((a, b) => a.start - b.start));
      } catch {
        // Kalender tidak terbaca: ubinnya tidak tampil.
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled, now]);
  return enabled ? events : [];
}

export function HomeToday() {
  const navigate = useNavigate();
  const settings = useSettings();
  const showToast = useUi((s) => s.showToast);
  const gh = useGitHub((s) => s.status);
  const conversations = useConversations();
  // Waktu dibaca sekali per kunjungan beranda.
  const [now] = useState(() => Date.now());

  const reminders = useLiveQuery(() => db.reminders.where("status").equals("pending").toArray(), []);
  const trash = useLiveQuery(async () => {
    let size = 0;
    let count = 0;
    await db.trash.each((e) => {
      size += e.size;
      count++;
    });
    return { size, count };
  }, []);
  const workspaces = useLiveQuery(() => db.ghWorkspaces.orderBy("updatedAt").reverse().toArray(), []);
  const events = useTodayEvents(!!settings?.phoneCalendar, now);

  // PR milik Mei yang masih terbuka (dicek ke GitHub dengan ETag; tidak memotong kuota bila tak berubah).
  const prWs = gh === "in" ? workspaces?.find((w) => w.prNumber && w.updatedAt > now - PR_DAYS * DAY) : undefined;
  const live = usePrLive(prWs?.repo ?? "", prWs?.prNumber ?? 0);

  const ask = (text: string, tool: string) => {
    haptic.tap();
    sendMessage(null, text, [], { tool })
      .then((id) => navigate(`/c/${id}`))
      .catch((e) => {
        if (e instanceof NoModelError) navigate("/settings/models");
        showToast(e instanceof BusyError || e instanceof NoModelError ? e.message : String((e as Error)?.message ?? e));
      });
  };

  const tiles: Tile[] = [];
  const todayEnd = endOfToday(now);
  const dueToday = (reminders ?? [])
    .filter((r) => reminderBucket(r, now) === "upcoming")
    .map((r) => ({ r, at: r.repeat === "none" ? r.at : nextOccurrence(r, now) }))
    .filter((x) => x.at < todayEnd)
    .sort((a, b) => a.at - b.at);
  if (dueToday.length) {
    const first = dueToday[0];
    tiles.push({
      key: "reminders",
      icon: <Bell size={20} />,
      label: dueToday.length === 1 ? "1 pengingat" : `${dueToday.length} pengingat`,
      sub: `${hhmm(first.at)} ${first.r.title}`,
      onTap: () => navigate("/settings/reminders"),
    });
  }
  if (events.length) {
    const e = events[0];
    tiles.push({
      key: "calendar",
      icon: <CalendarDays size={20} />,
      label: events.length === 1 ? e.title || "1 acara" : `${events.length} acara`,
      sub: events.length === 1 ? (e.allDay ? "Hari ini" : `${hhmm(e.start)}`) : `${e.allDay ? "Hari ini" : hhmm(e.start)} ${e.title}`,
      onTap: () => ask("Apa jadwalku hari ini?", "list_events"),
    });
  }
  if (prWs && live.pr?.state === "open") {
    const ci = live.ci?.state;
    tiles.push({
      key: "pr",
      icon: <GitPullRequest size={20} />,
      label: ci === "success" ? `PR #${prWs.prNumber} lulus CI` : `PR #${prWs.prNumber} terbuka`,
      sub: ci === "success" ? (live.pr.mergeable === false ? "Bentrok dengan branch utama" : "Siap di-merge") : ci === "failure" ? "CI gagal" : ci === "pending" ? "CI berjalan" : prWs.repo.split("/")[1],
      ok: ci === "success" && live.pr.mergeable !== false,
      warn: ci === "failure" || live.pr.mergeable === false,
      onTap: () => navigate(`/c/${prWs.conversationId}`),
    });
  }
  if (trash && trash.count) {
    tiles.push({
      key: "trash",
      icon: <Trash2 size={20} />,
      label: `Sampah ${fmtBytes(trash.size)}`,
      sub: `${trash.count} file`,
      onTap: () => navigate("/settings/tools/trash"),
    });
  }

  const ghChats = new Set((workspaces ?? []).map((w) => w.conversationId));
  const recent = (conversations ?? []).slice(0, 2);
  const shown = tiles.slice(0, 2);
  if (!shown.length && !recent.length) return null;

  return (
    <div className="pb-3">
      {shown.length > 0 && (
        <div className={`mb-2.5 grid gap-2.5 ${shown.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
          {shown.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={t.onTap}
              className="ripple press flex min-h-[92px] flex-col justify-between gap-2.5 rounded-[20px] bg-surface px-3.5 pt-3.5 pb-3 text-left"
            >
              <span className={t.warn ? "text-warn" : t.ok ? "text-ac-home-ok" : "text-ac-home"}>{t.icon}</span>
              <span className="min-w-0">
                <span className="block truncate text-[14.5px] font-semibold">{t.label}</span>
                <span className="block truncate text-[12.5px] text-muted">{t.sub}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {recent.length > 0 && (
        <div className="divide-y divide-line overflow-hidden rounded-[20px] bg-surface">
          {recent.map((c) => (
            <button key={c.id} type="button" onClick={() => navigate(`/c/${c.id}`)} className="ripple flex min-h-[60px] w-full items-center gap-4 px-[18px] py-2.5 text-left">
              <span className="shrink-0 text-muted">{ghChats.has(c.id) ? <GithubIcon size={20} /> : <MessageSquare size={20} />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{c.title || "Tanpa judul"}</span>
                <span className="block truncate text-[12.5px] text-muted">
                  {ghChats.has(c.id) ? "GitHub · " : ""}
                  {ago(c.updatedAt, now)}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
