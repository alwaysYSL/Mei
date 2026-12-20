import { Play } from "lucide-react";
import { useContext, useMemo, useState } from "react";
import { resolveAttachmentRefs } from "../../core/db/repositories/attachments";
import { DocContext } from "../documents/DocContext";
import { CodeBlock, CodeBlockCopyButton, type CustomRendererProps } from "streamdown/core";
import { PreviewOverlay } from "./PreviewOverlay";

// Code block HTML dengan tombol Pratinjau (docs/BLUEPRINT.md 15.F, mockup v1.2 nomor 5).
// Didaftarkan sebagai custom renderer Streamdown untuk bahasa html.

export function HtmlCodeBlock({ code, isIncomplete, language }: CustomRendererProps) {
  const [open, setOpen] = useState(false);
  const ctx = useContext(DocContext);
  const conversationId = ctx?.conversationId;
  const resolve = useMemo(() => (conversationId ? (c: string) => resolveAttachmentRefs(conversationId, c) : undefined), [conversationId]);
  return (
    <>
      <CodeBlock code={code} language={language} isIncomplete={isIncomplete} lineNumbers={false}>
        <CodeBlockCopyButton />
        {!isIncomplete && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="flex items-center gap-1 rounded-pill bg-ac-card px-2.5 py-1 text-[12px] font-semibold text-on-ac-card"
          >
            <Play size={11} fill="currentColor" /> Pratinjau
          </button>
        )}
      </CodeBlock>
      {open && (
        <PreviewOverlay
          code={code}
          // Gambar lampiran (lampiran:N) diganti gambar aslinya saat dijalankan dan saat dibagikan.
          resolve={resolve}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
