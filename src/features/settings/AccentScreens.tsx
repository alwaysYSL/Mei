import { ArrowUp, Check, ChartColumn, CircleDot, Globe, LayoutGrid, Link, MessageSquare, Palette, SquareCheck, Star, TextCursor, ToggleRight, TriangleAlert } from "lucide-react";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { ScreenHeader } from "../../components/layout/ScreenHeader";
import { Button, Toggle } from "../../components/ui/controls";
import { Group, Row } from "../../components/ui/list";
import { Sheet } from "../../components/ui/overlay";
import { setSetting, useSettings, type ThemeSetting } from "../../core/db/repositories/settings";
import { haptic } from "../../core/platform/native";
import {
  ACCENT_PARTS,
  ACCENT_PRESETS,
  accentBase,
  looksLikeDanger,
  parseHex,
  pickerFromHex,
  pickerHex,
  resolveAccent,
  type AccentPart,
  type ThemeName,
} from "../../core/theme/accent";

// Warna aksen (v1.9, mockup "Warna aksen" nomor 1–3): palet di Tampilan, sheet Warna sendiri dengan bar
// Warna dan Kepekatan, dan halaman Bagian berwarna.

function themeOf(pref: ThemeSetting | undefined): ThemeName {
  if (pref === "light" || pref === "dark") return pref;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

const isCustom = (accent: string | null) => !!accent && !ACCENT_PRESETS.some((p) => p.id === accent);

/** Palet di halaman Tampilan: Netral, 7 warna, dan Sendiri, lalu baris Bagian berwarna. */
export function AccentPalette() {
  const settings = useSettings();
  const navigate = useNavigate();
  const [customOpen, setCustomOpen] = useState(false);
  if (!settings) return null;
  const theme = themeOf(settings.theme);
  const accent = settings.accent;
  const pick = (v: string | null) => {
    haptic.tap();
    void setSetting("accent", v);
  };
  const offCount = settings.accentOff.length;
  const custom = isCustom(accent) ? resolveAccent(accent, theme)?.ac : null;

  return (
    <>
      <Group label="Warna aksen" hint={accent ? "Di mode terang warnanya otomatis sedikit lebih gelap agar terbaca." : undefined}>
        <div role="radiogroup" aria-label="Warna aksen" className="grid grid-cols-5 gap-x-2 gap-y-3.5 px-3 pt-4 pb-3.5">
          <Swatch label="Netral" on={!accent} onClick={() => pick(null)} style={{ background: "linear-gradient(135deg, var(--fg) 50%, var(--surface-2) 50%)" }} />
          {ACCENT_PRESETS.map((p) => (
            <Swatch key={p.id} label={p.label} on={accent === p.id} onClick={() => pick(p.id)} style={{ background: resolveAccent(p.id, theme)?.ac }} />
          ))}
          <Swatch
            label="Sendiri"
            on={isCustom(accent)}
            onClick={() => setCustomOpen(true)}
            style={{ background: custom ? `radial-gradient(circle, ${custom} 0 58%, transparent 60%), conic-gradient(#ff4d4d, #ffb84d, #f5e14d, #4dd97a, #4dc3ff, #6b6bff, #d14dff, #ff4d4d)` : "conic-gradient(#ff4d4d, #ffb84d, #f5e14d, #4dd97a, #4dc3ff, #6b6bff, #d14dff, #ff4d4d)" }}
          />
        </div>
        <Row
          icon={<Palette size={20} />}
          label="Bagian berwarna"
          sub={offCount ? `${ACCENT_PARTS.length - offCount} dari ${ACCENT_PARTS.length}` : `Semua (${ACCENT_PARTS.length})`}
          onClick={() => navigate("/settings/appearance/accent")}
        />
      </Group>
      <CustomAccentSheet open={customOpen} onClose={() => setCustomOpen(false)} current={accent} theme={theme} />
    </>
  );
}

function Swatch({ label, on, onClick, style }: { label: string; on: boolean; onClick: () => void; style: CSSProperties }) {
  return (
    <button type="button" role="radio" aria-checked={on} aria-label={label} onClick={onClick} className="flex flex-col items-center gap-1.5">
      <span className={`grid size-[46px] place-items-center rounded-full ${on ? "outline-[2.5px] outline-offset-[3px] outline-fg outline-solid" : ""}`} style={style} />
      <span className={`text-center text-[12px] leading-tight ${on ? "font-semibold text-fg" : "text-muted"}`}>{label}</span>
    </button>
  );
}

const HUE_STOPS = Array.from({ length: 13 }, (_, i) => pickerHex(i * 30, 1)).join(", ");

/** Bar geser 0..1. Penanda digeser dengan transform. */
function Bar({ value, onChange, background, knob, label, valueText }: { value: number; onChange: (v: number) => void; background: string; knob: string; label: string; valueText: string }) {
  const track = useRef<HTMLDivElement>(null);
  const at = (x: number) => {
    const r = track.current?.getBoundingClientRect();
    if (r) onChange(Math.min(1, Math.max(0, (x - r.left) / r.width)));
  };
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={valueText}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        at(e.clientX);
      }}
      onPointerMove={(e) => e.buttons && at(e.clientX)}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") onChange(Math.max(0, value - 0.02));
        if (e.key === "ArrowRight") onChange(Math.min(1, value + 0.02));
      }}
      className="relative mx-[15px] h-[30px] touch-none select-none"
    >
      <div className="absolute inset-y-0 -inset-x-[15px] rounded-full" style={{ background }} />
      <span className="pointer-events-none absolute inset-0" style={{ transform: `translateX(${value * 100}%)` }}>
        <span className="absolute top-1/2 left-0 size-[30px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-[0_1px_6px_rgb(0_0_0/0.45)]" style={{ background: knob }} />
      </span>
    </div>
  );
}

/** Sheet Warna sendiri: bar Warna dan Kepekatan, kode hex, pratinjau. Kecerahan diatur otomatis per tema. */
function CustomAccentSheet({ open, onClose, current, theme }: { open: boolean; onClose: () => void; current: string | null; theme: ThemeName }) {
  return (
    <Sheet open={open} onClose={onClose} title="Warna sendiri">
      {open && <CustomAccentForm current={current} theme={theme} onClose={onClose} />}
    </Sheet>
  );
}

function CustomAccentForm({ current, theme, onClose }: { current: string | null; theme: ThemeName; onClose: () => void }) {
  // Mulai dari warna yang sedang dipakai (palet atau warna sendiri), atau ungu.
  const start = accentBase(current, "dark") ?? pickerHex(290, 0.8);
  const init = pickerFromHex(start) ?? { hue: 290, amount: 0.8 };
  const [hue, setHue] = useState(init.hue);
  const [amount, setAmount] = useState(init.amount);
  const [hex, setHex] = useState(isCustom(current) ? start : pickerHex(init.hue, init.amount));
  const [text, setText] = useState(hex.toUpperCase());

  const fromBars = (h: number, a: number) => {
    setHue(h);
    setAmount(a);
    const v = pickerHex(h, a);
    setHex(v);
    setText(v.toUpperCase());
  };
  const fromText = (t: string) => {
    setText(t);
    const v = t.trim().startsWith("#") ? t.trim() : `#${t.trim()}`;
    if (!/^#[0-9a-f]{6}$/i.test(v)) return;
    const p = pickerFromHex(v);
    if (!p) return;
    setHue(p.hue);
    setAmount(p.amount);
    setHex(v.toLowerCase());
  };

  const valid = !!parseHex(hex);
  const now = resolveAccent(hex, theme);
  const dark = resolveAccent(hex, "dark");
  const light = resolveAccent(hex, "light");
  const pv = { "--pv": now?.ac, "--pv-on": now?.onAc } as CSSProperties;

  return (
    <div className="overflow-y-auto pb-1" style={pv}>
      <label className="flex items-center gap-3 rounded-[20px] bg-surface px-4 py-3">
        <span className="size-10 shrink-0 rounded-[12px]" style={{ background: now?.ac }} />
        <span className="min-w-0 flex-1">
          <span className="block text-[12.5px] text-muted">Kode warna</span>
          <input
            value={text}
            onChange={(e) => fromText(e.target.value)}
            maxLength={7}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Kode warna"
            className="w-full bg-transparent font-mono text-[15px] text-fg outline-none"
          />
        </span>
      </label>

      <div className="mx-1 mt-4 mb-2 text-[13px] text-muted">Warna</div>
      <Bar label="Warna" value={hue / 360} valueText={`${Math.round(hue)}°`} onChange={(v) => fromBars(v * 360, amount)} background={`linear-gradient(90deg, ${HUE_STOPS})`} knob={pickerHex(hue, 1)} />
      <div className="mx-1 mt-4 mb-2 flex justify-between text-[13px] text-muted">
        <span>Kepekatan</span>
        <span>{Math.round(amount * 100)}%</span>
      </div>
      <Bar
        label="Kepekatan"
        value={amount}
        valueText={`${Math.round(amount * 100)}%`}
        onChange={(v) => fromBars(hue, v)}
        background={`linear-gradient(90deg, ${pickerHex(hue, 0)}, ${pickerHex(hue, 1)})`}
        knob={hex}
      />

      <div className="mx-1 mt-4 mb-2 text-[13px] text-muted">Pratinjau</div>
      <div className="flex items-center gap-3 rounded-[20px] bg-surface px-4 py-3.5" aria-hidden>
        <span className="grid size-10 place-items-center rounded-full bg-(--pv) text-(--pv-on)">
          <ArrowUp size={20} strokeWidth={2.2} />
        </span>
        <span className="flex items-center gap-1.5 rounded-full bg-(--pv) px-3 py-1.5 text-[13px] font-semibold text-(--pv-on)">
          <Globe size={15} /> Internet
        </span>
        <span className="flex-1" />
        <span className="relative h-[26px] w-[44px] rounded-full bg-(--pv)">
          <span className="absolute top-[3px] left-[21px] size-5 rounded-full bg-(--pv-on)" />
        </span>
      </div>
      <div className="mx-1 mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[12.5px] text-muted">
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-3.5 rounded-full" style={{ background: dark?.ac }} /> Gelap
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block size-3.5 rounded-full" style={{ background: light?.ac }} /> Terang
        </span>
        <span>· disesuaikan otomatis</span>
      </div>
      {valid && looksLikeDanger(hex) && (
        <p className="mx-1 mt-2.5 flex items-center gap-1.5 text-[12.5px] text-warn">
          <TriangleAlert size={14} className="shrink-0" /> Mirip warna hapus dan error.
        </p>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <Button onClick={onClose}>Batal</Button>
        <button
          type="button"
          disabled={!valid}
          onClick={() => {
            haptic.tap();
            void setSetting("accent", hex.toLowerCase());
            onClose();
          }}
          className="ripple press rounded-pill bg-(--pv) px-4 py-2.5 text-[14px] font-semibold text-(--pv-on) disabled:opacity-40"
        >
          Pakai
        </button>
      </div>
    </div>
  );
}

const PART_ICON: Record<AccentPart, ReactNode> = {
  send: <ArrowUp size={20} />,
  mark: <CircleDot size={20} />,
  link: <Link size={20} />,
  chart: <ChartColumn size={20} />,
  card: <SquareCheck size={20} />,
  ctrl: <ToggleRight size={20} />,
  model: <Star size={20} />,
  bubble: <MessageSquare size={20} />,
  home: <LayoutGrid size={20} />,
  caret: <TextCursor size={20} />,
};

/** Halaman Bagian berwarna: bagian yang dimatikan kembali netral. */
export function AccentPartsScreen() {
  const settings = useSettings();
  const navigate = useNavigate();
  if (!settings) return null;
  const off = new Set(settings.accentOff);
  const toggle = (k: AccentPart, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(k);
    else next.add(k);
    void setSetting("accentOff", ACCENT_PARTS.map((p) => p.key).filter((key) => next.has(key)));
  };
  const groups = [...new Set(ACCENT_PARTS.map((p) => p.group))];
  return (
    <div className="flex h-full flex-col">
      <ScreenHeader title="Bagian berwarna" />
      <main className="pb-safe min-h-0 flex-1 overflow-y-auto pb-6">
        {!settings.accent && (
          <Group className="mt-1" hint="Sakelar di bawah berlaku setelah warna aksen dipilih.">
            <Row icon={<Palette size={20} />} label="Warna aksen: Netral" sub="Pilih warna di Tampilan" onClick={() => navigate(-1)} />
          </Group>
        )}
        {groups.map((g, i) => (
          <Group key={g} label={g} className={i === 0 && settings.accent ? "[&>h2]:mt-1.5" : ""} hint={i === groups.length - 1 ? "Bagian yang dimatikan kembali hitam atau putih. Warna hapus, sukses, dan peringatan tidak ikut berubah." : undefined}>
            {ACCENT_PARTS.filter((p) => p.group === g).map((p) => (
              <Row key={p.key} icon={PART_ICON[p.key]} label={p.label} sub={p.sub}>
                <Toggle label={p.label} checked={!off.has(p.key)} onChange={(v) => toggle(p.key, v)} />
              </Row>
            ))}
          </Group>
        ))}
        {off.size > 0 && (
          <Group>
            <Row icon={<Check size={20} />} label="Nyalakan semua" onClick={() => void setSetting("accentOff", [])} />
          </Group>
        )}
      </main>
    </div>
  );
}
