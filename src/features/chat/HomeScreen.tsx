import { useEffect } from "react";
import { Header } from "../../components/layout/Header";
import { MeiMark } from "../../components/ui/MeiMark";
import { useSettings } from "../../core/db/repositories/settings";
import { greeting } from "../persona/microcopy";
import { HomeToday } from "./HomeToday";
import { Composer } from "./components/Composer";
import { useUi } from "../../stores/ui";
import { UpdateBanner } from "../updates/UpdateBanner";

// Layar utama (mockup v1.9 opsi D): sapaan, lalu maksimal 2 ubin "hari ini" dan 2 chat terakhir di
// atas composer. Pengguna baru tanpa riwayat hanya melihat sapaan.

export function HomeScreen() {
  const settings = useSettings();
  // Ubin dan chat terakhir disembunyikan begitu pengguna mulai mengetik, agar composer yang memanjang tidak menimpanya.
  const typing = useUi((s) => !!s.drafts.home || !!s.pending.home?.length);
  const intro = useUi((s) => s.intro);
  // Kiriman dari aplikasi lain: kalimat di bawah sapaan menyesuaikan, sampai draf dikirim atau dikosongkan.
  const shared = useUi((s) => s.shared);
  const setShared = useUi((s) => s.setShared);
  useEffect(() => {
    if (shared && !typing) setShared(null);
  }, [shared, typing, setShared]);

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
            {shared && <p className="mt-2 text-[15px] text-muted">{shared === "text" ? "Teks kirimanmu sudah di kotak pesan." : "File kirimanmu sudah siap. Mau diapakan?"}</p>}
          </div>
        </div>
        <div className={typing ? "hidden" : intro === "running" ? "opacity-0" : "anim-msg"}>
          <HomeToday />
        </div>
      </main>
      <Composer conversationId={null} />
    </div>
  );
}
