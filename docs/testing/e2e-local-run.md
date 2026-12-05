# Running the Playwright E2E Suite Locally

The one E2E journey this project calls for (`docs/architecture/07-testing-strategy.md` §2 item 8): `frontend/e2e/team-lifecycle.spec.ts`. It runs against a **real backend, a real frontend, and the real `spidr_test` database** — the same database the integration suite uses, never `spidr_dev`.

## Prerequisites

- The MySQL container is up (`docker ps` should show `spidr-mysql-1` healthy — see `docker-compose.yml`).
- Playwright's Chromium browser is installed, scoped to `frontend/` (not globally, not at the repo root):
  ```
  cd frontend
  npm install
  npx playwright install chromium
  ```

## Run it

```
cd frontend
npm run test:e2e
```

That's it — `npm run test:e2e` automatically:

1. Runs its own `pretest:e2e` hook first (npm's standard convention: `pre<name>` always runs before `<name>`), which runs `prisma migrate deploy` against `spidr_test` in `backend/` (the same `pretest:integration` step the integration suite uses) — **before Playwright starts anything**, as its own, separate, short-lived step.
2. Then runs `playwright test`, which (per `frontend/playwright.config.ts`) starts the **backend** directly (`node node_modules/tsx/dist/cli.mjs src/server.ts`, cwd `backend/`) on port `4100`, and the **frontend** directly (`node node_modules/vite/bin/vite.js --port 5180 --strictPort --bypass-lock`) on port `5180`, pointed at the port-4100 backend via `VITE_API_URL`.
3. Runs `team-lifecycle.spec.ts` against `http://localhost:5180`.
4. Leaves both servers running afterward for fast re-runs (`reuseExistingServer` is only disabled in CI) — stop them yourself (e.g. close the terminal, or kill the `node` processes) once you're done.

**Why both servers are started with a direct `node <binary>` command, not `npm run <script>`:** an earlier version ran the backend via `npm run start:e2e`, which internally chained the migration and the server start through `dotenv run -f .env.test -- tsx src/server.ts`. That passed every local run but **hung the CI job forever** right after the test itself reported `1 passed` — the real `dotenv` package's own `run` subcommand spawns the command it wraps with `detached: true` whenever stdin isn't a TTY (true on every GitHub Actions runner, never true in a developer's own terminal, which is exactly why this never showed up locally). That gives the real server process its own, separate process group, outside the one Playwright tracks and tears down by killing a process group — so the server survived as an orphan, still holding the CI job's output pipes open. Invoking `tsx`'s and `vite`'s own binaries directly removes every layer (`npm`, `dotenv`) capable of detaching a child into its own group. The migration now runs as its own separate, short-lived step (`pretest:e2e`) specifically so nothing long-running is ever started through that chain.

Both ports (`4100`/`5180`) are dedicated to this suite and distinct from the normal dev ports (`4000`/`5173`), specifically so the suite never accidentally reuses — or is blocked by — a developer's own `npm run dev` session, and never runs against `spidr_dev` by mistake.

## Why two dedicated ports, and `--bypass-lock`

Vite 8 refuses to start a second dev server for the same project directory ("Found another Vite dev process for this project") even on a different port, as a safety feature for the common case of a stray dev server left running. Since the E2E frontend is a deliberately separate, differently-configured instance (different port, different backend), `--bypass-lock` is the documented escape hatch for exactly this case — it does not touch or stop whatever is already running on port `5173`.

## What the test actually proves

Two separate browser contexts (so each gets its own `localStorage`/session, matching two real distinct users):

- **User A** registers, creates a TEAM workspace, creates a domain, adds four services and three dependencies — reusing `05-graph-algorithm-spec.md`'s Example 2 (branching graph) so the impact-report assertions have an exact, already-worked-out expected answer, not an invented one.
- The graph renders all four services; generating an impact report for "Database" failing asserts the exact severity, metrics, affected-services-with-hop-depth, and dependency-path text from Example 2 — including that "Cache" (a sibling dependency, not a dependent) is correctly *absent*.
- **User B** registers and joins the same workspace as a DEVELOPER via the domain's invite code, confirms they have the same read access (graph, impact report), and then confirms they see **no** edit controls anywhere (Rename/Delete/Invite codes/Add dependency/per-domain and per-service action buttons) — the UI mirroring the backend's own authorization exactly.

## Troubleshooting

- **"Found another Vite dev process..."**: see above — this config already passes `--bypass-lock`; if you still see this, check `playwright.config.ts` wasn't edited to remove it.
- **Backend fails to start / migration errors**: confirm the MySQL container is healthy and `backend/.env.test` is present and valid (never commit or edit this file carelessly — CLAUDE.md §12). The migration itself now runs as a separate `pretest:e2e` step, so its error will surface before Playwright even starts, not buried in webServer startup logs.
- **The command seems to hang after the test reports `1 passed`**: this is the exact bug `docs/learning/12-devops-and-deployment.md` documents and fixes (a detached, orphaned server process outliving Playwright's own teardown). It should no longer happen — if it does, check that `playwright.config.ts`'s `webServer` commands still invoke `node node_modules/tsx/dist/cli.mjs ...` / `node node_modules/vite/bin/vite.js ...` directly, not through `npm run` or `dotenv run` again.
- **A selector can't find an element**: run `npx playwright test --headed` (or add `--debug`) from `frontend/` to watch it interactively; a failed run also writes a trace to `frontend/test-results/` — open it with `npx playwright show-trace <path-to-trace.zip>`.
