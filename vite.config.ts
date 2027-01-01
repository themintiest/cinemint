import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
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
  test: {
    dir: "src",
    // Vitest reads every CSS file as empty by default; the contrast test needs it.
    css: true,
    projects: [
      {
        extends: true,
        test: { name: "node", exclude: ["**/*.browser.test.tsx"] },
      },
      {
        extends: true,
        test: {
          name: "browser",
          include: ["**/*.browser.test.tsx"],
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright(),
            viewport: { width: 1200, height: 800 },
            // The engines of WebView2 on Windows and of the webview on macOS.
            instances: [{ browser: "chromium" }, { browser: "webkit" }],
          },
        },
      },
    ],
  },
});
