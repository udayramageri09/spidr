import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(here, "../backend");

// Dedicated ports, distinct from the normal dev ports (4000/5173) -- so this
// suite never accidentally reuses (or collides with) a developer's own
// running dev server, which would mean testing against (and mutating)
// spidr_dev instead of the throwaway spidr_test database.
const BACKEND_PORT = 4100;
const FRONTEND_PORT = 5180;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Two real servers, not mocks (07-testing-strategy.md §1's E2E row: "full
  // user journeys through a running frontend + backend + database"). The
  // backend's own start:e2e script runs `prisma migrate deploy` against
  // spidr_test first, then starts the real Express app against it -- the
  // same database the integration suite uses, never spidr_dev.
  webServer: [
    {
      command: "npm run start:e2e",
      cwd: backendDir,
      url: `http://localhost:${BACKEND_PORT}/health`,
      env: { PORT: String(BACKEND_PORT), CLIENT_URL: `http://localhost:${FRONTEND_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // --bypass-lock: Vite 8's single-dev-server-per-project lock is keyed
      // by project directory, not port -- it would otherwise refuse to start
      // this second, deliberately separate instance (different port, talking
      // to the e2e backend) just because a normal `npm run dev` happens to
      // already be running for day-to-day development.
      command: `npm run dev -- --port ${FRONTEND_PORT} --strictPort --bypass-lock`,
      cwd: here,
      url: `http://localhost:${FRONTEND_PORT}`,
      env: { VITE_API_URL: `http://localhost:${BACKEND_PORT}/api` },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
