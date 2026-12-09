// A dev server for recording the demo: the desktop app's own Vite config with hot reload and
// file watching turned off, so edits elsewhere in the repository cannot reload the page (and
// wipe the in-memory project) in the middle of a take.
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, "../../apps/desktop");
const require = createRequire(resolve(appDir, "package.json"));
const react = require("@vitejs/plugin-react").default ?? require("@vitejs/plugin-react");

export default {
  root: appDir,
  configFile: false,
  // Its own dependency cache, so it never rewrites the one other dev servers of the app use.
  cacheDir: process.env.DEMO_VITE_CACHE ?? resolve(tmpdir(), "animestudio-demo-vite"),
  plugins: [react()],
  clearScreen: false,
  envPrefix: ["VITE_", "TAURI_ENV_"],
  server: {
    port: Number(process.env.DEMO_PORT ?? 1431),
    strictPort: true,
    fs: { allow: [resolve(appDir, "../..")] },
    hmr: false,
    watch: null,
  },
};
