import type { CapacitorConfig } from "@capacitor/cli";

// Channel "dev" dipakai untuk build pengembangan (Mei Dev, application ID com.alwaysysl.mei.dev),
// diatur lewat applicationIdSuffix di android/app/build.gradle. Lihat docs/BLUEPRINT.md 4.H.
const config: CapacitorConfig = {
  appId: "com.alwaysysl.mei",
  appName: "Mei",
  webDir: "dist",
  android: {
    // Diaktifkan hanya untuk build debug lewat variabel lingkungan di CI.
    webContentsDebuggingEnabled: process.env.MEI_WEBVIEW_DEBUG === "1",
  },
  plugins: {
    CapacitorHttp: { enabled: false },
    SystemBars: {
      insetsHandling: "native",
      initialViewportFitValueHint: "cover",
      style: "DARK",
    },
    Keyboard: {
      resize: "native",
      resizeOnFullScreen: true,
    },
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: "#141414",
    },
  },
};

export default config;
