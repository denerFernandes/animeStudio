import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    // The slow 2.5D tests take up to ~40 s on a shared CI runner (about 3× a laptop).
    testTimeout: process.env.CI ? 120000 : 30000,
  },
});
