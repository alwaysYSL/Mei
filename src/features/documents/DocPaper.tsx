import { Fragment } from "react";
import { parseDocument, type Block, type Run } from "./parse";

// Isi penampil dokumen (mockup v1.2 nomor 20). Dibaca dengan parser yang sama dengan penulis
// DOCX/PDF, sehingga yang tampil sama dengan isi file: tabel polos dengan baris judul biru, tanpa
// kontrol renderer chat. Dimuat terpisah saat penampil dibuka.

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((r, i) => {
        const parts = r.text.split("\n");
        let node = (
          <>
            {parts.map((p, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {p}
              </Fragment>
            ))}
          </>
        );
        if (r.code) node = <code className="rounded-[4px] bg-[#f3f4f6] px-1 font-mono text-[0.88em]">{node}</code>;
        if (r.italic) node = <em>{node}</em>;
        if (r.bold) node = <strong>{node}</strong>;
        return <Fragment key={i}>{node}</Fragment>;
      })}
    </>
  );
}

function BlockView({ b, level }: { b: Block; level: number }) {
  switch (b.type) {
    case "heading":
      if (level === 0) return <h1 className="mb-3 text-[22px] leading-tight font-bold text-[#1f3864]"><Runs runs={b.runs} /></h1>;
      if (level === 1)
        return <h2 className="mt-5 mb-1.5 border-b border-[#c7d2e5] pb-0.5 text-[16px] font-bold text-[#2b579a]"><Runs runs={b.runs} /></h2>;
      if (level === 2) return <h3 className="mt-4 mb-1 text-[14px] font-bold text-[#2b579a]"><Runs runs={b.runs} /></h3>;
      return <h4 className="mt-3 mb-1 text-[13px] font-bold text-[#404040]"><Runs runs={b.runs} /></h4>;
    case "paragraph":
      return <p className="mb-2"><Runs runs={b.runs} /></p>;
    case "quote":
      return <blockquote className="mb-2 border-l-[3px] border-[#bfbfbf] pl-3 text-[#595959] italic"><Runs runs={b.runs} /></blockquote>;
    case "list":
      return (
        <div className="mb-2">
          {b.items.map((it, i) => (
            <div key={i} className="flex gap-2" style={{ paddingLeft: it.level * 18 }}>
              <span className="w-4 shrink-0 text-right">{b.ordered ? `${it.n}.` : "•"}</span>
              <span className="min-w-0 flex-1"><Runs runs={it.runs} /></span>
            </div>
          ))}
        </div>
      );
    case "table": {
      const [head, ...body] = b.rows;
      return (
        <div className="mb-3 overflow-x-auto">
          <table className="w-full border-collapse text-[11.5px]">
            {head && (
              <thead>
                <tr>
                  {head.map((c, i) => (
                    <th key={i} className="bg-[#2b579a] px-2 py-1.5 text-left font-semibold text-white"><Runs runs={c} /></th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody>
              {body.map((row, ri) => (
                <tr key={ri} className={ri % 2 ? "bg-[#f8f9fb]" : ""}>
                  {head?.map((_, ci) => (
                    <td key={ci} className="border-b border-[#e5e7eb] px-2 py-1.5 align-top"><Runs runs={row[ci] ?? []} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case "code":
      return <pre className="mb-2 overflow-x-auto bg-[#f3f4f6] px-2.5 py-2 font-mono text-[11.5px] whitespace-pre">{b.text}</pre>;
    case "rule":
      return <hr className="my-3 border-[#d9d9d9]" />;
    case "pagebreak":
      return <div className="my-4 border-t border-dashed border-[#c7c7c7]" aria-label="Halaman baru" />;
  }
}

export default function DocPaper({ content }: { content: string }) {
  const blocks = parseDocument(content);
  const usesTitle = blocks.some((b) => b.type === "heading" && b.depth === 1);
  let titleUsed = false;
  return (
    <div className="text-[13px] leading-[1.55] text-[#1a1a1a]">
      {blocks.map((b, i) => {
        let level = 0;
        if (b.type === "heading") {
          if (b.depth === 1 && !titleUsed) titleUsed = true;
          else level = usesTitle ? b.depth - 1 : b.depth;
        }
        return <BlockView key={i} b={b} level={level} />;
      })}
    </div>
  );
}
