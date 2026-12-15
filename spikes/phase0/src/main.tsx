import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "streamdown/styles.css";
import "./index.css";
import App from "./App";
import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { appInfo, isNative, secure } from "./lib/platform";
import { record } from "./lib/report";
import { RUN_MARKER } from "./tabs/Background";
import { MARKER_KEY } from "./tabs/Storage";

// Catat pelanggaran CSP sejak awal (blueprint 11.B).
document.addEventListener("securitypolicyviolation", (e) => {
  record("csp", "pelanggaran", {
    directive: e.violatedDirective,
    blocked: e.blockedURI,
    source: e.sourceFile,
    line: e.lineNumber,
    sample: e.sample,
  });
});

async function diagnostics() {
  const info = await appInfo();
  const network = isNative ? await Network.getStatus().catch((e: unknown) => String(e)) : null;
  record("startup", "aplikasi dibuka", {
    build: __BUILD__,
    isNative,
    platform: Capacitor.getPlatform(),
    // Jika bridge diblokir CSP, plugin tidak tersedia dan App.getInfo gagal.
    bridgeOk: isNative ? info.ok : "n/a (browser)",
    appInfo: info.value ?? info.error,
    network,
    userAgent: navigator.userAgent,
    origin: location.origin,
  });

  // Uji background yang tidak selesai berarti aplikasi dihentikan di tengah stream.
  const run = localStorage.getItem(RUN_MARKER);
  if (run) {
    record("background", "uji sebelumnya tidak selesai (aplikasi dihentikan)", JSON.parse(run));
    localStorage.removeItem(RUN_MARKER);
  }

  if (isNative) {
    const marker = await secure.get(MARKER_KEY);
    record("secure-storage", "marker saat startup", {
      buildSekarang: __BUILD__,
      ok: marker.ok,
      marker: marker.ok ? JSON.parse(marker.value ?? "null") : null,
      error: marker.error,
    });
  }
}

void diagnostics();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
