import { isValidElement, memo, useMemo, type ComponentProps, type ReactNode } from "react";
import remarkBreaks from "remark-breaks";
import { defaultRemarkPlugins, Streamdown, type Components } from "streamdown/core";
import "streamdown/styles.css";
import { openExternal } from "../../core/platform/native";
import type { Source } from "../../core/db/types";
import { ImageCard } from "./ImageCard";
import { InlineImage } from "../images/InlineImage";
import { HtmlCodeBlock } from "../preview/HtmlCodeBlock";
import { DocumentCard } from "../documents/DocumentCard";
import { QuickReplies } from "./QuickReplies";
import { CardBlock } from "./VisualCard";
import { CardSourcesContext } from "./card-sources";
import { cleanModelText } from "./clean";
import { parseImageSrc } from "../images/markers";
import { mayHaveMath, useMathPlugin } from "./math-loader";
import { preprocessMarkdown } from "./math-preprocess";
import { codePlugin, THEMES } from "./shiki";
import { urlTransform } from "./url-transform";

// Renderer jawaban Mei (docs/BLUEPRINT.md 9). Tidak bergantung pada provider.
// - streamdown/core: HTML mentah dari model tampil sebagai teks (tanpa rehype-raw).
// - Math: KaTeX dengan $…$ inline (model memakai $ tunggal, Phase 0). KaTeX dimuat terpisah saat
//   jawaban pertama kali berisi rumus (math-loader.ts); sebelum siap, rumus tampil sebagai teks.
// - Kode: Shiki dengan bahasa terbatas (shiki.ts).

// Code block khusus: HTML mendapat tombol Pratinjau (docs/BLUEPRINT.md 15.F).
// Blok ```dokumen menjadi kartu dokumen (15.J).
const renderers = [
  { language: ["html", "htm"], component: HtmlCodeBlock },
  { language: ["dokumen", "document"], component: DocumentCard },
  // Pilihan jawaban cepat (15.M).
  { language: ["pilihan", "choices"], component: QuickReplies },
  // Kartu visual (15.R).
  { language: ["kartu", "card"], component: CardBlock },
];
const basePlugins = { code: codePlugin, renderers };
const CITE_TITLE = "mei-cite";
// Baris baru tunggal dari model ditampilkan sebagai baris baru, seperti yang dimaksud model.
const remarkPlugins = [...Object.values(defaultRemarkPlugins), remarkBreaks];

function domainOf(href: string): string | null {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Teks polos dari isi link, termasuk yang dibungkus tebal/miring. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children);
  return "";
}

function Link({ href, children, title }: ComponentProps<"a">) {
  if (!href) return <span>{children}</span>;
  // Sitasi [n] ke sumber internet (docs/BLUEPRINT.md 15.E).
  if (title === CITE_TITLE) {
    return (
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          void openExternal(href);
        }}
        className="mei-cite"
      >
        {children}
      </a>
    );
  }
  // Link anchor (misalnya catatan kaki GFM) menggulir di dalam jawaban.
  if (href.startsWith("#")) {
    return (
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          const id = decodeURIComponent(href.slice(1));
          document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
        className="mei-link font-medium text-ac-link underline decoration-[var(--line)] decoration-1 underline-offset-[3px]"
      >
        {children}
      </a>
    );
  }
  const text = textOf(children);
  const domain = domainOf(href);
  // Tampilkan domain jika teks link tidak menyebut domain tujuannya, agar link tidak menyesatkan.
  const showDomain = domain && !text.toLowerCase().includes(domain.toLowerCase());
  return (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        void openExternal(href);
      }}
      className="mei-link font-medium text-ac-link underline decoration-[var(--line)] decoration-1 underline-offset-[3px] active:opacity-70"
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
  img: ({ src, alt }) => {
    if (typeof src !== "string") return null;
    // Penanda gambar dari Mei (docs/BLUEPRINT.md 15.C): dicari, bukan dimuat dari URL.
    const marker = parseImageSrc(src);
    if (marker) return <InlineImage query={marker.query} caption={marker.caption || (alt ?? "")} />;
    return <ImageCard src={src} alt={alt ?? ""} />;
  },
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

export const MarkdownRenderer = memo(function MarkdownRenderer({ text, streaming, sources }: { text: string; streaming: boolean; sources?: Source[] }) {
  const source = useMemo(() => {
    const cites = sources?.length ? new Map(sources.map((s) => [s.n, s.url])) : undefined;
    return preprocessMarkdown(cleanModelText(text), cites ? { cites, citeTitle: CITE_TITLE } : undefined);
  }, [text, sources]);
  const math = useMathPlugin(mayHaveMath(text));
  const plugins = useMemo(() => (math ? { ...basePlugins, math } : basePlugins), [math]);
  return (
    <CardSourcesContext.Provider value={sources}>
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
    </CardSourcesContext.Provider>
  );
});
