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

That's it — `npm run test:e2e` runs `playwright test`, which (per `frontend/playwright.config.ts`) automatically:

1. Starts the **backend** on port `4100` via `npm run start:e2e` (in `backend/`), which first runs `prisma migrate deploy` against `spidr_test` (the same `pretest:integration` step the integration suite uses), then starts the real Express app against it.
2. Starts the **frontend** on port `5180` via `vite --port 5180 --strictPort --bypass-lock`, pointed at the port-4100 backend via `VITE_API_URL`.
3. Runs `team-lifecycle.spec.ts` against `http://localhost:5180`.
4. Leaves both servers running afterward for fast re-runs (`reuseExistingServer` is only disabled in CI) — stop them yourself (e.g. close the terminal, or kill the `node`/`vite` processes) once you're done.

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
- **Backend fails to start / migration errors**: confirm the MySQL container is healthy and `backend/.env.test` is present and valid (never commit or edit this file carelessly — CLAUDE.md §12).
- **A selector can't find an element**: run `npx playwright test --headed` (or add `--debug`) from `frontend/` to watch it interactively; a failed run also writes a trace to `frontend/test-results/` — open it with `npx playwright show-trace <path-to-trace.zip>`.
