import { useState } from "react";
import { Navigate, useParams } from "react-router";
import { Header } from "../../components/layout/Header";
import { MeiMark } from "../../components/ui/MeiMark";
import { activePath, useConversation, useMessages } from "../../core/db/repositories/conversations";
import { Composer } from "./components/Composer";

// Layar percakapan. Renderer Markdown (Streamdown) dipasang di Phase 4;
// untuk sementara isi pesan tampil sebagai teks biasa.

export function ChatScreen() {
  const { id } = useParams();
  const conversation = useConversation(id);
  const messages = useMessages(id);
  const [text, setText] = useState("");

  if (conversation === null) return <Navigate to="/" replace />;
  const path = conversation && messages ? activePath(messages, conversation.currentLeafId) : [];

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5">
        <div className="mt-auto flex flex-col gap-[18px] py-2">
          {path.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="max-w-[82%] self-end rounded-[24px_24px_6px_24px] bg-user px-[15px] py-[11px] text-[15px] leading-[1.45] whitespace-pre-wrap">
                {m.content}
              </div>
            ) : (
              <div key={m.id} className="text-[15px] leading-[1.6]">
                <div className="mb-1.5 flex items-center gap-2 text-[12.5px] text-muted">
                  <MeiMark size={18} className="text-fg" /> Mei
                </div>
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ),
          )}
        </div>
      </main>
      <Composer text={text} setText={setText} />
    </div>
  );
}
