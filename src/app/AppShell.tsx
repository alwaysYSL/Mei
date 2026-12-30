import { useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useNavigationType } from "react-router";
import { Sidebar } from "../components/layout/Sidebar";
import { Toast } from "../components/ui/Toast";
import { useSettings } from "../core/db/repositories/settings";
import { installBackButton } from "../core/platform/back-button";
import { installRipple } from "../core/platform/ripple";
import { installBackgroundWork } from "../features/chat/background";
import { installAutoRetry } from "../features/chat/chat.service";
import { installImagine } from "../features/imagine/runner";
import { offerBatteryException } from "./battery";
import { BatteryPrompt } from "./BatteryPrompt";
import { ChatSettingsSheet } from "../features/chat/ChatSettingsSheet";
import { MessageInfoSheet } from "../features/chat/MessageInfoSheet";
import { ListSheetHost } from "../features/sources/SourcesSheet";
import { ModelSheet } from "../features/models/ModelSheet";
import { COPY } from "../features/persona/microcopy";
import { checkForUpdate } from "../features/updates/updates";
import { installUpdaterBridge, refreshUpdater } from "../features/updates/in-app";
import { updater } from "../core/platform/updater";
import type { UpdateInfo } from "../core/db/repositories/settings";
import { preloadInBackground } from "./preload";
import { installShareIntake } from "../features/phone/share-intake";
import { purgeOldTrash } from "../features/phone/trash";
import { usePhotoIndexSync } from "../features/phone/photo-index";
import { useUi } from "../stores/ui";
import { IntroOverlay } from "./IntroOverlay";
import { useApplyTheme } from "./useTheme";

// Kerangka aplikasi: layar aktif + overlay global (sidebar, pemilih model, toast).

/** Layar utama dan chat berbagi satu "tingkat"; layar lain (pengaturan) bertingkat di atasnya. */
function screenGroup(pathname: string) {
  return pathname === "/" || pathname.startsWith("/c/") ? "chat" : pathname;
}

export function AppShell() {
  const settings = useSettings();
  useApplyTheme(settings);
  // Indeks foto saat mengisi daya (docs/BLUEPRINT.md 15.O).
  usePhotoIndexSync(settings);

  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();
  const showToast = useUi((s) => s.showToast);
  const intro = useUi((s) => s.intro);
  const path = useRef(location.pathname);
  useEffect(() => {
    path.current = location.pathname;
  }, [location.pathname]);

  useEffect(
    () =>
      installBackButton({
        isHome: () => path.current === "/",
        // React Router menyimpan posisi riwayat di history.state.idx; history.length ikut menghitung entri maju.
        goBack: () => (((window.history.state as { idx?: number } | null)?.idx ?? 0) > 0 ? navigate(-1) : navigate("/", { replace: true })),
        onExitHint: () => showToast(COPY.exitHint),
      }),
    [navigate, showToast],
  );

  useEffect(() => installRipple(), []);
  // Kiriman dari aplikasi lain masuk ke layar utama (docs/BLUEPRINT.md 15.G).
  useEffect(() => installShareIntake(() => navigate("/")), [navigate]);
  // Isi Sampah Mei yang lebih dari 30 hari dihapus permanen (docs/BLUEPRINT.md 15.H).
  useEffect(() => {
    const t = setTimeout(() => void purgeOldTrash().catch(() => {}), 8000);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => installAutoRetry(), []);
  // Update dari dalam aplikasi (docs/BLUEPRINT.md 15.V).
  const update = useRef<UpdateInfo | null>(null);
  const available = settings?.availableUpdate ?? null;
  useEffect(() => {
    update.current = available;
    void refreshUpdater(available);
  }, [available]);
  useEffect(() => installUpdaterBridge(() => update.current), []);
  const autoUpdate = settings ? settings.checkUpdates && settings.autoUpdate : null;
  useEffect(() => {
    if (autoUpdate !== null) void updater.policy(autoUpdate).catch(() => {});
  }, [autoUpdate]);
  useEffect(() => installBackgroundWork((id) => navigate(`/c/${id}`), () => void offerBatteryException(), (id) => navigate(`/imagine/${id}`)), [navigate]);
  // Tugas Imagine yang belum selesai dilanjutkan (docs/BLUEPRINT.md 15.W).
  useEffect(() => installImagine(), []);

  // Layar chat, KaTeX, dan highlighter kode dimuat setelah intro selesai dan aplikasi tenang,
  // agar membuka aplikasi tidak tersendat dan jawaban pertama tetap cepat (blueprint 9.A).
  useEffect(() => {
    if (intro !== "done") return;
    const t = setTimeout(() => void preloadInBackground(), 600);
    // Cek update (maksimal sekali sehari) setelah semuanya tenang.
    const u = setTimeout(() => void checkForUpdate().catch(() => {}), 4000);
    return () => {
      clearTimeout(t);
      clearTimeout(u);
    };
  }, [intro]);

  // Transisi layar ala Android: maju masuk dari kanan, kembali dari kiri.
  // Perpindahan antara layar utama dan chat tidak dianimasikan.
  const group = screenGroup(location.pathname);
  const [prevGroup, setPrevGroup] = useState(group);
  const [anim, setAnim] = useState("");
  if (prevGroup !== group) {
    setPrevGroup(group);
    setAnim(navType === "POP" ? "anim-screen-back" : "anim-screen");
  }

  return (
    <div className="relative mx-auto h-dvh max-w-[640px] overflow-hidden bg-bg">
      {/* Layar aplikasi. Bergeser ke kanan saat sidebar (di belakangnya) dibuka. */}
      <div data-app-content="" className="absolute inset-0 z-10 overflow-hidden bg-bg will-change-transform">
        <div key={group} className={`h-full ${anim} ${location.pathname.startsWith("/settings") ? "bg-settings" : ""}`}>
          <Outlet />
        </div>
      </div>
      <Sidebar />
      <ModelSheet />
      <ChatSettingsSheet />
      <MessageInfoSheet />
      <ListSheetHost />
      <BatteryPrompt />
      <Toast />
      {intro === "running" && <IntroOverlay />}
    </div>
  );
}
