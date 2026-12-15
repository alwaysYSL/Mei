import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD__: JSON.stringify(process.env.VERSION_CODE ?? "local"),
    // "dev" untuk Mei Dev (alat pengembang tampil di pengaturan), "release" untuk rilis.
    __CHANNEL__: JSON.stringify(process.env.MEI_CHANNEL ?? "dev"),
  },
});
