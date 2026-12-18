// Kartu visual (v1.7, docs/BLUEPRINT.md 15.R): blok ```kartu dari Mei, satu bagian per baris
// "kunci: nilai". Juga dipakai aplikasi sendiri (kartu ringkasan file) lewat spesifikasi yang sama.

export type CardPart =
  | { t: "angka"; value: string; note?: string; trend?: "up" | "down" }
  | { t: "garis"; points: { label: string; value: number }[] }
  | { t: "bagian"; title: string }
  | { t: "batang"; rows: { label: string; value: number; display: string }[] }
  | { t: "perbandingan"; cols: string[]; pick: number | null; rows: { label: string; cells: string[]; best: number | null }[] }
  | { t: "waktu"; items: { date: string; text: string }[] }
  | { t: "daftar"; items: { label: string; value: string }[] };

export interface CardSpec {
  title?: string;
  parts: CardPart[];
  sources: number[];
}

const KEYS: Record<string, string> = {
  judul: "judul", title: "judul",
  angka: "angka", number: "angka", nilai: "angka",
  garis: "garis", line: "garis", tren: "garis", trend: "garis",
  bagian: "bagian", section: "bagian",
  batang: "batang", bar: "batang",
  kolom: "kolom", columns: "kolom",
  baris: "baris", row: "baris",
  waktu: "waktu", event: "waktu", linimasa: "waktu",
  daftar: "daftar", item: "daftar",
  sumber: "sumber", sources: "sumber", source: "sumber",
};

const cells = (v: string) => v.split("|").map((x) => x.trim());
const starred = (v: string) => /\*\s*$/.test(v);
const unstar = (v: string) => v.replace(/\s*\*+\s*$/, "").trim();

/**
 * Angka dari teks Indonesia atau Inggris: "1,96" → 1.96, "1.284" → 1284, "+6,1%" → 6.1,
 * "Rp2,31 jt" → 2.31. NaN jika tidak ada angka.
 */
export function parseNumber(raw: string): number {
  const m = raw.replace(/\s/g, "").replace(/−/g, "-").match(/-?\d[\d.,]*/);
  if (!m) return NaN;
  const neg = m[0].startsWith("-");
  let s = m[0].replace(/^-/, "").replace(/[.,]$/, "");
  if (s.includes(",") && s.includes(".")) {
    // Pemisah yang muncul terakhir adalah desimal.
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = /^\d{1,3}(,\d{3})+$/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }
  return (neg ? -1 : 1) * Number(s);
}

function trendOf(note: string): "up" | "down" | undefined {
  if (/^\s*\+|\b(naik|meningkat|bertambah|lebih tinggi|up|rose|increase)/i.test(note)) return "up";
  if (/^\s*[-−]|\b(turun|menurun|berkurang|lebih rendah|down|fell|decrease)/i.test(note)) return "down";
  return undefined;
}

/** Mengurai isi blok kartu. Mengembalikan null jika tidak ada bagian yang bisa digambar. */
export function parseCard(code: string): CardSpec | null {
  const spec: CardSpec = { parts: [], sources: [] };
  const last = () => spec.parts[spec.parts.length - 1];
  for (const raw of code.split("\n")) {
    const line = raw.trim();
    const m = line.match(/^[-*]?\s*([a-zA-Z]+)\s*:\s*(.*)$/);
    if (!m) continue;
    const key = KEYS[m[1].toLowerCase()];
    const v = m[2].trim();
    if (!key || !v) continue;
    switch (key) {
      case "judul":
        spec.title = v;
        break;
      case "angka": {
        const [value, ...rest] = cells(v);
        const note = rest.join(" · ");
        spec.parts.push({ t: "angka", value, ...(note ? { note, trend: trendOf(note) } : {}) });
        break;
      }
      case "garis": {
        const points = cells(v)
          .map((item) => {
            const i = item.lastIndexOf(" ");
            const label = i > 0 ? item.slice(0, i).trim() : "";
            return { label, value: parseNumber(i > 0 ? item.slice(i + 1) : item) };
          })
          .filter((p) => Number.isFinite(p.value));
        if (points.length >= 2) spec.parts.push({ t: "garis", points: points.slice(0, 24) });
        break;
      }
      case "bagian":
        spec.parts.push({ t: "bagian", title: v });
        break;
      case "batang": {
        const [label, value, display] = cells(v);
        const n = parseNumber(value ?? "");
        if (!label || !Number.isFinite(n)) break;
        const row = { label, value: n, display: display || value };
        const prev = last();
        if (prev?.t === "batang") {
          if (prev.rows.length < 8) prev.rows.push(row);
        } else spec.parts.push({ t: "batang", rows: [row] });
        break;
      }
      case "kolom": {
        const cols = cells(v).slice(0, 4);
        const pick = cols.findIndex(starred);
        spec.parts.push({ t: "perbandingan", cols: cols.map(unstar), pick: pick >= 0 ? pick : null, rows: [] });
        break;
      }
      case "baris": {
        const prev = last();
        if (prev?.t !== "perbandingan") break;
        const [label, ...rest] = cells(v);
        const values = rest.slice(0, prev.cols.length);
        const best = values.findIndex(starred);
        if (label && prev.rows.length < 10) prev.rows.push({ label, cells: values.map(unstar), best: best >= 0 ? best : null });
        break;
      }
      case "waktu": {
        const [date, ...rest] = cells(v);
        const text = rest.join(" · ");
        if (!date || !text) break;
        const prev = last();
        if (prev?.t === "waktu") {
          if (prev.items.length < 10) prev.items.push({ date, text });
        } else spec.parts.push({ t: "waktu", items: [{ date, text }] });
        break;
      }
      case "daftar": {
        const [label, ...rest] = cells(v);
        const value = rest.join(" · ");
        if (!label) break;
        const prev = last();
        if (prev?.t === "daftar") {
          if (prev.items.length < 12) prev.items.push({ label, value });
        } else spec.parts.push({ t: "daftar", items: [{ label, value }] });
        break;
      }
      case "sumber":
        spec.sources = [...new Set((v.match(/\d{1,2}/g) ?? []).map(Number))].slice(0, 6);
        break;
    }
  }
  const drawable = spec.parts.filter((p) => p.t !== "bagian" && !(p.t === "perbandingan" && !p.rows.length));
  return drawable.length ? spec : null;
}

/** Kartu sebagai teks biasa untuk Salin dan Bagikan. */
export function cardText(spec: CardSpec): string {
  const out: string[] = [];
  if (spec.title) out.push(`**${spec.title}**`);
  for (const p of spec.parts) {
    switch (p.t) {
      case "angka":
        out.push(`${p.value}${p.note ? ` (${p.note})` : ""}`);
        break;
      case "garis":
        out.push(p.points.map((x) => `${x.label} ${x.value.toLocaleString("id-ID")}`).join(" · "));
        break;
      case "bagian":
        out.push("", `${p.title}:`);
        break;
      case "batang":
        out.push(...p.rows.map((r) => `- ${r.label}: ${r.display}`));
        break;
      case "perbandingan":
        out.push(`| | ${p.cols.join(" | ")} |`, `|---|${p.cols.map(() => "---").join("|")}|`, ...p.rows.map((r) => `| ${r.label} | ${p.cols.map((_, i) => r.cells[i] ?? "").join(" | ")} |`));
        if (p.pick !== null) out.push(`Pilihan: ${p.cols[p.pick]}`);
        break;
      case "waktu":
        out.push(...p.items.map((e) => `- ${e.date}: ${e.text}`));
        break;
      case "daftar":
        out.push(...p.items.map((e) => `- ${e.label}: ${e.value}`));
        break;
    }
  }
  if (spec.sources.length) out.push(`Sumber: ${spec.sources.map((n) => `[${n}]`).join(" ")}`);
  return out.join("\n");
}

/** Mengganti semua blok kartu di teks dengan versi teks biasanya. */
export function plainCards(text: string): string {
  return text.replace(/```(?:kartu|card)[^\n]*\n([\s\S]*?)(?:```|$)/g, (_all, body: string) => {
    const spec = parseCard(body);
    return spec ? cardText(spec) : body.trim();
  });
}
