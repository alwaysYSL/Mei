// Pembersih teks jawaban model. Sebagian model menulis pemanggilan alat sebagai teks
// (`<function=pilihan>`, `<parameter>`, `</tool_call>`, `<invoke>`), atau menyalin catatan hasil alat
// dari riwayat. Itu bukan untuk pengguna, jadi dibuang dari teks. Isi blok kode tidak diubah.
// - `<function=pilihan>…</function>` diubah menjadi blok ```pilihan agar tetap tampil sebagai tombol.
// - Fungsi lain dibuang beserta isinya.

const TAG_NAMES = "tool_call|tool_calls|function_calls?|function|invoke|parameter|tool_use|tool_result|arg_key|arg_value";
const TAG = new RegExp(`</?(?:${TAG_NAMES})(?:[=\\s][^>]*)?>`, "gi");
const FUNCTION_BLOCK = /<function=([\w.-]+)>([\s\S]*?)(?:<\/function>|$)/gi;
const ANY_TAG = /<\/?[a-z_][\w:-]*(?:[=\s][^>]*)?>/gi;
const MEMO = /\[(?:Phone )?tool results from (?:this|an earlier) reply[\s\S]*?\]/gi;

function cleanProse(s: string): string {
  let out = s.replace(MEMO, "");
  out = out.replace(FUNCTION_BLOCK, (_m, name: string, inner: string) => {
    if (!/^(pilihan|choices)$/i.test(name)) return "";
    const lines = inner
      .replace(ANY_TAG, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    return lines.length ? `\n\n\`\`\`pilihan\n${lines.join("\n")}\n\`\`\`\n` : "";
  });
  // Tag pemanggilan alat yang tersisa, lalu baris yang menjadi kosong karenanya.
  out = out.replace(TAG, "");
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
}

/** Bersihkan di luar blok kode saja. Idempoten: teks yang sudah bersih tidak berubah. */
export function cleanModelText(text: string): string {
  if (!/[<[]/.test(text)) return text;
  const parts = text.split(/(```[\s\S]*?(?:```|$))/g);
  const cleaned = parts.map((p, i) => (i % 2 === 1 ? p : cleanProse(p))).join("");
  return cleaned === text ? text : cleaned.trimEnd();
}
