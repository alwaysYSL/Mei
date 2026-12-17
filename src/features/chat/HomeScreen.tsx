import { useEffect, useState } from "react";
import { Header } from "../../components/layout/Header";
import { MeiMark } from "../../components/ui/MeiMark";
import { useSettings } from "../../core/db/repositories/settings";
import { GREETING_SUB, SUGGESTIONS, greeting, pickExample } from "../persona/microcopy";
import { Composer } from "./components/Composer";
import { useUi } from "../../stores/ui";
import { UpdateBanner } from "../updates/UpdateBanner";

// Layar utama (mockup arah E): sapaan di tengah, empat saran, composer.

export function HomeScreen() {
  const settings = useSettings();
  const setDraft = useUi((s) => s.setDraft);
  // Saran disembunyikan begitu pengguna mulai mengetik, agar composer yang memanjang tidak menimpanya.
  const typing = useUi((s) => !!s.drafts.home || !!s.pending.home?.length);
  const intro = useUi((s) => s.intro);
  // Kiriman dari aplikasi lain: kalimat di bawah sapaan menyesuaikan, sampai draf dikirim atau dikosongkan.
  const shared = useUi((s) => s.shared);
  const setShared = useUi((s) => s.setShared);
  useEffect(() => {
    if (shared && !typing) setShared(null);
  }, [shared, typing, setShared]);
  // Contoh di kartu saran diganti setiap layar dibuka (docs/DESIGN.md 6).
  const [seed] = useState(() => Math.floor(Math.random() * 1000));

  return (
    <div className="flex h-full flex-col">
      <Header />
      <main data-vscroll="" className="relative flex min-h-0 flex-1 flex-col px-5">
        <UpdateBanner />
        <div className="flex flex-1 flex-col items-center justify-center pb-10 text-center">
          {/* Target tali intro. Selama intro hanya titiknya yang tampil; cincinnya dibawa oleh tali.
              Kunci berganti saat intro selesai agar tanda dipasang ulang dan cincinnya muncul
              seketika (tanpa transisi), tepat di frame overlay dilepas. */}
          <span data-mei-target="" className="mb-[18px] flex">
            <MeiMark key={intro} size={44} state={intro === "running" ? "intro" : typing ? "listening" : "idle"} />
          </span>
          <div className={intro === "running" ? "opacity-0" : "anim-msg"}>
            <h1 className="text-[28px] leading-[1.15] font-semibold tracking-[-0.02em]">
              {settings ? greeting(settings.address) : "\u00a0"}
            </h1>
            <p className="mt-2 text-[15px] text-muted">
              {shared === "text" ? "Teks kirimanmu sudah di kotak pesan." : shared ? "File kirimanmu sudah siap. Mau diapakan?" : GREETING_SUB}
            </p>
          </div>
        </div>
        <div className={`grid grid-cols-2 gap-2.5 pb-3 ${typing ? "hidden" : intro === "running" ? "opacity-0" : "anim-msg"}`}>
          {SUGGESTIONS.map((s) => {
            const example = pickExample(s, seed);
            return (
              <button
                key={s.title}
                type="button"
                onClick={() => setDraft("home", `${s.title}: ${example}`)}
                className="rounded-md border border-line bg-surface px-3.5 py-3 text-left text-[13.5px] leading-[1.35] ripple"
              >
                <b className="mb-0.5 block font-semibold">{s.title}</b>
                <span className="text-muted">{example}</span>
              </button>
            );
          })}
        </div>
      </main>
      <Composer conversationId={null} />
    </div>
  );
}
