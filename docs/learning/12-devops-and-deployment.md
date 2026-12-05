# DevOps: Docker Compose, CI, and Deployment Documentation

Status: implemented and verified
Milestone: M11 · Key files: `backend/Dockerfile`, `backend/.dockerignore`, `frontend/Dockerfile`, `frontend/nginx.conf`, `frontend/.dockerignore`, `docker-compose.yml`, `.env.example`, `.github/workflows/ci.yml`, `README.md`, `docs/DEPLOYMENT.md`

## Problem it solves

Every prior milestone produced code that ran on one machine, started by hand, against a database one person's `npm run dev` happened to be pointed at. That doesn't scale to "anyone, anywhere, one command" — a new contributor, a CI runner, and eventually a real host all need to be able to build and run the *exact* thing that was tested, without first reading nine setup steps correctly. M11 closes that gap for three audiences at once: a developer running `docker compose up --build` on a clean clone, GitHub Actions running the full gate list on every push, and a future deployment target that doesn't exist yet but needs documentation ready for when it does.

Without this milestone: the project has application code that works, but no reproducible way to package or run it as a whole, no automated end-to-end verification in CI, and no answer to "how would you actually put this in front of a user" beyond "it's deferred."

## How it works (request / data / control flow)

**Local Compose, bottom to top:**

```
docker compose up --build
        │
        ▼
mysql (healthcheck: mysqladmin ping -h 127.0.0.1, every 5s, 10 retries)
        │  service_healthy
        ▼
migrate (builds backend's `deps` image stage → runs `prisma migrate deploy` → exits 0)
        │  service_completed_successfully
        ▼
backend (builds backend's `production` image stage → node dist/server.js)
        │  service_healthy (wget http://localhost:4000/health)
        ▼
frontend (builds frontend's nginx image, VITE_API_URL baked in at build time)
```

Each arrow is an actual Compose `depends_on: condition:` gate, not just a start-order hint — `backend` genuinely cannot start until `migrate` has *exited successfully*, not merely started.

**The backend image has three stages**, because a single image can't be both "has everything needed to build" and "has nothing not needed to run":
1. `deps` — full `npm ci` (includes `prisma`, the CLI, as a devDependency) against `package.json` + `prisma/` copied first, so the `postinstall` hook's `prisma generate` has a schema to read.
2. `build` — adds `src/`, runs `tsc` to produce `dist/`.
3. `production` — starts over from a clean `node:24-alpine`, installs **only** production dependencies (`npm ci --omit=dev --ignore-scripts`), then copies in the two things that step alone can't produce: the generated Prisma client (`node_modules/.prisma` + `node_modules/@prisma/client`, copied from `deps`) and the compiled `dist/` (copied from `build`). Runs as a non-root user.

The `migrate` Compose service deliberately targets the `deps` stage, not `production` — `production` was built specifically to *not* have the `prisma` CLI or dev tooling, but `migrate` needs exactly that.

**The frontend image** builds the Vite production bundle with `VITE_API_URL` as a build **arg** (not a runtime env var), because Vite inlines `import.meta.env.VITE_API_URL` into the JS at compile time — there is no server-side process reading that variable later, so changing it genuinely requires rebuilding the image, which `frontend/Dockerfile`'s comment says explicitly. The built `dist/` is served by nginx (`frontend/nginx.conf`): hashed assets under `/assets/` get `Cache-Control: public, immutable` for a year, `index.html` gets `Cache-Control: no-cache` so a new deploy is never masked by a stale cached copy, and `location / { try_files $uri $uri/ /index.html; }` is the SPA fallback — any path that isn't a real file (e.g. a React Router route like `/workspace/42`) falls through to `index.html` so the client-side router can take over instead of nginx returning its own 404.

**CI** (`.github/workflows/ci.yml`) now has three jobs: `backend` and `frontend` (unchanged from M0, install→lint→typecheck→unit→migrate→integration→build), and a new `e2e` job that `needs: [backend, frontend]` — it only runs after both cheaper jobs pass, per the testing strategy's "fail fast on the cheapest checks first." It spins up its own MySQL service container (same pattern as the `backend` job), installs both packages' dependencies, installs Playwright's Chromium browser with its OS-level dependencies (`--with-deps`), writes a throwaway `backend/.env.test` from CI-only dummy values (because `playwright.config.ts`'s backend `webServer` command, `npm run start:e2e`, hard-codes loading that file via `dotenv-cli`, and the real file is gitignored and never committed), then runs `npm run test:e2e`.

## Key code walkthrough

- **`backend/Dockerfile`** — the three-stage split above. The comment above the `production` stage's `npm ci --omit=dev --ignore-scripts` line exists because this is the one genuinely non-obvious step: *why* `--ignore-scripts` is needed (the `prisma generate` postinstall hook would otherwise fail, since the `prisma` CLI package isn't installed in a `--omit=dev` install) and *why* that's safe (the already-generated client is copied in from `deps` right after).
- **`docker-compose.yml`'s `mysql.healthcheck`** — `-h 127.0.0.1`, not `-h localhost`. This is the one real bug this milestone found and fixed (see Decisions below); the inline comment explains the mechanism, not just the fix.
- **`docker-compose.yml`'s `migrate` service** — `build.target: deps`, `command: ["npx", "prisma", "migrate", "deploy"]`, `depends_on.mysql.condition: service_healthy`, `restart: "no"`. The `backend` service's own `depends_on.migrate.condition: service_completed_successfully` is the half of this that actually enforces ordering.
- **`frontend/nginx.conf`** — three `location` blocks, each commented with *why* its cache policy differs from the others, not just what it does.
- **`.github/workflows/ci.yml`'s `e2e` job** — the comment above the `.env.test`-writing step explains *why* that step exists (the script it's working around hard-codes a file path that doesn't exist in CI) rather than leaving a future reader to wonder why a "secret" is being written in plain text (it isn't a secret — it's the same dummy constant the `backend` job already uses directly as job-level env).

## Decisions and trade-offs

- **`migrate` as a separate one-shot Compose service, not a `command:` override on `backend`, and not an entrypoint script inside the backend image.** A separate service makes the dependency explicit and queryable (`docker compose ps` shows it exited 0, not folded into the backend container's own startup logs), and keeps the backend's production image free of the `prisma` CLI it doesn't need at runtime. The alternative — the backend image running `prisma migrate deploy` itself on container start — was explicitly rejected by `02-system-architecture.md` §8 for being less visible/auditable, not because it couldn't work.
- **The healthcheck fix (`-h 127.0.0.1` instead of `-h localhost`) was found by actually running the stack, not by code review.** The original healthcheck (inherited from M0) looked completely reasonable — `mysqladmin ping` is the standard MySQL healthcheck command, and it's what most Compose tutorials show. The bug only exists on a *fresh* volume, because MySQL's own entrypoint script runs a temporary, socket-only server for its first-boot initialization scripts, and a socket-based ping happily answers that temporary server. This is exactly why the verification checklist in `docs/DEPLOYMENT.md` insists on a real `docker compose up --build` run with a fresh volume, not just `docker compose config` syntax validation — the bug is invisible to anything that doesn't actually exercise the first-boot path.
- **CI's E2E job writes a throwaway `.env.test` rather than editing `playwright.config.ts` or `start:e2e` to take env vars directly.** Changing the script to not depend on a `.env.test` file would touch the M10 E2E suite's own tested configuration for a CI-only concern; writing the file is a smaller, CI-only change that leaves the already-verified local workflow (`docs/testing/e2e-local-run.md`) completely untouched.
- **Hosting is still deliberately undecided** (decision B14). `docs/DEPLOYMENT.md` lists candidates with sources and explicit caveats that none of them has been tried, rather than picking one — free-tier terms across every platform surveyed (Render, Railway, Fly.io) are described by their own current (checked 2026-12) documentation as limited, time-boxed, or subject to change, so recommending one without the owner's own current-pricing check would be presenting a guess as a decision.

## How it is tested

No new automated test suite was added — M11 is infrastructure, not application logic, and its own "test" is that the infrastructure actually does what it claims:

- **`docker compose config --quiet`** — confirms the Compose file parses and all `${VAR}` interpolations resolve (with an expected warning for the unset `JWT_SECRET` in the owner's real `.env`, which only has the MySQL-only variables from before this milestone).
- **A full `docker compose up --build` run**, under an isolated project name (`-p spidr-m11-verify`) and a scratch, dummy-valued env file, specifically so it never touched the owner's actual, already-running `spidr-mysql-1` dev container or its `spidr_mysql_data` volume. This is what caught the healthcheck bug, and after the fix, confirmed: `migrate` applied the one existing migration and exited 0; `backend` reported healthy and a real `register` → `login` round trip worked end-to-end (bcrypt hash written, JWT issued and verified); `frontend` served `200` on `/` and on an arbitrary unknown path (proving the SPA fallback actually works, not just that nginx started); the built JS asset came back gzip-encoded with `Cache-Control: public, immutable`, and `index.html` came back `Cache-Control: no-cache`. The entire test stack (containers, images, volume, network) was torn down afterward; the owner's real dev container was confirmed still running, untouched.
- **Every existing quality gate was re-run after the Dockerfiles/Compose/CI changes**, to confirm M11 broke nothing: backend lint/typecheck clean, 28/28 unit, 131/131 integration (against the real dev database), build clean; frontend lint/typecheck clean, 27/27 component tests, build clean, and the Playwright E2E suite (1/1) re-run locally to confirm the exact command the new CI `e2e` job runs still passes.
- **The CI `e2e` job itself was not run inside GitHub Actions** — Claude does not trigger workflows (CLAUDE.md §3/§16), so this depends on the owner pushing and watching the Actions run. The reasoning for why it should work (same MySQL-service-container pattern already proven by the `backend` job, same `npm run test:e2e` command just proven to pass locally, Playwright's own `--with-deps` install step for the one missing piece — OS-level browser dependencies) is documented, but "implemented but unverified on GitHub Actions specifically" is the honest status for that one piece until the owner confirms a green run.

## How to debug it

- **A container won't become healthy**: `docker compose ps` shows the status; `docker compose logs <service>` shows why. This milestone's own worked example — `migrate` failing with `P1001: Can't reach database server` despite `mysql` showing "healthy" — is a real, reproduced instance of exactly the "deliberately broken Compose file" practical exercise the roadmap calls for; re-read `docs/DEPLOYMENT.md` §1's note on it for the full diagnosis.
- **A CI job fails at a step the local run doesn't hit** (e.g. the `e2e` job's `.env.test`-writing step): check whether the failure is CI-environment-specific (missing OS library for Chromium → check the `--with-deps` step's own output; a different MySQL port already in use on the runner → shouldn't happen, each job gets a fresh runner) before assuming the test itself is flaky.
- **`docker inspect <container>`** shows a service's exact healthcheck configuration and recent healthcheck log (`.State.Health.Log`) — useful for confirming *when* a container actually passed its healthcheck versus when Compose's own `Starting`/`Healthy` log lines printed, which is how the socket-vs-TCP timing gap in this milestone's bug was actually diagnosed (comparing the mysql container's own startup log timestamps against `migrate`'s failure).

## Interview questions with model answers

1. **"`depends_on` plus a healthcheck — why isn't that always enough?"**
   Because the healthcheck itself has to actually test the thing you depend on being true. This project hit a real example: the MySQL healthcheck pinged over the local Unix socket, which comes up during a *temporary*, socket-only server MySQL runs internally during first-boot initialization — before the real server is listening on the network port at all. Compose faithfully reported "healthy" the moment that temporary server answered, which was true but not useful; the thing the `migrate` container actually needed (a server reachable over TCP from another container) wasn't true yet.

2. **"Why does the backend Dockerfile have three stages instead of one?"**
   Because "what you need to build" and "what you need to run" are different, sometimes-conflicting sets of things. Building needs the TypeScript compiler and the Prisma CLI (both devDependencies); running needs neither, plus running them in the final image would mean shipping unnecessary attack surface and bloat into production. Three stages let each stage have exactly what it needs and nothing else — `deps` builds the Prisma client, `build` compiles, and `production` starts from a clean base and copies in only the two artifacts (the generated client, the compiled `dist/`) that the earlier stages produced.

3. **"Why is `VITE_API_URL` a Docker build arg instead of a runtime environment variable?"**
   Because of *when* each one gets read. A runtime env var is read by a running process at the moment it needs the value — fine for a Node.js backend reading `process.env.JWT_SECRET` when a request comes in. A Vite frontend has no server-side process after the build; `import.meta.env.VITE_API_URL` gets replaced with a literal string inside the bundled JavaScript at build time, and that's the only time it can be set. A build arg is Docker's mechanism for passing a value into the image build step itself, which is exactly when Vite needs it.

4. **"Why does the E2E job depend on the backend and frontend jobs instead of running in parallel with them?"**
   Cost and signal quality, not correctness — the E2E suite would still "work" running in parallel. But it's the slowest, most expensive job (installing a real browser, starting two real servers, running real HTTP traffic against a real database), and if the backend has a lint error or a broken unit test, that's already a definite failure; there's no reason to also wait for and pay for a full browser-based run to find out something cheaper checks already caught. "Fail fast on the cheapest checks first" is explicit in `07-testing-strategy.md` §4, and `needs: [backend, frontend]` is that principle applied to job ordering, not just step ordering within one job.

5. **"What's the actual difference between CI and CD, and why does this project have only the first?"**
   CI (continuous integration) validates every change automatically — lint, typecheck, tests, build — and reports pass/fail; it never touches a live system. CD (continuous deployment) takes a change that passed CI and automatically pushes it somewhere real. This project has a complete CI pipeline (now including the E2E suite) but zero CD, because no hosting target has been chosen yet (decision B14) and "keep costs at zero wherever possible" means not auto-deploying to a paid target speculatively. Building CD now would mean automating a deploy to nowhere in particular, which isn't a real capability — it would just be unexercised code.

6. **"Why copy `node_modules/.prisma` and `node_modules/@prisma/client` from an earlier stage instead of just running `prisma generate` again in the production stage?"**
   Because `prisma generate` is run by the `prisma` CLI, which is a devDependency not installed in the production stage's `--omit=dev` install — running it there isn't an option without installing dev tooling into the image you specifically built to not have it. The generated client code itself has no environment-specific content (it's generated from `schema.prisma`, not from `DATABASE_URL`), so copying the already-generated files from the stage that did have the CLI is both correct and avoids that trade-off entirely.
