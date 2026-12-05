import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Documentation guard: every runtime export of the public packages must be mentioned in
 * docs/API.md. Add new functions to the docs in the same change.
 */
const api = readFileSync(join(__dirname, "../../../docs/API.md"), "utf8");

const packages: Record<string, () => Promise<Record<string, unknown>>> = {
  "@anime-studio/core": () => import("../src"),
  "@anime-studio/rigid": () => import("../../rigid/src"),
  "@anime-studio/lipsync": () => import("../../lipsync/src"),
  "@anime-studio/lipsync/node": () => import("../../lipsync/src/node"),
  "@anime-studio/import-svg": () => import("../../import-svg/src"),
  "@anime-studio/import-psd": () => import("../../import-psd/src"),
  "@anime-studio/lottie": () => import("../../lottie/src"),
  "@anime-studio/react": () => import("../../react/src"),
  "@anime-studio/cli": () => import("../../cli/src"),
};

describe("docs/API.md", () => {
  for (const [name, load] of Object.entries(packages)) {
    it(`documents every export of ${name}`, async () => {
      const mod = await load();
      const missing = Object.keys(mod).filter((k) => !new RegExp(`\\b${k}\\b`).test(api));
      expect(missing, `Undocumented exports in ${name} — add them to docs/API.md`).toEqual([]);
    });
  }
});
