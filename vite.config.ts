import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Keep Rust errors visible when Vite runs inside `tauri dev`.
  clearScreen: false,
  server: {
    // Must match devUrl in src-tauri/tauri.conf.json.
    port: 1420,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: {
    // The oldest webviews the app supports: WebView2 updates itself, macOS 15 ships Safari 18.
    target: ["chrome111", "safari18"],
  },
  // Vitest reads every CSS file as empty by default; the contrast test needs it.
  test: { dir: "src", css: true },
});
