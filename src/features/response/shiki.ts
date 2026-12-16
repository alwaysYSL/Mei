import type { CodeHighlighterPlugin, HighlightOptions, HighlightResult } from "streamdown";
import type { HighlighterCore, LanguageRegistration } from "shiki/core";

// Plugin syntax highlighting untuk Streamdown dengan bahasa terbatas (docs/BLUEPRINT.md 9.A).
// Plugin bawaan (@streamdown/code) membundel semua grammar Shiki (±13 MB di Phase 0).
// Di sini setiap bahasa dimuat terpisah saat pertama kali dipakai, dan bahasa lain tampil tanpa warna.

type LangLoader = () => Promise<{ default: LanguageRegistration[] }>;

const LANGS: Record<string, LangLoader> = {
  typescript: () => import("@shikijs/langs/typescript"),
  tsx: () => import("@shikijs/langs/tsx"),
  javascript: () => import("@shikijs/langs/javascript"),
  jsx: () => import("@shikijs/langs/jsx"),
  json: () => import("@shikijs/langs/json"),
  bash: () => import("@shikijs/langs/bash"),
  python: () => import("@shikijs/langs/python"),
  html: () => import("@shikijs/langs/html"),
  css: () => import("@shikijs/langs/css"),
  sql: () => import("@shikijs/langs/sql"),
  markdown: () => import("@shikijs/langs/markdown"),
  yaml: () => import("@shikijs/langs/yaml"),
  kotlin: () => import("@shikijs/langs/kotlin"),
  java: () => import("@shikijs/langs/java"),
  go: () => import("@shikijs/langs/go"),
  rust: () => import("@shikijs/langs/rust"),
  php: () => import("@shikijs/langs/php"),
  c: () => import("@shikijs/langs/c"),
  dart: () => import("@shikijs/langs/dart"),
  swift: () => import("@shikijs/langs/swift"),
  diff: () => import("@shikijs/langs/diff"),
};

const ALIASES: Record<string, string> = {
  ts: "typescript", js: "javascript", mjs: "javascript", cjs: "javascript", sh: "bash", shell: "bash", shellscript: "bash",
  zsh: "bash", console: "bash", py: "python", md: "markdown", yml: "yaml", kt: "kotlin", golang: "go", rs: "rust",
  "c++": "c", cpp: "c", cc: "c", h: "c", htm: "html", xml: "html", jsonc: "json", json5: "json",
};

export const THEMES = ["github-light-default", "github-dark-default"] as const;

export function resolveLang(lang: string): string | null {
  const l = lang.trim().toLowerCase();
  const id = ALIASES[l] ?? l;
  return id in LANGS ? id : null;
}

let highlighter: Promise<HighlighterCore> | null = null;
const loading = new Map<string, Promise<void>>();
const cache = new Map<string, HighlightResult>();
const CACHE_MAX = 200;

function getHighlighter() {
  highlighter ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, light, dark] = await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
      import("@shikijs/themes/github-light-default"),
      import("@shikijs/themes/github-dark-default"),
    ]);
    return createHighlighterCore({
      themes: [light.default, dark.default],
      langs: [],
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
  })();
  // Gagal memuat (misalnya chunk gagal diunduh) tidak boleh mematikan highlight selama sesi.
  highlighter.catch(() => {
    highlighter = null;
  });
  return highlighter;
}

async function ensureLang(h: HighlighterCore, id: string) {
  if (h.getLoadedLanguages().includes(id)) return;
  let p = loading.get(id);
  if (!p) {
    p = LANGS[id]()
      .then((m) => h.loadLanguage(...m.default))
      .catch((e: unknown) => {
        loading.delete(id);
        throw e;
      });
    loading.set(id, p);
  }
  await p;
}

/** Memuat highlighter di latar belakang setelah aplikasi terbuka, agar jawaban pertama tidak tersendat. */
export function warmUpHighlighter() {
  void getHighlighter().then((h) => Promise.all(["typescript", "bash", "python", "json"].map((l) => ensureLang(h, l)))).catch(() => {});
}

export const codePlugin: CodeHighlighterPlugin = {
  name: "shiki",
  type: "code-highlighter",
  supportsLanguage: (lang) => resolveLang(lang) !== null,
  getSupportedLanguages: () => Object.keys(LANGS) as never,
  getThemes: () => [THEMES[0], THEMES[1]],
  highlight({ code, language, isIncomplete }: HighlightOptions, callback?: (r: HighlightResult) => void) {
    const id = resolveLang(language);
    if (!id) return null;
    const key = `${id}\n${code}`;
    const hit = cache.get(key);
    if (hit) return hit;
    void getHighlighter()
      .then(async (h) => {
        await ensureLang(h, id);
        const result = h.codeToTokens(code, { lang: id, themes: { light: THEMES[0], dark: THEMES[1] } });
        if (!isIncomplete) {
          if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
          cache.set(key, result);
        }
        callback?.(result);
      })
      .catch(() => {});
    return null;
  },
};
