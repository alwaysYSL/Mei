import { ChevronDown, Copy, ExternalLink, Folder, HardDrive, List, MessageSquare, Phone as PhoneIcon, Play, Plus, Share2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { EventInfo, FileInfo, FileStats, MediaInfo, StepOutput, ToolStep } from "../../../core/db/types";
import { getSettings } from "../../../core/db/repositories/settings";
import { findFilesQuery } from "../../tools/phone-tools";
import type { CardSpec } from "../../response/cards";
import { VisualCard } from "../../response/VisualCard";
import { ConflictCard, IssuesCard, PrCard, WorkspaceCard } from "../../github/GitHubCards";
import { copyText, haptic } from "../../../core/platform/native";
import { mimeOf, Phone, readPhoneFile } from "../../../core/platform/phone";
import { openFile } from "../../../core/platform/mei-system";
import { useUi } from "../../../stores/ui";
import { attachFiles } from "../../attachments/attach";
import { fileBadge, fmtBytes, fmtDate, fmtDay, fmtTime } from "../../phone/format";
import { toRel } from "../../phone/paths";

// Kartu hasil alat HP di bawah jawaban akhir (mockup v1.3 nomor 3, 4, 5, 8, 11; v1.7 mockup alur
// nomor 2): file, foto, agenda, kontak, dan penyimpanan. Untuk tiap jenis hanya hasil terakhir yang
// tampil, agar jawaban yang memakai beberapa langkah tidak penuh kartu. Hasil langkah sebelumnya bisa
// dibuka di blok Aktivitas.

const pill = "ripple flex items-center gap-1.5 rounded-pill border border-line px-2.5 py-1.5 text-[12px]";

function FileBadge({ name, dir }: { name: string; dir?: boolean }) {
  const b = dir ? { label: "DIR", color: "#5f6673" } : fileBadge(name);
  return (
    <span className="grid h-[42px] w-9 shrink-0 place-items-center rounded-[7px] text-[8.5px] font-extrabold text-white" style={{ background: b.color }}>
      {b.label}
    </span>
  );
}

function FileCard({ file, draftKey }: { file: FileInfo; draftKey: string }) {
  const showToast = useUi((s) => s.showToast);
  const rel = toRel(file.path);
  const fail = (e: unknown) => showToast(String((e as Error)?.message ?? e));
  return (
    <div className="mt-2 flex items-center gap-2.5 rounded-[16px] border border-line bg-surface px-3 py-2.5">
      <FileBadge name={file.name} dir={file.dir} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold">{file.name}</div>
        <div className="text-[11.5px] text-muted">{file.dir ? "Folder" : `${fmtBytes(file.size)} · ${fmtDate(file.modified)}`}</div>
        <div className="truncate font-mono text-[10.5px] text-muted">{rel}</div>
        {file.snippet && <Snippet text={file.snippet} terms={file.terms ?? []} />}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!file.dir && (
            <>
              <button type="button" className={`${pill} border-transparent bg-ac-card font-semibold text-on-ac-card`} onClick={() => void openFile(file.path, mimeOf(file.name)).catch(fail)}>
                <ExternalLink size={13} /> Buka
              </button>
              <button
                type="button"
                className={pill}
                onClick={() => {
                  haptic.tap();
                  void readPhoneFile(file.path, file.name)
                    .then((f) => {
                      const over = attachFiles(draftKey, [f]);
                      showToast(over ? "Lampiran sudah penuh" : "Dilampirkan ke pesan berikutnya");
                    })
                    .catch(fail);
                }}
              >
                <Plus size={13} /> Lampirkan
              </button>
              <button
                type="button"
                aria-label="Bagikan"
                className={pill}
                onClick={() =>
                  void import("@capacitor/share")
                    .then(({ Share }) => Share.share({ files: [`file://${file.path}`], title: file.name }))
                    .catch((e) => !/cancel/i.test(String((e as Error)?.message)) && fail(e))
                }
              >
                <Share2 size={13} />
              </button>
            </>
          )}
          <button type="button" className={pill} onClick={() => void copyText(rel).then((ok) => showToast(ok ? "Path tersalin" : "Gagal menyalin"))}>
            <Copy size={13} /> Path
          </button>
        </div>
      </div>
    </div>
  );
}

/** Cuplikan isi dengan kata yang dicari ditandai (mockup v1.5 nomor 10). */
function Snippet({ text, terms }: { text: string; terms: string[] }) {
  const esc = terms.filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = esc.length ? text.split(new RegExp(`(${esc.join("|")})`, "gi")) : [text];
  return (
    <div className="mt-1.5 line-clamp-4 rounded-[10px] bg-surface-2 px-2.5 py-[7px] text-[12px] leading-[1.5] break-words text-muted select-text [overflow-wrap:anywhere]">
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <b key={i} className="rounded-[3px] bg-warn/20 px-0.5 font-semibold text-fg">
            {p}
          </b>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </div>
  );
}

function More({ n, unit, open, onClick }: { n: number; unit: string; open: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-1.5 flex items-center gap-1.5 text-[12.5px] text-muted">
      <ChevronDown size={14} className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`} />
      {open ? "Sembunyikan" : `${n} ${unit} lainnya`}
    </button>
  );
}

function Files({ files, draftKey }: { files: FileInfo[]; draftKey: string }) {
  const [open, setOpen] = useState(false);
  if (!files.length) return null;
  const rest = files.slice(1);
  return (
    <div>
      <FileCard file={files[0]} draftKey={draftKey} />
      {open && rest.map((f) => <FileCard key={f.path} file={f} draftKey={draftKey} />)}
      {rest.length > 0 && <More n={rest.length} unit={files.every((f) => f.dir) ? "folder" : "file"} open={open} onClick={() => setOpen(!open)} />}
    </div>
  );
}

// ---- Foto ----

const thumbs = new Map<number, Promise<string>>();

function thumbUrl(m: MediaInfo): Promise<string> {
  let p = thumbs.get(m.id);
  if (!p) {
    p = Phone.thumbnail({ id: m.id, video: m.video, size: 256 }).then(({ data }) => `data:image/jpeg;base64,${data}`);
    p.catch(() => thumbs.delete(m.id));
    thumbs.set(m.id, p);
  }
  return p;
}

function Thumb({ item, marked }: { item: MediaInfo; marked: boolean }) {
  const caption = item.ocr || item.labels?.slice(0, 2).map(labelId).join(" · ");
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void thumbUrl(item)
      .then((u) => alive && setSrc(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [item]);
  const showToast = useUi((s) => s.showToast);
  return (
    <div className="min-w-0">
      <button
        type="button"
        aria-label={item.name}
        disabled={!item.path}
        onClick={() => void openFile(item.path, item.video ? "video/*" : "image/*").catch((e) => showToast(String((e as Error)?.message ?? e)))}
        className={`relative block aspect-square w-full overflow-hidden rounded-[8px] bg-surface-2 ${marked ? "outline-2 -outline-offset-2 outline-fg" : ""}`}
      >
        {src && <img src={src} alt="" className="anim-fade size-full object-cover" />}
        {item.video && (
          <span className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-black/55 text-white">
            <Play size={10} fill="currentColor" />
          </span>
        )}
      </button>
      {caption && <div className="mt-0.5 line-clamp-2 text-[10.5px] leading-[1.3] break-words text-muted [overflow-wrap:anywhere]">{caption}</div>}
    </div>
  );
}

const PHOTOS_SHOWN = 8;

/** Label ML Kit (bahasa Inggris) ke bahasa Indonesia untuk yang umum. */
const LABEL_ID: Record<string, string> = { Dog: "Anjing", Cat: "Kucing", Food: "Makanan", Dish: "Hidangan", Receipt: "Struk", Paper: "Kertas", Document: "Dokumen", Car: "Mobil", Person: "Orang", Selfie: "Selfie", Smile: "Senyum", Sky: "Langit", Plant: "Tanaman", Flower: "Bunga", Building: "Bangunan", Beach: "Pantai", Sea: "Laut", Tree: "Pohon", Screenshot: "Screenshot", Text: "Tulisan", Baby: "Bayi", Cake: "Kue", Bird: "Burung", Motorcycle: "Motor", Room: "Ruangan", Mountain: "Gunung" };
const labelId = (l: string) => LABEL_ID[l] ?? l;

function Photos({ items, viewed }: { items: MediaInfo[]; viewed?: number[] }) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, PHOTOS_SHOWN);
  return (
    <div>
      <div className="mt-2 grid grid-cols-4 gap-1">
        {shown.map((m) => (
          <Thumb key={m.id} item={m} marked={!!viewed && viewed.length < items.length && viewed.includes(m.id)} />
        ))}
      </div>
      {items.length > PHOTOS_SHOWN && <More n={items.length - PHOTOS_SHOWN} unit="foto" open={open} onClick={() => setOpen(!open)} />}
    </div>
  );
}

// ---- Agenda ----

const dayKey = (e: EventInfo) => (e.allDay ? new Date(e.start).toISOString().slice(0, 10) : new Date(e.start).toDateString());

function Agenda({ events }: { events: EventInfo[] }) {
  const [open, setOpen] = useState(false);
  const SHOWN = 6;
  const shown = open ? events : events.slice(0, SHOWN);
  const days: { key: string; label: string; list: EventInfo[] }[] = [];
  for (const e of shown) {
    const k = dayKey(e);
    const d = days.find((x) => x.key === k);
    if (d) d.list.push(e);
    else days.push({ key: k, label: fmtDay(e.start, e.allDay), list: [e] });
  }
  if (!events.length) return <div className="mt-2 rounded-[16px] border border-line bg-surface px-3 py-2.5 text-[13px] text-muted">Tidak ada acara.</div>;
  return (
    <div>
      <div className="mt-2 overflow-hidden rounded-[16px] border border-line bg-surface">
        {days.map((d) => (
          <div key={d.key}>
            <div className="px-3 pt-2.5 pb-1 text-[11px] tracking-[0.06em] text-muted uppercase">{d.label}</div>
            {d.list.map((e) => (
              <div key={`${e.id}-${e.start}`} className="flex gap-2.5 border-t border-line px-3 py-2 text-[13px]">
                <span className="w-11 shrink-0 text-[12px] text-muted tabular-nums">{e.allDay ? "Seharian" : fmtTime(e.start)}</span>
                <span className="w-[3px] shrink-0 rounded-[2px] bg-[#6c8cff]" />
                <div className="min-w-0">
                  <div className="truncate">{e.title || "(tanpa judul)"}</div>
                  {e.location && <div className="truncate text-[11.5px] text-muted">{e.location}</div>}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {events.length > SHOWN && <More n={events.length - SHOWN} unit="acara" open={open} onClick={() => setOpen(!open)} />}
    </div>
  );
}

// ---- Kontak ----

const AVATAR = ["#3a4a7a", "#5b3a7a", "#3a6a5a", "#7a4a3a", "#3a5f7a"];

function Contacts({ contacts }: { contacts: Extract<StepOutput, { type: "contacts" }>["contacts"] }) {
  const showToast = useUi((s) => s.showToast);
  const [open, setOpen] = useState(false);
  const shown = open ? contacts : contacts.slice(0, 2);
  const act = (action: "dial" | "sms", value: string) => void Phone.openIntent({ action, value }).catch((e) => showToast(String((e as Error)?.message ?? e)));
  return (
    <div>
      {shown.map((c) => {
        const phone = c.phones[0];
        const btn = "ripple grid size-[34px] shrink-0 place-items-center rounded-full border border-line";
        return (
          <div key={c.id} className="mt-2 flex items-center gap-2.5 rounded-[16px] border border-line bg-surface px-3 py-2.5">
            <span className="grid size-[38px] shrink-0 place-items-center rounded-full text-[14px] font-bold text-white" style={{ background: AVATAR[c.id % AVATAR.length] }}>
              {c.name.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-semibold">{c.name}</div>
              <div className="truncate text-[12.5px] text-muted">{phone ?? c.emails[0] ?? "Tanpa nomor"}</div>
            </div>
            {phone && (
              <>
                <button type="button" aria-label="Telepon" className={btn} onClick={() => act("dial", phone)}>
                  <PhoneIcon size={15} />
                </button>
                <button type="button" aria-label="SMS" className={btn} onClick={() => act("sms", phone)}>
                  <MessageSquare size={15} />
                </button>
              </>
            )}
            {(phone ?? c.emails[0]) && (
              <button type="button" aria-label="Salin" className={btn} onClick={() => void copyText(phone ?? c.emails[0]).then((ok) => showToast(ok ? "Tersalin" : "Gagal menyalin"))}>
                <Copy size={15} />
              </button>
            )}
          </div>
        );
      })}
      {contacts.length > 2 && <More n={contacts.length - 2} unit="kontak" open={open} onClick={() => setOpen(!open)} />}
    </div>
  );
}

// ---- Penyimpanan ----

const CATEGORY: Record<string, { label: string; color: string }> = {
  bigVideos: { label: "Video besar (200 MB+)", color: "#6c8cff" },
  oldDownloads: { label: "Unduhan lama (>6 bulan)", color: "#f5b547" },
  apks: { label: "File APK", color: "#3fb950" },
  duplicates: { label: "Duplikat", color: "#e5484d" },
  screenshots: { label: "Screenshot", color: "#a07be0" },
};

function Storage({ out }: { out: Extract<StepOutput, { type: "storage" }> }) {
  const used = Math.max(1, out.total - out.free);
  // Screenshot bisa tumpang tindih dengan kategori lain, jadi tidak ikut total.
  const cats = out.categories.filter((c) => c.count > 0);
  const freeable = cats.filter((c) => c.key !== "screenshots").reduce((n, c) => n + c.bytes, 0);
  return (
    <div className="mt-2 overflow-hidden rounded-[18px] border border-line bg-surface">
      <div className="flex items-center gap-2.5 p-3">
        <HardDrive size={20} className="shrink-0" />
        <div>
          <div className="text-[22px] font-bold">{fmtBytes(freeable)}</div>
          <div className="text-[12px] text-muted">bisa dikosongkan dari {fmtBytes(used)} terpakai</div>
        </div>
      </div>
      <div className="mx-3 mb-1.5 flex h-2 overflow-hidden rounded-[4px] bg-surface-2">
        {cats
          .filter((c) => c.key !== "screenshots")
          .map((c) => (
            <i key={c.key} className="block h-full" style={{ width: `${Math.max(1, (c.bytes / used) * 100)}%`, background: CATEGORY[c.key]?.color }} />
          ))}
      </div>
      {cats.map((c) => (
        <div key={c.key} className="flex items-center gap-2.5 border-t border-line px-3 py-2 text-[13px]">
          <i className="size-2 shrink-0 rounded-full" style={{ background: CATEGORY[c.key]?.color }} />
          {CATEGORY[c.key]?.label ?? c.key}
          <span className="ml-auto text-[12.5px] text-muted">
            {fmtBytes(c.bytes)} · {c.count}
          </span>
        </div>
      ))}
      {!cats.length && <div className="border-t border-line px-3 py-2 text-[13px] text-muted">Tidak ada yang perlu dibersihkan.</div>}
    </div>
  );
}

/** Hasil terakhir untuk tiap jenis. Foto yang sudah dilihat model lebih diutamakan daripada hasil cari. */
function latestOutputs(steps: ToolStep[]): { step: ToolStep; out: StepOutput }[] {
  const byType = new Map<string, { step: ToolStep; out: StepOutput }>();
  // File yang kemudian ditulis/diubah di jawaban ini sudah tampil sebagai kartu hasil tulis.
  const written = new Set(steps.map((s) => s.approval?.file?.path).filter((p): p is string => !!p));
  for (const s of steps) {
    if (!s.output) continue;
    if (s.output.type === "files" && written.size) {
      const files = s.output.files.filter((f) => !written.has(f.path));
      if (!files.length) continue;
      byType.set("files", { step: s, out: { ...s.output, files } });
      continue;
    }
    const prev = byType.get(s.output.type);
    if (s.output.type === "photos" && prev?.out.type === "photos" && prev.out.viewed && !s.output.viewed) continue;
    byType.set(s.output.type, { step: s, out: s.output });
  }
  // Workspace yang sudah di-commit di jawaban yang sama diwakili kartu PR saja.
  const ws = byType.get("gh-workspace");
  const pr = byType.get("gh-pr");
  if (ws && pr && steps.indexOf(pr.step) > steps.indexOf(ws.step)) byType.delete("gh-workspace");
  return [...byType.values()].sort((a, b) => steps.indexOf(a.step) - steps.indexOf(b.step));
}

/** Hasil find_files lebih dari ini tampil sebagai kartu ringkasan, bukan kartu per file (v1.7). */
const STATS_FROM = 10;

type FilesOut = Extract<StepOutput, { type: "files" }>;

/**
 * Kartu ringkasan file (v1.7, mockup alur nomor 2): jumlah dan ukuran semua file yang cocok,
 * rincian per format dan folder terbesar, dan "Lihat semua file" yang membuka daftar lengkap.
 */
function FileStatsCard({ step, out, stats, draftKey }: { step: ToolStep; out: FilesOut; stats: FileStats; draftKey: string }) {
  const openSheet = useUi((s) => s.openListSheet);
  const label = out.label ? `File ${out.label}` : "File yang cocok";
  const top = stats.byExt.slice(0, 4);
  const restCount = stats.count - top.reduce((n, x) => n + x.count, 0);
  const restBytes = stats.bytes - top.reduce((n, x) => n + x.bytes, 0);
  const rows = [...top.map((x) => ({ label: x.key.toUpperCase(), count: x.count, bytes: x.bytes })), ...(restCount > 0 ? [{ label: "Lainnya", count: restCount, bytes: restBytes }] : [])];
  const n = (x: number) => x.toLocaleString("id-ID");
  const spec: CardSpec = {
    parts: [
      { t: "angka", value: `${n(stats.count)} file · ${fmtBytes(stats.bytes)}` },
      { t: "batang", rows: rows.map((r) => ({ label: r.label, value: r.bytes, display: `${n(r.count)} · ${fmtBytes(r.bytes)}` })) },
      ...(stats.byFolder.length > 1
        ? [{ t: "bagian" as const, title: "Folder terbesar" }, { t: "daftar" as const, items: stats.byFolder.slice(0, 3).map((f) => ({ label: f.key, value: `${n(f.count)} · ${fmtBytes(f.bytes)}` })) }]
        : []),
    ],
    sources: [],
  };
  return (
    <VisualCard
      spec={spec}
      caption={
        <>
          <Folder size={13} /> {label} di HP
        </>
      }
      footer={
        <button
          type="button"
          className={`${pill} mt-3`}
          onClick={() => {
            haptic.tap();
            void getSettings().then((settings) =>
              openSheet({ kind: "files", query: findFilesQuery(step.args, settings, 300), title: `${label} · ${n(stats.count)}`, total: stats.count, draftKey }),
            );
          }}
        >
          <List size={13} /> Lihat semua file
        </button>
      }
    />
  );
}

export function PhoneOutputs({ steps, draftKey }: { steps: ToolStep[]; draftKey: string }) {
  const list = latestOutputs(steps);
  if (!list.length) return null;
  const render = (step: ToolStep, out: StepOutput): ReactNode => {
    switch (out.type) {
      case "files":
        return out.stats && out.total > STATS_FROM ? <FileStatsCard step={step} out={out} stats={out.stats} draftKey={draftKey} /> : <Files files={out.files} draftKey={draftKey} />;
      case "photos":
        return <Photos items={out.items} viewed={out.viewed} />;
      case "events":
        return <Agenda events={out.events} />;
      case "contacts":
        return <Contacts contacts={out.contacts} />;
      case "storage":
        return <Storage out={out} />;
      case "gh-workspace":
        return <WorkspaceCard out={out} />;
      case "gh-pr":
        return <PrCard out={out} />;
      case "gh-conflict":
        return <ConflictCard out={out} />;
      case "gh-issues":
        return <IssuesCard out={out} />;
      default:
        return null;
    }
  };
  return (
    <div className="mb-2">
      {list.map(({ step, out }) => (
        <div key={step.id}>{render(step, out)}</div>
      ))}
    </div>
  );
}
