import { useLiveQuery } from "dexie-react-hooks";
import { Coins, Image as ImageIcon, KeyRound, LoaderCircle, Menu, Play, TriangleAlert, Video } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Chips } from "../../components/ui/list";
import { IconButton } from "../../components/ui/controls";
import { MeiMark } from "../../components/ui/MeiMark";
import { db } from "../../core/db/db";
import { useSettings } from "../../core/db/repositories/settings";
import type { ImagineJob } from "../../core/db/types";
import { GROUP_ORDER, dateGroup } from "../../core/utils/date-groups";
import { useUi } from "../../stores/ui";
import { setFamily, useFamilies, useImagineDraft } from "./draft";
import { ImagineComposer } from "./ImagineComposer";
import { displaySrc } from "./media";
import { FAMILY, fmtCredits } from "./models";
import { syncModels } from "../models/sync";
import { useKie } from "./useKie";
import { RUNNING, ratioOf, stateLabel, useElapsed } from "./job-utils";

// Halaman Imagine (docs/BLUEPRINT.md 15.W; mockup Imagine nomor 2, 3, 6): riwayat hasil per hari,
// tugas yang sedang dibuat, dan composer. Terpisah dari chat Mei.

type Filter = "all" | "image" | "video";

function Tile({ job, now, onOpen }: { job: ImagineJob; now: number; onOpen: () => void }) {
  const out = job.outputs[0];
  const src = displaySrc(out);
  const running = RUNNING.has(job.state);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="ripple relative mb-1.5 block w-full break-inside-avoid overflow-hidden rounded-[16px] bg-surface text-left"
      style={job.state === "fail" ? { minHeight: 120 } : { aspectRatio: String(Math.min(1.6, Math.max(0.56, ratioOf(job)))) }}
    >
      {job.state === "success" && src ? (
        job.kind === "video" ? (
          <video src={`${src}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
        ) : (
          <img src={src} alt="" loading="lazy" className="size-full object-cover" />
        )
      ) : running ? (
        <span className="flex size-full flex-col justify-end p-3">
          <span className="absolute inset-0 grid place-items-center text-muted">
            <LoaderCircle size={30} className="animate-spin" />
          </span>
          <span className="relative text-[13px] font-semibold">{stateLabel(job, now)}</span>
          <span className="relative mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-muted">{job.prompt || job.modelName || FAMILY[job.family]?.name}</span>
        </span>
      ) : (
        <span className="flex size-full flex-col gap-1.5 p-3">
          <span className="flex items-center gap-1.5 text-[13px] font-semibold text-danger">
            <TriangleAlert size={15} /> Gagal
          </span>
          <span className="line-clamp-4 text-[12px] leading-snug text-muted">{job.failMsg}</span>
        </span>
      )}
      {job.state === "success" && job.kind === "video" && (
        <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
          <Play size={10} fill="currentColor" />
          {job.options.duration ? `0:${String(job.options.duration).padStart(2, "0")}` : "Video"}
        </span>
      )}
      {job.state === "success" && job.outputs.length > 1 && (
        <span className="absolute top-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">1/{job.outputs.length}</span>
      )}
    </button>
  );
}

const IDEAS: { family: string; title: string; sub: string; prompt: string; icon: typeof ImageIcon }[] = [
  { family: "grok-image-2", title: "Poster dengan teks", sub: "Image 2.0", prompt: "Poster perjalanan retro Bali saat senja, judul besar \"BALI\" warna emas", icon: ImageIcon },
  { family: "grok-video-15", title: "Animasikan foto", sub: "Video 1.5 · tambah gambar", prompt: "Kamera bergerak pelan mendekat, rambut tertiup angin, cahaya sore", icon: Video },
  { family: "grok-image", title: "Foto produk", sub: "Grok Imagine · 2 gambar", prompt: "Foto produk botol parfum kaca di atas batu basah, latar studio gelap, cahaya dramatis", icon: ImageIcon },
  { family: "grok-video", title: "Video 9:16", sub: "Grok Imagine · Reels", prompt: "Kucing oranye naik vespa di Jakarta saat hujan malam, gaya film", icon: Video },
];

let resynced = false;

/**
 * Daftar model yang disinkronkan sebelum v1.11 belum punya info gambar/video (`media` undefined).
 * Sekali per sesi, provider aktif seperti itu disinkronkan ulang di latar agar modelnya muncul di Imagine.
 */
function useResyncOldModels() {
  useEffect(() => {
    if (resynced) return;
    resynced = true;
    void (async () => {
      for (const p of (await db.providers.toArray()).filter((x) => x.enabled)) {
        const models = await db.models.where("providerId").equals(p.id).toArray();
        if (models.some((m) => m.source === "api" && m.media === undefined)) await syncModels(p).catch(() => {});
      }
    })();
  }, []);
}

export function ImagineScreen() {
  const navigate = useNavigate();
  const setSidebar = useUi((s) => s.setSidebar);
  const settings = useSettings();
  const { hasKey, credits } = useKie();
  const jobs = useLiveQuery(() => db.imagine.orderBy("createdAt").reverse().toArray(), [], null);
  const [filter, setFilter] = useState<Filter>("all");
  const anyRunning = !!jobs?.some((j) => RUNNING.has(j.state));
  const now = useElapsed(anyRunning);
  const typing = useImagineDraft((s) => !!s.prompt || s.refs.length > 0);
  useResyncOldModels();
  const providerModels = useFamilies().filter((f) => f.provider).length;

  const sections = useMemo(() => {
    const list = (jobs ?? []).filter((j) => filter === "all" || j.kind === filter);
    return GROUP_ORDER.map((g) => ({ label: g, items: list.filter((j) => dateGroup(j.createdAt) === g) })).filter((s) => s.items.length);
  }, [jobs, filter]);

  return (
    <div className="flex h-full flex-col">
      <header className="pt-safe shrink-0 bg-bg">
        <div className="flex h-14 items-center gap-1 px-3">
          <IconButton label="Buka sidebar" onClick={() => setSidebar(true)}>
            <Menu size={22} strokeWidth={1.8} />
          </IconButton>
          <h1 className="flex-1 pl-1 text-[17px] font-semibold">Imagine</h1>
          <button type="button" onClick={() => navigate("/settings/tools/imagine")} className="ripple flex items-center gap-1.5 rounded-pill bg-surface px-3 py-1.5 text-[13px] font-semibold">
            {hasKey === false ? <KeyRound size={15} className="text-muted" /> : <Coins size={15} className="text-warn" />}
            {hasKey === false ? "Isi kunci" : fmtCredits(credits)}
          </button>
        </div>
      </header>

      <main data-vscroll="" className="relative min-h-0 flex-1 overflow-y-auto">
        {jobs && jobs.length > 0 && (
          <Chips<Filter>
            label="Jenis"
            value={filter}
            onChange={setFilter}
            className="pb-2"
            options={[
              { value: "all", label: "Semua" },
              { value: "image", label: "Gambar" },
              { value: "video", label: "Video" },
            ]}
          />
        )}
        {sections.map((s) => (
          <section key={s.label} className="px-3">
            <h2 className="px-1 pt-3 pb-2 text-[11.5px] font-semibold tracking-[0.08em] text-muted uppercase">{s.label}</h2>
            <div className="columns-2 gap-1.5">
              {s.items.map((j) => (
                <Tile key={j.id} job={j} now={now} onOpen={() => navigate(`/imagine/${j.id}`)} />
              ))}
            </div>
          </section>
        ))}

        {jobs && jobs.length === 0 && (
          <div className="flex min-h-full flex-col px-5 pt-10 pb-3">
            <MeiMark size={44} state={typing ? "listening" : "idle"} className="mb-[18px]" />
            <h2 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em]">Mau bikin apa, {settings?.address || "Bos"}?</h2>
            <p className="mt-2 text-[15px] leading-[1.45] text-muted">Gambar dan video dari Grok Imagine lewat kie.ai{providerModels ? ", atau model gambar dan video di provider-mu" : ""}. Tulis dalam bahasa apa saja; tombol Bantu menjadikannya prompt bahasa Inggris.</p>
            {hasKey === false && providerModels === 0 && (
              <button type="button" onClick={() => navigate("/settings/tools/imagine")} className="ripple mt-5 flex items-center gap-3 rounded-[18px] bg-surface px-4 py-3.5 text-left">
                <KeyRound size={20} className="shrink-0 text-muted" />
                <span className="flex-1 text-[14.5px] font-medium">
                  Isi kunci API kie.ai
                  <span className="block text-[12.5px] font-normal text-muted">Dibutuhkan sebelum membuat gambar atau video</span>
                </span>
              </button>
            )}
            <div className={`mt-auto pt-6 ${typing ? "hidden" : ""}`}>
              <h3 className="mb-2 text-[11.5px] font-semibold tracking-[0.08em] text-muted uppercase">Coba ini</h3>
              <div className="grid grid-cols-2 gap-2.5">
                {IDEAS.map((i) => (
                  <button
                    key={i.title}
                    type="button"
                    onClick={() => {
                      void setFamily(FAMILY[i.family]);
                      useImagineDraft.getState().setPrompt(i.prompt);
                    }}
                    className="ripple flex flex-col gap-2 rounded-[18px] bg-surface p-3.5 text-left"
                  >
                    <i.icon size={18} className="text-muted" />
                    <span className="text-[13.5px] leading-snug font-semibold">
                      {i.title}
                      <span className="block text-[12px] font-normal text-muted">{i.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <ImagineComposer hasKey={hasKey} credits={credits} />
    </div>
  );
}
