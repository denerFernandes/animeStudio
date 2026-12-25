import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    // For a test that hangs, not a slow one: the 2.5D tests build characters, seconds each, and take
    // over 30 s when the machine is busy or shared (CI).
    testTimeout: 120000,
  },
});
