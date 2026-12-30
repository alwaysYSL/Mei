import { Check, Film, Image as ImageIcon, ImagePlus, Video, X } from "lucide-react";
import { useRef } from "react";
import { Segmented, Toggle } from "../../components/ui/controls";
import { Sheet } from "../../components/ui/overlay";
import { haptic } from "../../core/platform/native";
import { setFamily, setOptions, useImagineChoice, useImagineDraft } from "./draft";
import { estimate, fmtCost, fmtCredits, maxDuration, nearest, providerUnitPrice, VIDEO_RATE, type Resolution } from "./models";

// Pengaturan pembuatan (docs/BLUEPRINT.md 15.W; mockup Imagine nomor 5). Pilihan menyesuaikan model.

function ratioBox(r: string) {
  if (r === "auto") return { w: 14, h: 14 };
  const [a, b] = r.split(":").map(Number);
  const s = 20 / Math.max(a, b);
  return { w: Math.round(a * s), h: Math.round(b * s) };
}

function Label({ children }: { children: React.ReactNode }) {
  return <h3 className="mt-4 mb-2 text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">{children}</h3>;
}

export function ImagineOptionsSheet({ open, onClose, refCount, hasUploads }: { open: boolean; onClose: () => void; refCount: number; hasUploads: boolean }) {
  const { kind, family: f, options: o, families } = useImagineChoice(refCount);
  const d = useImagineDraft();
  const firstInput = useRef<HTMLInputElement>(null);
  const lastInput = useRef<HTMLInputElement>(null);
  const set = (p: Parameters<typeof setOptions>[1]) => void setOptions(f, p);
  const ratios = refCount && f.refRatios ? [...f.refRatios, ...f.ratios] : f.ratios;
  // Grok Imagine image to video: rasio hanya berlaku untuk beberapa gambar; satu gambar mengikuti ukurannya.
  const ratioIgnored = (f.id === "grok-video" && refCount === 1) || (f.id === "grok-image" && refCount > 0);
  const max = maxDuration(f, o);
  const est = estimate(f, o, refCount);
  // Kelompok: kie.ai lalu per provider (docs/BLUEPRINT.md 15.W.10).
  const groups = new Map<string, typeof families>();
  for (const x of families.filter((y) => y.kind === kind)) {
    const g = x.provider?.providerName ?? "kie.ai";
    groups.set(g, [...(groups.get(g) ?? []), x]);
  }
  const unitPrice = (r?: string) => (f.provider ? providerUnitPrice(f.provider.media, r) : r ? (VIDEO_RATE[r] ?? null) : null);
  const fmtUnit = (n: number | null) => (n === null ? "" : f.currency === "idr" ? `Rp ${Math.round(n).toLocaleString("id-ID")}` : `${fmtCredits(n)}`);

  return (
    <Sheet open={open} onClose={onClose} title={kind === "video" ? "Pengaturan video" : "Pengaturan gambar"} tall>
      <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5 pb-2">
        {[...groups.entries()].map(([g, list]) => (
        <div key={g} className="flex flex-col gap-1">
          {groups.size > 1 && <h3 className="mt-2 mb-1 px-1 text-[12px] font-semibold tracking-[0.06em] text-muted uppercase">{g}</h3>}
          {list.map((x) => {
            const on = x.id === f.id;
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => {
                  haptic.tap();
                  void setFamily(x);
                }}
                className={`ripple flex items-center gap-3 rounded-[18px] px-3 py-2.5 text-left ${on ? "bg-surface-2" : ""}`}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-muted">
                  {x.kind === "image" ? <ImageIcon size={18} /> : x.frames ? <Film size={18} /> : <Video size={18} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] ${on ? "font-semibold" : "font-medium"}`}>{x.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">{x.sub}</span>
                </span>
                {on && <Check size={18} className="shrink-0 text-ac-ctrl" />}
              </button>
            );
          })}
        </div>
        ))}

        <Label>Rasio</Label>
        <div role="radiogroup" aria-label="Rasio" className="flex flex-wrap gap-1.5">
          {ratios.map((r) => {
            const on = o.aspectRatio === r;
            const b = ratioBox(r);
            return (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={ratioIgnored}
                onClick={() => set({ aspectRatio: r })}
                className={`flex size-[52px] flex-col items-center justify-center gap-1 rounded-[14px] text-[11px] font-semibold disabled:opacity-40 ${on ? "bg-ac-ctrl text-on-ac-ctrl" : "bg-surface text-muted"}`}
              >
                <i className="block rounded-[3px] border-2 border-current" style={{ width: b.w, height: b.h }} />
                {r === "auto" ? "Auto" : r}
              </button>
            );
          })}
        </div>
        {ratioIgnored && <p className="mt-2 text-[12.5px] text-muted">Dengan {f.id === "grok-image" ? "gambar referensi" : "satu gambar"}, ukuran hasil mengikuti gambarnya.</p>}

        {f.duration && (
          <>
            <Label>Durasi · {o.duration} dtk</Label>
            {f.durations && f.durations.length <= 1 ? (
              <p className="text-[12.5px] text-muted">Model ini hanya membuat video {f.durations[0]} detik.</p>
            ) : (
            <input
              type="range"
              aria-label="Durasi"
              min={f.duration.min}
              max={max}
              step={1}
              value={o.duration}
              onChange={(e) => set({ duration: f.durations ? nearest(f.durations, Number(e.target.value)) : Number(e.target.value) })}
              className="w-full accent-[var(--ac-ctrl)]"
            />
            )}
            <div className="flex justify-between text-[11.5px] text-muted">
              <span>{f.duration.min} dtk</span>
              <span>{max} dtk</span>
            </div>
          </>
        )}

        {f.resolutions && (
          <>
            <Label>Resolusi</Label>
            <Segmented<Resolution>
              full
              label="Resolusi"
              value={o.resolution ?? "480p"}
              onChange={(v) => set({ resolution: v, ...(f.id === "grok-video" && v === "1080p" && (o.duration ?? 0) > 15 ? { duration: 15 } : {}) })}
              options={f.resolutions.map((r) => ({ value: r, label: unitPrice(r) === null ? r : `${r} · ${fmtUnit(unitPrice(r))}/dtk` }))}
            />
          </>
        )}

        {f.maxCount && f.maxCount > 1 && (
          <>
            <Label>Jumlah gambar</Label>
            <Segmented<number>
              full
              label="Jumlah gambar"
              value={o.count ?? 1}
              onChange={(v) => set({ count: v })}
              options={Array.from({ length: f.maxCount }, (_, i) => ({ value: i + 1, label: String(i + 1) }))}
            />
          </>
        )}

        {f.modes && (
          <>
            <Label>Mode</Label>
            <Segmented<"normal" | "fun" | "spicy">
              full
              label="Mode"
              value={o.mode === "spicy" && hasUploads ? "normal" : (o.mode ?? "normal")}
              onChange={(v) => set({ mode: v })}
              options={[
                { value: "normal", label: "Normal" },
                { value: "fun", label: "Fun" },
                ...(hasUploads ? [] : [{ value: "spicy" as const, label: "Spicy" }]),
              ]}
            />
            {hasUploads && <p className="mt-2 text-[12.5px] text-muted">Spicy tidak tersedia untuk gambar dari HP. Pakai gambar hasil Grok Imagine (Animasikan) untuk Spicy.</p>}
          </>
        )}

        {f.frames && (
          <>
            <Label>Frame</Label>
            <div className="grid grid-cols-2 gap-2">
              {(["first", "last"] as const).map((w) => {
                const fr = w === "first" ? d.firstFrame : d.lastFrame;
                const disabled = w === "last" && o.loop;
                return (
                  <div key={w} className={`relative h-[72px] overflow-hidden rounded-[14px] ${fr ? "" : "border-[1.5px] border-dashed border-line"} ${disabled ? "opacity-40" : ""}`}>
                    {fr ? (
                      <>
                        <img src={fr.preview} alt="" className="size-full object-cover" />
                        <span className="absolute bottom-1.5 left-2 text-[12px] font-semibold text-white [text-shadow:0_1px_2px_rgba(0,0,0,.6)]">{w === "first" ? (o.loop ? "Loop" : "Awal") : "Akhir"}</span>
                        <button type="button" aria-label="Hapus frame" onClick={() => void d.setFrame(w, null)} className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-black/60 text-white">
                          <X size={13} strokeWidth={3} />
                        </button>
                      </>
                    ) : (
                      <button type="button" disabled={disabled} onClick={() => (w === "first" ? firstInput : lastInput).current?.click()} className="flex size-full flex-col items-center justify-center gap-1 text-[12px] font-semibold text-muted">
                        <ImagePlus size={18} />
                        {w === "first" ? "Frame awal" : "Frame akhir"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {!f.provider && (
            <div className="mt-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[15px] font-medium">Loop</div>
                <div className="text-[12.5px] text-muted">Frame awal juga jadi akhir video</div>
              </div>
              <Toggle label="Loop" checked={!!o.loop} onChange={(v) => set({ loop: v })} />
            </div>
            )}
          </>
        )}

        {f.audio && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-medium">Audio</div>
              <div className="text-[12.5px] text-muted">Suara dan dialog dari prompt</div>
            </div>
            <Toggle label="Audio" checked={o.audio !== false} onChange={(v) => set({ audio: v })} />
          </div>
        )}

        {f.pro && refCount === 0 && (
          <div className="mt-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-medium">Mode kualitas</div>
              <div className="text-[12.5px] text-muted">Lebih detail, sedikit lebih lama · 5 kredit</div>
            </div>
            <Toggle label="Mode kualitas" checked={!!o.pro} onChange={(v) => set({ pro: v })} />
          </div>
        )}
        {kind === "video" && f.id === "grok-video" && <p className="mt-4 text-[12.5px] text-muted">Video Grok Imagine selalu punya audio.</p>}
      </div>

      <div className="mt-2 flex items-center justify-between rounded-[18px] bg-surface px-4 py-3 text-[14px]">
        <span className="text-muted">
          {kind === "video"
            ? `${fmtUnit(unitPrice(o.resolution))}${f.currency === "credit" ? " kredit" : ""} × ${o.duration} dtk`
            : f.provider
              ? `${fmtUnit(unitPrice())} × ${o.count ?? 1} gambar`
              : f.id === "grok-image" && refCount === 0
                ? "Per tugas (2 gambar)"
                : "Per gambar"}
        </span>
        <b className="text-[15px]">{est === null ? "Harga belum diketahui" : `± ${fmtCost(est, f.currency)}`}</b>
      </div>

      <input ref={firstInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => (e.target.files?.[0] && void d.setFrame("first", e.target.files[0]), (e.target.value = ""))} />
      <input ref={lastInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => (e.target.files?.[0] && void d.setFrame("last", e.target.files[0]), (e.target.value = ""))} />
    </Sheet>
  );
}
