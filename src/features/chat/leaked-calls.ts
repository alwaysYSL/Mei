import type { ToolCall } from "../../core/api/client";

// Pemanggilan alat yang ditulis model sebagai teks (v1.8). Sebagian model (misalnya Qwen lewat
// gateway tertentu) menulis panggilan alat di isi jawaban, bukan di `tool_calls`. Sebelumnya teks itu
// hanya dibuang, sehingga alat tidak pernah berjalan dan model bisa "melaporkan" hasil karangan.
// Sekarang panggilan itu dikenali dan dijalankan seperti biasa; teks setelah panggilan pertama
// (yang ditulis tanpa hasil alat) dibuang. Format yang dikenali:
// - <tool_call>{"name": "...", "arguments": {...}}</tool_call>
// - <function=NAME><parameter=K>V</parameter>…</function>   (boleh di dalam <tool_call>)
// - <invoke name="NAME"><parameter name="K">V</parameter>…</invoke>
// Di dalam blok kode dan inline code (`…`) tidak pernah dianggap panggilan (inline sejak v1.10.1:
// penjelasan format seperti `<invoke name="gh_read">` sebelumnya ikut dijalankan).

export interface Leaked {
  calls: ToolCall[];
  /** Teks sebelum panggilan pertama. */
  before: string;
}

function value(raw: string): unknown {
  const v = raw.replace(/^\n|\n$/g, "");
  const t = v.trim();
  if (/^(?:[[{"]|-?\d+(?:\.\d+)?$|true$|false$|null$)/.test(t)) {
    try {
      return JSON.parse(t);
    } catch {
      // Biarkan sebagai teks.
    }
  }
  return v;
}

function params(inner: string, re: RegExp): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const m of inner.matchAll(re)) out[m[1]] = value(m[2]);
  return out;
}

/** Rentang inline code (`…`) di satu baris. */
function inlineCode(text: string): [number, number][] {
  return [...text.matchAll(/`[^`\n]+`/g)].map((m) => [m.index!, m.index! + m[0].length]);
}

/** Bagian teks di luar blok kode, dengan posisi aslinya. */
function proseRanges(text: string): [number, number][] {
  const out: [number, number][] = [];
  const fence = /```[\s\S]*?(?:```|$)/g;
  let last = 0;
  for (const m of text.matchAll(fence)) {
    out.push([last, m.index!]);
    last = m.index! + m[0].length;
  }
  out.push([last, text.length]);
  return out;
}

export function parseLeakedCalls(text: string, known: Set<string>): Leaked | null {
  if (!/<(?:tool_call|function=|invoke)/i.test(text)) return null;
  const found: { at: number; name: string; args: Record<string, unknown> }[] = [];
  for (const [a, b] of proseRanges(text)) {
    const part = text.slice(a, b);
    for (const m of part.matchAll(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/gi)) {
      try {
        const j = JSON.parse(m[1]) as { name?: string; arguments?: unknown; parameters?: unknown };
        const args = typeof j.arguments === "string" ? (JSON.parse(j.arguments) as Record<string, unknown>) : ((j.arguments ?? j.parameters ?? {}) as Record<string, unknown>);
        if (j.name) found.push({ at: a + m.index!, name: j.name, args });
      } catch {
        // Bukan JSON yang utuh.
      }
    }
    for (const m of part.matchAll(/<function=([\w.-]+)>([\s\S]*?)(?:<\/function>|$)/gi)) {
      const start = part.lastIndexOf("<tool_call>", m.index!);
      const at = start >= 0 && !/<\/tool_call>/i.test(part.slice(start, m.index!)) ? start : m.index!;
      found.push({ at: a + at, name: m[1], args: params(m[2], /<parameter=([\w.-]+)>([\s\S]*?)<\/parameter>/gi) });
    }
    for (const m of part.matchAll(/<invoke\s+name="([\w.-]+)"\s*>([\s\S]*?)(?:<\/invoke>|$)/gi)) {
      found.push({ at: a + m.index!, name: m[1], args: params(m[2], /<parameter\s+name="([\w.-]+)"\s*>([\s\S]*?)<\/parameter>/gi) });
    }
  }
  // Pembuka panggilan di dalam inline code adalah contoh di teks, bukan panggilan. Hanya pembukanya
  // yang dicek, karena isi parameter (misalnya Markdown untuk gh_write) boleh berisi backtick.
  const inline = inlineCode(text);
  const calls = found.filter((f) => known.has(f.name) && !inline.some(([s, e]) => f.at > s && f.at < e)).sort((x, y) => x.at - y.at);
  if (!calls.length) return null;
  return {
    before: text.slice(0, calls[0].at).replace(/<\/?(?:tool_calls?|function_calls)>\s*$/i, ""),
    calls: calls.slice(0, 8).map((c, i) => ({ id: `leak_${Date.now().toString(36)}_${i}`, name: c.name, arguments: JSON.stringify(c.args) })),
  };
}
