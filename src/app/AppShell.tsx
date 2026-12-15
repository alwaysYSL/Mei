import { useEffect, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { Sidebar } from "../components/layout/Sidebar";
import { Toast } from "../components/ui/Toast";
import { useSettings } from "../core/db/repositories/settings";
import { installBackButton } from "../core/platform/back-button";
import { ChatSettingsSheet } from "../features/chat/ChatSettingsSheet";
import { ModelSheet } from "../features/models/ModelSheet";
import { COPY } from "../features/persona/microcopy";
import { useUi } from "../stores/ui";
import { useApplyTheme } from "./useTheme";

// Kerangka aplikasi: layar aktif + overlay global (sidebar, pemilih model, toast).

export function AppShell() {
  const settings = useSettings();
  useApplyTheme(settings);

  const navigate = useNavigate();
  const location = useLocation();
  const showToast = useUi((s) => s.showToast);
  const path = useRef(location.pathname);
  useEffect(() => {
    path.current = location.pathname;
  }, [location.pathname]);

  useEffect(
    () =>
      installBackButton({
        isHome: () => path.current === "/",
        goBack: () => (window.history.length > 1 ? navigate(-1) : navigate("/", { replace: true })),
        onExitHint: () => showToast(COPY.exitHint),
      }),
    [navigate, showToast],
  );

  return (
    <div className="relative mx-auto h-dvh max-w-[640px] overflow-hidden bg-bg">
      <Outlet />
      <Sidebar />
      <ModelSheet />
      <ChatSettingsSheet />
      <Toast />
    </div>
  );
}
