import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Tauri expects a fixed port (tauri.conf.json → build.devUrl) and needs the dev server to fail
// rather than move to another port.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, fs: { allow: ["../.."] }, watch: { ignored: ["**/src-tauri/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  build: {
    // The webviews Tauri 2 runs on (WebView2, WKWebView on macOS 11+, WebKitGTK 4.1).
    target: ["es2022", "chrome105", "safari15"],
    chunkSizeWarningLimit: 4000,
    sourcemap: false,
  },
});
