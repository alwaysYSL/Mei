import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import pkg from "./package.json" with { type: "json" };

// CSP (docs/BLUEPRINT.md 11.B). Hanya dipasang di build: dev server React menyisipkan
// script inline (Fast Refresh) yang akan diblokir oleh script-src 'self'.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  // Video Imagine (docs/BLUEPRINT.md 15.W): file di HP lewat 'self', atau URL kie.ai.
  "media-src 'self' https: blob:",
  "font-src 'self' data:",
  "connect-src 'self' https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function csp(): Plugin {
  return {
    name: "mei-csp",
    apply: "build",
    transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), csp()],
  define: {
    // CI rilis mengisi MEI_VERSION_NAME dari tag (v1.2.3 → 1.2.3) agar versi web sama dengan APK.
    __APP_VERSION__: JSON.stringify(process.env.MEI_VERSION_NAME ?? pkg.version),
    __BUILD__: JSON.stringify(process.env.VERSION_CODE ?? "local"),
    // "dev" untuk Mei Dev (alat pengembang tampil di pengaturan), "release" untuk rilis.
    __CHANNEL__: JSON.stringify(process.env.MEI_CHANNEL ?? "dev"),
  },
  build: {
    // Bundle utama berisi renderer Markdown dan KaTeX; bahasa Shiki dipecah per file.
    chunkSizeWarningLimit: 1600,
  },
});
