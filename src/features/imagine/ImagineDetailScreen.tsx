import { useLiveQuery } from "dexie-react-hooks";
import { ArrowLeft, Copy, FastForward, Film, LoaderCircle, Maximize2, Pencil, RefreshCw, Share2, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState, type UIEvent } from "react";
import { useNavigate, useParams } from "react-router";
import { inputClass } from "../../components/ui/classes";
import { Button, IconButton, Segmented } from "../../components/ui/controls";
import { Dialog, Sheet, SheetRow } from "../../components/ui/overlay";
import { db } from "../../core/db/db";
import type { ImagineJob } from "../../core/db/types";
import { copyText, haptic } from "../../core/platform/native";
import { isNative } from "../../core/platform";
import { useUi } from "../../stores/ui";
import { setFamily, setKind, setOptions, useFamilies, useImagineDraft } from "./draft";
import { displaySrc, shareOutput } from "./media";
import {
  buildExtend,
  buildUpscale,
  canExtend,
  canUpscale,
  extendEstimate,
  FAMILY,
  familyName,
  findFamily,
  fmtCost,
  fmtCredits,
  isGrokT2I,
  summary,
  upscaleEstimate,
  upscaleTargets,
  type Resolution,
} from "./models";
import { RUNNING, stateLabel, useElapsed } from "./job-utils";
import { canRetry, deleteJob, retryJob, submit } from "./runner";

// Detail hasil Imagine (docs/BLUEPRINT.md 15.W; mockup Imagine nomor 7 dan 8).

function Action({ icon: Icon, label, onClick, primary = false, danger = false }: { icon: LucideIcon; label: string; onClick: () => void; primary?: boolean; danger?: boolean }) {
  return (
    <button type="button" onClick={onClick} className="flex w-[64px] flex-col items-center gap-1.5 text-[11.5px] leading-tight font-semibold text-muted">
      <span className={`ripple grid size-[46px] place-items-center rounded-full ${primary ? "bg-ac-ctrl text-on-ac-ctrl" : "bg-surface"} ${danger ? "text-danger" : primary ? "" : "text-fg"}`}>
        <Icon size={20} />
      </span>
      <span className="text-center">{label}</span>
    </button>
  );
}

function folderOf(path: string) {
  return path.slice(0, path.lastIndexOf("/")) || path;
}

export function ImagineDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const showToast = useUi((s) => s.showToast);
  const job = useLiveQuery(() => (id ? db.imagine.get(id) : undefined), [id], null);
  const parent = useLiveQuery(() => (job?.parentId ? db.imagine.get(job.parentId) : undefined), [job?.parentId], undefined);
  const [index, setIndex] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState<"none" | "extend" | "upscale">("none");
  const running = !!job && RUNNING.has(job.state);
  const families = useFamilies();
  const now = useElapsed(running);

  if (job === null) return null;
  if (!job) {
    return (
      <div className="flex h-full flex-col">
        <Top onBack={() => navigate(-1)} />
        <p className="px-5 pt-10 text-center text-[14px] text-muted">Hasil ini sudah dihapus.</p>
      </div>
    );
  }

  const out = job.outputs[index] ?? job.outputs[0];
  // Kembali ke halaman Imagine (biasanya layar sebelumnya) dengan composer terisi.
  const goCompose = () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? navigate(-1) : navigate("/imagine", { replace: true }));

  const fam = findFamily(job.family, families);
  const currency = job.providerId ? "idr" : "credit";
  const reusePrompt = () => {
    const f = fam;
    if (f) void setFamily(f).then(() => setOptions(f, job.options));
    useImagineDraft.getState().load({ prompt: job.prompt });
    goCompose();
  };
  const animate = () => {
    // Gambar Grok text to image dipakai lewat task_id (mode Spicy tetap tersedia) di Grok Imagine.
    if (isGrokT2I(job)) void setFamily(FAMILY["grok-video"]);
    else void setKind("video");
    useImagineDraft.getState().load({
      prompt: "",
      refs: [{ preview: displaySrc(out) ?? out.url, url: out.url, task: isGrokT2I(job) && job.taskId ? { taskId: job.taskId, index } : undefined }],
      action: "animate",
      parentId: job.id,
    });
    goCompose();
  };
  const edit = () => {
    const f = fam?.kind === "image" && fam.maxRefs > 0 ? fam : FAMILY["grok-image-2"];
    void setFamily(f);
    useImagineDraft.getState().load({ prompt: "", refs: [{ preview: displaySrc(out) ?? out.url, url: out.url }], action: "edit", parentId: job.id });
    goCompose();
  };

  const onScroll = (e: UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    if (i !== index) setIndex(i);
  };

  const savedNote = job.state !== "success"
    ? ""
    : out?.path
    ? `Tersimpan di ${folderOf(out.path)}`
    : out?.uri
      ? "Tersimpan di folder Mei (simpan ke galeri mati)"
      : out?.error
        ? `Gagal diunduh: ${out.error}`
        : isNative
          ? ""
          : "File di kie.ai (berlaku 14 hari)";

  return (
    <div className="flex h-full flex-col">
      <Top onBack={() => navigate(-1)} />
      <main className="min-h-0 flex-1 overflow-y-auto pb-6">
        <div className="relative mx-3 overflow-hidden rounded-[22px] bg-surface">
          {job.state === "success" && job.outputs.length > 0 ? (
            <>
              <div className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]" onScroll={onScroll}>
                {job.outputs.map((o, i) => {
                  const src = displaySrc(o);
                  return (
                    <div key={i} className="flex w-full shrink-0 snap-center items-center justify-center bg-black">
                      {job.kind === "video" ? (
                        <video src={src} controls playsInline loop autoPlay={i === 0} className="max-h-[62dvh] w-full object-contain" />
                      ) : (
                        <img src={src} alt="" className="max-h-[62dvh] w-full object-contain" />
                      )}
                    </div>
                  );
                })}
              </div>
              {job.outputs.length > 1 && (
                <>
                  <span className="absolute top-3 right-3 rounded-full bg-black/55 px-2.5 py-0.5 text-[12px] font-semibold text-white">
                    {index + 1} / {job.outputs.length}
                  </span>
                  <div className="pointer-events-none absolute right-0 bottom-3 left-0 flex justify-center gap-1.5">
                    {job.outputs.map((_, i) => (
                      <i key={i} className={`size-[7px] rounded-full ${i === index ? "bg-white" : "bg-white/45"}`} />
                    ))}
                  </div>
                </>
              )}
            </>
          ) : running ? (
            <div className="flex aspect-square flex-col items-center justify-center gap-3 text-muted">
              <LoaderCircle size={34} className="animate-spin" />
              <span className="text-[14px] font-semibold text-fg">{stateLabel(job, now)}</span>
              <span className="px-8 text-center text-[12.5px]">Tetap berjalan walau Mei ditutup. Hasilnya langsung disimpan ke HP.</span>
            </div>
          ) : (
            <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 px-8 text-center">
              <TriangleAlert size={28} className="text-danger" />
              <span className="text-[14.5px] font-semibold">Gagal</span>
              <span className="text-[13px] leading-[1.5] text-muted">{job.failMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 pt-4">
          {job.prompt && (
            <div className="flex items-start gap-2">
              <p className="flex-1 text-[14px] leading-[1.5] whitespace-pre-wrap select-text">{job.prompt}</p>
              <IconButton label="Salin prompt" className="-mt-1.5 -mr-2 size-9 text-muted" onClick={() => void copyText(job.prompt).then((ok) => ok && showToast("Prompt disalin"))}>
                <Copy size={17} />
              </IconButton>
            </div>
          )}
          <p className="mt-2 text-[12.5px] leading-[1.6] text-muted">
            {[familyName(job), fam ? summary(fam, job.options) : "", job.credits !== null ? fmtCost(job.credits, currency) : job.estimate !== null ? `± ${fmtCost(job.estimate, currency)}` : ""]
              .filter(Boolean)
              .join(" · ")}
            {parent && (
              <>
                <br />
                Dari{" "}
                <button type="button" className="underline" onClick={() => navigate(`/imagine/${parent.id}`)}>
                  {parent.kind === "video" ? "video" : "gambar"} sebelumnya
                </button>
              </>
            )}
            {savedNote && (
              <>
                <br />
                <span className={`mr-1.5 inline-block size-[7px] rounded-full align-[1px] ${out?.error ? "bg-warn" : "bg-ok"}`} />
                {savedNote}
              </>
            )}
          </p>
        </div>

        <div className="flex justify-between px-3 pt-5">
          {job.state === "success" && job.kind === "image" && (
            <>
              <Action icon={Film} label="Animasikan" primary onClick={animate} />
              <Action icon={Pencil} label="Edit" onClick={edit} />
              <Action icon={RefreshCw} label="Pakai prompt" onClick={reusePrompt} />
              <Action icon={Share2} label="Bagikan" onClick={() => void shareOutput(out).catch(() => showToast("File tidak bisa dibagikan."))} />
              <Action icon={Trash2} label="Hapus" danger onClick={() => setConfirm(true)} />
            </>
          )}
          {job.state === "success" && job.kind === "video" && (
            <>
              {canExtend(job) && <Action icon={FastForward} label="Perpanjang" primary onClick={() => setSheet("extend")} />}
              {canUpscale(job) && upscaleTargets(job).length > 0 && <Action icon={Maximize2} label="Upscale" onClick={() => setSheet("upscale")} />}
              <Action icon={RefreshCw} label="Pakai prompt" onClick={reusePrompt} />
              <Action icon={Share2} label="Bagikan" onClick={() => void shareOutput(out).catch(() => showToast("File tidak bisa dibagikan."))} />
              <Action icon={Trash2} label="Hapus" danger onClick={() => setConfirm(true)} />
            </>
          )}
          {job.state === "fail" && (
            <>
              <Action icon={Pencil} label="Ubah prompt" primary onClick={reusePrompt} />
              {canRetry(job) && (
                <Action
                  icon={RefreshCw}
                  label="Coba lagi"
                  onClick={() =>
                    void retryJob(job).then((nid) => {
                      if (nid) navigate(`/imagine/${nid}`, { replace: true });
                    })
                  }
                />
              )}
              <Action icon={Trash2} label="Hapus" danger onClick={() => setConfirm(true)} />
            </>
          )}
        </div>
      </main>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Hapus hasil ini?">
        <p className="mb-4 text-[14px] leading-[1.5] text-muted">{job.outputs.some((o) => o.path) ? "File di galeri juga ikut dihapus." : "Hasil ini dihapus dari Imagine."}</p>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setConfirm(false)}>Batal</Button>
          <Button
            variant="danger"
            onClick={() => {
              setConfirm(false);
              void deleteJob(job).then(() => navigate(-1));
            }}
          >
            Hapus
          </Button>
        </div>
      </Dialog>

      <ExtendSheet open={sheet === "extend"} job={job} onClose={() => setSheet("none")} onCreated={(nid) => navigate(`/imagine/${nid}`)} />
      <UpscaleSheet open={sheet === "upscale"} job={job} onClose={() => setSheet("none")} onCreated={(nid) => navigate(`/imagine/${nid}`)} />
    </div>
  );
}

function Top({ onBack }: { onBack: () => void }) {
  return (
    <header className="pt-safe shrink-0">
      <div className="flex h-14 items-center px-2">
        <IconButton label="Kembali" onClick={onBack}>
          <ArrowLeft size={22} />
        </IconButton>
      </div>
    </header>
  );
}

function ExtendSheet({ open, job, onClose, onCreated }: { open: boolean; job: ImagineJob; onClose: () => void; onCreated: (id: string) => void }) {
  const showToast = useUi((s) => s.showToast);
  const length = job.options.duration ?? 6;
  const [prompt, setPrompt] = useState("");
  const [seconds, setSeconds] = useState<6 | 10>(6);
  const [at, setAt] = useState(length);
  const est = extendEstimate(job, seconds);
  const go = async () => {
    try {
      const built = buildExtend(job, prompt, seconds, at);
      haptic.tap();
      const nid = await submit({
        family: job.family,
        kind: "video",
        action: "extend",
        prompt,
        options: { ...job.options, duration: Math.round(at) + seconds, extendSeconds: seconds, extendAt: at },
        parentId: job.id,
        estimate: est,
        refs: [],
        build: () => built,
      });
      onClose();
      onCreated(nid);
    } catch (e) {
      showToast((e as Error).message);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Perpanjang video">
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} placeholder="Apa yang terjadi berikutnya? (bahasa Inggris atau Mandarin)" className={`${inputClass} resize-none`} />
      <h3 className="mt-4 mb-2 text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">Tambahan</h3>
      <Segmented<6 | 10> full label="Tambahan" value={seconds} onChange={setSeconds} options={[{ value: 6, label: "6 dtk" }, { value: 10, label: "10 dtk" }]} />
      {length > 2 && (
        <>
          <h3 className="mt-4 mb-2 text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">Mulai dari detik {at}</h3>
          <input type="range" aria-label="Mulai dari" min={2} max={length} step={1} value={at} onChange={(e) => setAt(Number(e.target.value))} className="w-full accent-[var(--ac-ctrl)]" />
        </>
      )}
      <Button variant="primary" className="mt-5 w-full" disabled={!prompt.trim()} onClick={() => void go()}>
        Perpanjang · ± {fmtCredits(est)} kredit
      </Button>
    </Sheet>
  );
}

function UpscaleSheet({ open, job, onClose, onCreated }: { open: boolean; job: ImagineJob; onClose: () => void; onCreated: (id: string) => void }) {
  const showToast = useUi((s) => s.showToast);
  const go = async (to: Resolution) => {
    try {
      const built = buildUpscale(job, to);
      haptic.tap();
      const nid = await submit({
        family: job.family,
        kind: "video",
        action: "upscale",
        prompt: job.prompt,
        options: { ...job.options, resolution: to },
        parentId: job.id,
        estimate: upscaleEstimate(job, to),
        refs: [],
        build: () => built,
      });
      onClose();
      onCreated(nid);
    } catch (e) {
      showToast((e as Error).message);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Upscale video">
      {upscaleTargets(job).map((r) => (
        <SheetRow key={r} icon={<Maximize2 size={20} />} label={`${job.options.resolution ?? "480p"} ke ${r}`} sub={`± ${fmtCredits(upscaleEstimate(job, r))} kredit`} onClick={() => void go(r)} />
      ))}
    </Sheet>
  );
}
