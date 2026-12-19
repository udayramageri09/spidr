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

// Loads backend/.env.test (DATABASE_URL, JWT_SECRET) into *this* process so
// the backend webServer below inherits them -- replacing a `dotenv run --`
// wrapper around the actual server process (see the webServer comment for
// why that wrapper was the thing hanging CI). `pretest:e2e` (frontend's
// package.json) already wrote/used this same file to run migrations before
// Playwright even starts; harmless if it's missing, since CI sets these as
// job-level env instead for other steps and will have written the file too.
try {
  process.loadEnvFile(path.join(backendDir, ".env.test"));
} catch {
  // Missing file is fine -- falls back to whatever's already in process.env.
}

export default defineConfig({
  testDir: "./e2e",
  // team-lifecycle.spec.ts (two real browser contexts, two registrations, a
  // domain, four services, three dependencies, two impact reports) passes
  // reliably alone (consistently 25-37s) but intermittently exceeded 60s
  // specifically when run last in the full sequential suite on this
  // machine -- the same class of issue as the Vitest jsdom-contention
  // flakiness fixed via testTimeout in vite.config.ts, not a logic bug.
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // Explicit array, not the bare "list" default, specifically so CI never
  // silently picks up a reporter that starts its own server (e.g. "html"
  // without open:'never') -- that's one of several processes a CI job can
  // hang waiting to close after the actual test run is done.
  reporter: process.env.CI ? [["list"]] : "list",
  use: {
    baseURL: `http://localhost:${FRONTEND_PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Two real servers, not mocks (07-testing-strategy.md §1's E2E row: "full
  // user journeys through a running frontend + backend + database").
  //
  // Both commands invoke their tool's own binary directly with `node` --
  // never through `npm run <script>` or the `dotenv` CLI's own `run`
  // subcommand -- and both set `gracefulShutdown` below. This replaces an
  // earlier version that ran the backend via `npm run start:e2e` (itself
  // `npm run pretest:integration && dotenv run -f .env.test -- tsx
  // src/server.ts`), which passed every CI run's test but then hung forever
  // on the very next step: Playwright tears a webServer down by sending a
  // signal to the *process group* it originally launched
  // (`process.kill(-pid, signal)`). The real `dotenv` package's own `run`
  // command (not just `dotenv-cli`'s, but the one this repo's node_modules
  // actually resolves `dotenv` to) spawns the command it wraps with
  // `detached: true` whenever stdin isn't a TTY -- true on every GitHub
  // Actions runner, never true on a developer's own terminal, which is
  // exactly why this was invisible in every local run. A detached child
  // becomes the leader of a brand-new process group, outside the one
  // Playwright is tracking, so killing the original group left the real
  // `tsx`/Express process (several layers deep: npm -> sh -> dotenv -> tsx)
  // running as an orphan, still holding the CI job's stdout/stderr pipes
  // open -- which is what actually kept the step from ever finishing, long
  // after the test itself had already reported `1 passed`. Invoking the
  // real binary directly removes every layer capable of detaching a child
  // into its own group in the first place.
  webServer: [
    {
      command: "node node_modules/tsx/dist/cli.mjs src/server.ts",
      cwd: backendDir,
      url: `http://localhost:${BACKEND_PORT}/health`,
      env: { PORT: String(BACKEND_PORT), CLIENT_URL: `http://localhost:${FRONTEND_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
    {
      // --bypass-lock: Vite 8's single-dev-server-per-project lock is keyed
      // by project directory, not port -- it would otherwise refuse to start
      // this second, deliberately separate instance (different port, talking
      // to the e2e backend) just because a normal `npm run dev` happens to
      // already be running for day-to-day development.
      command: `node node_modules/vite/bin/vite.js --port ${FRONTEND_PORT} --strictPort --bypass-lock`,
      cwd: here,
      url: `http://localhost:${FRONTEND_PORT}`,
      env: { VITE_API_URL: `http://localhost:${BACKEND_PORT}/api` },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
  ],
});
