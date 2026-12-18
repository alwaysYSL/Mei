// Membuat XLSX dari isi buatan Mei (docs/BLUEPRINT.md 15.N). Isi berupa tabel Markdown (setiap tabel
// menjadi satu sheet, dinamai dari judul ## di atasnya) atau CSV. Angka polos ditulis sebagai angka
// agar bisa dijumlahkan di Excel. Dimuat terpisah saat pertama kali dipakai.

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Cell = string | number;

const NUM = /^-?\d+(?:\.\d+)?$/;

function toCell(raw: string): Cell {
  const s = raw.trim().replace(/^\*\*(.*)\*\*$/, "$1");
  return NUM.test(s) && s.length < 16 ? Number(s) : s;
}

function splitRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

function csvRows(text: string): Cell[][] {
  const rows: Cell[][] = [];
  const delim = (text.split("\n")[0].match(/;/g)?.length ?? 0) > (text.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : text.includes("\t") ? "\t" : ",";
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      if (row.some((c) => c.trim())) rows.push(row.map(toCell));
      row = [];
      cur = "";
    } else cur += ch;
  }
  row.push(cur);
  if (row.some((c) => c.trim())) rows.push(row.map(toCell));
  return rows;
}

/** Tabel-tabel Markdown beserta nama sheet-nya. */
export function parseSheets(content: string): { name: string; rows: Cell[][] }[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const sheets: { name: string; rows: Cell[][] }[] = [];
  let heading = "";
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i].trim();
    const h = l.match(/^#{1,6}\s+(.+)/);
    if (h) {
      heading = h[1].replace(/^Sheet:\s*/i, "").trim();
      continue;
    }
    if (l.startsWith("|") && /^\|?\s*:?-{2,}/.test(lines[i + 1]?.trim() ?? "")) {
      const rows: Cell[][] = [splitRow(l)];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(splitRow(lines[i++]).map(toCell));
      i--;
      sheets.push({ name: heading || `Sheet${sheets.length + 1}`, rows });
      heading = "";
    }
  }
  if (sheets.length) return sheets;
  const rows = csvRows(content.trim());
  return rows.length ? [{ name: "Sheet1", rows }] : [];
}

export async function writeXlsx(content: string): Promise<Blob> {
  const XLSX = await import("xlsx");
  const sheets = parseSheets(content);
  if (!sheets.length) throw new Error("No table found. Give Markdown tables or CSV for an .xlsx file.");
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const s of sheets) {
    let name = s.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || "Sheet";
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${name.slice(0, 28)} ${n}`;
    used.add(name.toLowerCase());
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    // Lebar kolom mengikuti isi terpanjang.
    const cols = Math.max(...s.rows.map((r) => r.length));
    ws["!cols"] = Array.from({ length: cols }, (_, c) => ({ wch: Math.min(50, Math.max(8, ...s.rows.map((r) => String(r[c] ?? "").length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return new Blob([out], { type: XLSX_MIME });
}
