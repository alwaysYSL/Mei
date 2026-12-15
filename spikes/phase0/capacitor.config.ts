import type { CapacitorConfig } from "@capacitor/cli";

// Aplikasi uji Phase 0. Application ID sengaja berbeda dari aplikasi Mei
// (com.alwaysysl.mei) agar bisa dipasang berdampingan dan tidak berbagi data.
const config: CapacitorConfig = {
  appId: "com.alwaysysl.mei.phase0",
  appName: "Mei Phase 0",
  webDir: "dist",
  android: {
    webContentsDebuggingEnabled: true,
  },
  plugins: {
    // fetch() tidak di-patch. CapacitorHttp hanya dipanggil langsung untuk uji CORS.
    CapacitorHttp: { enabled: false },
  },
};

export default config;
