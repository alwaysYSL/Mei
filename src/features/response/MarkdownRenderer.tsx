import { createMathPlugin } from "@streamdown/math";
import "katex/dist/katex.min.css";
import { memo, useMemo, type ComponentProps } from "react";
import remarkBreaks from "remark-breaks";
import { defaultRemarkPlugins, Streamdown, type Components } from "streamdown/core";
import "streamdown/styles.css";
import { openExternal } from "../../core/platform/native";
import { ImageCard } from "./ImageCard";
import { preprocessMarkdown } from "./math-preprocess";
import { codePlugin, THEMES } from "./shiki";
import { urlTransform } from "./url-transform";

// Renderer jawaban Mei (docs/BLUEPRINT.md 9). Tidak bergantung pada provider.
// - streamdown/core: HTML mentah dari model tampil sebagai teks (tanpa rehype-raw).
// - Math: KaTeX dengan $…$ inline (model memakai $ tunggal, Phase 0).
// - Kode: Shiki dengan bahasa terbatas (shiki.ts).

const math = createMathPlugin({ singleDollarTextMath: true });
const plugins = { code: codePlugin, math };
// Baris baru tunggal dari model ditampilkan sebagai baris baru, seperti yang dimaksud model.
const remarkPlugins = [...Object.values(defaultRemarkPlugins), remarkBreaks];


function domainOf(href: string): string | null {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function Link({ href, children }: ComponentProps<"a">) {
  if (!href) return <span>{children}</span>;
  const text = typeof children === "string" ? children : null;
  const domain = domainOf(href);
  // Tampilkan domain jika teks link berbeda dari URL-nya, agar link tidak menyesatkan.
  const showDomain = domain && text !== null && !text.includes(domain);
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        void openExternal(href);
      }}
      className="font-medium underline decoration-[var(--line)] decoration-1 underline-offset-[3px] active:opacity-70"
      rel="noopener noreferrer"
    >
      {children}
      {showDomain && <span className="ml-1 text-[0.8em] font-normal text-[var(--muted-fg)] no-underline">({domain})</span>}
    </a>
  );
}

const components: Components = {
  // H1 dari model dirender setara H2 agar tidak terlalu besar di layar HP (blueprint 9.B).
  h1: ({ children }) => <h2 className="mei-h mei-h2">{children}</h2>,
  h2: ({ children }) => <h2 className="mei-h mei-h2">{children}</h2>,
  h3: ({ children }) => <h3 className="mei-h mei-h3">{children}</h3>,
  h4: ({ children }) => <h4 className="mei-h mei-h3">{children}</h4>,
  h5: ({ children }) => <h5 className="mei-h mei-h3">{children}</h5>,
  h6: ({ children }) => <h6 className="mei-h mei-h3">{children}</h6>,
  a: Link as Components["a"],
  img: ({ src, alt }) => (typeof src === "string" ? <ImageCard src={src} alt={alt ?? ""} /> : null),
};

const translations = {
  close: "Tutup",
  copied: "Tersalin",
  copyCode: "Salin kode",
  copyLink: "Salin link",
  copyTable: "Salin tabel",
  copyTableAsCsv: "Salin sebagai CSV",
  copyTableAsMarkdown: "Salin sebagai Markdown",
  copyTableAsTsv: "Salin sebagai TSV",
  exitFullscreen: "Keluar layar penuh",
  imageNotAvailable: "Gambar tidak tersedia",
  openLink: "Buka link",
  viewFullscreen: "Layar penuh",
};

const controls = {
  table: { copy: true, download: false, fullscreen: true },
  code: { copy: true, download: false },
  image: false,
} as const;

export const MarkdownRenderer = memo(function MarkdownRenderer({ text, streaming }: { text: string; streaming: boolean }) {
  const source = useMemo(() => preprocessMarkdown(text), [text]);
  return (
    <Streamdown
      className={`mei-md ${streaming ? "mei-md-streaming" : ""}`}
      mode={streaming ? "streaming" : "static"}
      isAnimating={streaming}
      animated={{ animation: "fadeIn", duration: 180 }}
      caret={streaming ? "block" : undefined}
      plugins={plugins}
      remarkPlugins={remarkPlugins}
      components={components}
      urlTransform={urlTransform}
      linkSafety={{ enabled: false }}
      controls={controls}
      translations={translations}
      shikiTheme={[THEMES[0], THEMES[1]]}
      lineNumbers={false}
    >
      {source}
    </Streamdown>
  );
});
