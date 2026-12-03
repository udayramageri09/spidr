import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["tests/setup/integrationEnv.ts"],
    fileParallelism: false, // integration tests share one database; avoid cross-file races on resetDb
  },
});
