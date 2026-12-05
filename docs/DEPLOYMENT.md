# SPIDR — Deployment

**No deployment of SPIDR has been performed.** Nothing in this document has been exercised against a live, publicly reachable instance — it documents the local Docker Compose setup (verified, see below) and a deployment path for later, consistent with `docs/architecture/02-system-architecture.md` §8 and decision B14 (hosting deferred, free tier only, owner's explicit approval for each step).

---

## 1. Local Docker Compose

`docker-compose.yml` defines four services:

| Service | What it does | Depends on |
|---|---|---|
| `mysql` | MySQL 8.4, named volume `mysql_data`, healthcheck pings it over TCP (`-h 127.0.0.1`, not `localhost` — see note below) | — |
| `migrate` | One-shot: builds the backend's `deps` image stage (full `node_modules`, incl. the `prisma` CLI, plus `prisma/migrations/`) and runs `prisma migrate deploy`, then exits | `mysql` healthy |
| `backend` | The production Express app (backend `Dockerfile`'s `production` stage: compiled `dist/`, prod-only `node_modules`, non-root user) | `mysql` healthy **and** `migrate` exited 0 |
| `frontend` | nginx serving the Vite production build, with gzip, long-lived caching on hashed assets, and an SPA fallback to `index.html` | `backend` healthy |

Run it:

```bash
cp .env.example .env
# edit .env -- at minimum set a real JWT_SECRET (32+ random characters)
docker compose up --build
```

**Verified** (2026-12-05, this machine): a clean build (`docker compose up --build` under an isolated project name, so as not to disturb the developer's own running `spidr-mysql-1` dev container) reached a fully working stack — `migrate` applied the one existing migration, `backend`'s `/health` endpoint returned `{"data":{"status":"ok"}}`, a real `POST /api/auth/register` → `POST /api/auth/login` round trip succeeded end-to-end (password hashed, JWT issued), the frontend served `200` on both `/` and an arbitrary client-side route (confirming the SPA fallback), and the built JS asset came back `Content-Encoding: gzip` with `Cache-Control: public, immutable` while `index.html` came back `Cache-Control: no-cache`.

**A real bug was found and fixed during this verification**: the original healthcheck (`mysqladmin ping -h localhost ...`) connects over the container's local Unix socket. MySQL's own entrypoint briefly runs a *temporary*, socket-only server (confirmed in its own startup log: `port: 0`) while it executes first-boot init scripts on a fresh volume. That temporary server answers the socket-based ping successfully, so Compose marked `mysql` "healthy" **before** the real server was listening on `3306` at all — and `migrate` started immediately on that premature "healthy" signal and failed with Prisma's `P1001: Can't reach database server`. The fix: `-h 127.0.0.1` instead of `-h localhost`, which forces the ping over TCP and so only succeeds once the real server is actually accepting network connections. This is a direct, concrete instance of the exact gotcha named in the roadmap's M11 "concepts to learn": `depends_on` plus a healthcheck is only as good as what the healthcheck actually tests.

### Environment variables

| Variable | Used by | Notes |
|---|---|---|
| `MYSQL_ROOT_PASSWORD` | `mysql` | Required, no default |
| `MYSQL_DATABASE` | `mysql` | Default dev schema name (`spidr_dev`) |
| `MYSQL_USER` / `MYSQL_PASSWORD` | `mysql`, `migrate`, `backend` | The app's own DB credentials, not root |
| `MYSQL_PORT` | `mysql` | Host-side port mapping only (container always listens on `3306` internally) |
| `JWT_SECRET` | `backend` | **Required**, 32+ characters (`backend/src/config/env.ts` fails fast otherwise). Compose defaults it to an empty string if unset, which the backend will then refuse to start on — this is deliberate fail-fast behavior, not a bug to work around. |
| `CLIENT_URL` | `backend` | Must match wherever the frontend is actually reachable from a browser — this is the CORS allow-origin. Defaults to `http://localhost:5173`. |
| `BACKEND_PORT` | host → `backend` | Host-side port mapping; defaults to `4000` |
| `VITE_API_URL` | `frontend` (build arg) | **Baked into the JS bundle at image build time**, not read at container start. Changing it requires `docker compose up --build`, a restart alone has no effect. Defaults to `http://localhost:4000/api`. |
| `FRONTEND_PORT` | host → `frontend` | Host-side port mapping; defaults to `5173` |

`backend/.env.example` and the root `.env.example` list every variable with a placeholder value; `.env` itself is never committed (`CLAUDE.md` §12).

### Migrations

- `migrate` always runs `prisma migrate deploy` — it only applies migrations already committed under `backend/prisma/migrations/`. It never generates a new migration and never runs `prisma db push`; an uncommitted schema change simply won't be there to apply, by design (this is the exact capability the original project never built — see `docs/ORIGINAL_SOURCE_AUDIT.md` §4 — "migrations run automatically on container start, unversioned" is explicitly rejected in `docs/architecture/02-system-architecture.md` §8).
- To add a new migration during development: run `npm run prisma:migrate:dev` from `backend/` against a running MySQL instance (e.g. the Compose `mysql` service on its mapped host port), commit the generated `backend/prisma/migrations/<timestamp>_<name>/` folder, then `docker compose up --build` picks it up on the next `migrate` run.

### Rollback notes

Two different things can need rolling back, and they need different procedures:

1. **A bad application deploy (image), schema unchanged.** `docker compose up --build backend frontend` after checking out the previous commit rebuilds and restarts just those two services against the same database — safe, because nothing about the schema changed.
2. **A bad migration.** `prisma migrate deploy` is forward-only; Prisma does not generate a "down" migration automatically. Rolling back a schema change means one of:
   - Writing and committing a new migration that reverses the change (the Prisma-recommended approach — a rollback is itself a forward migration), or
   - Restoring the `mysql_data` volume from a backup taken before the migration ran (point-in-time recovery; this repository has no automated backup step, since no deployment target has been chosen yet — any real deployment target must have one before it is trusted with real data).
   - There is currently no automated backup/restore tooling in this repository — it is explicitly deferred, consistent with no deployment having been performed yet. Set one up before deploying anywhere data matters.

---

## 2. Hosting (undecided — candidates only, not verified)

Per decision B14: hosting is deliberately undecided, free-tier only, and requires the owner's explicit approval before any step that creates an account, provisions a resource, or spends money. **Nothing below has been tried against SPIDR.** Free-tier terms for every platform named here change frequently; verify current limits on the provider's own pricing page before committing to one (checked 2026-12, see sources).

| Option | Shape | Caveat |
|---|---|---|
| **Render (web service) + TiDB Cloud (MySQL-compatible, free tier)** | Backend as a Render free web service; frontend as a Render static site; TiDB Cloud's free serverless tier as the MySQL-compatible database (no code changes needed — it speaks the MySQL wire protocol) | Render's free web service sleeps after 15 minutes of inactivity, so the first request after idling is slow (cold start) |
| **Railway** | The platform the original project's README claimed to use (unverified by this audit — see `docs/ORIGINAL_SOURCE_AUDIT.md` §1) | As of late 2026, Railway's $0 plan is limited (~$1/month of usage, services sleep when idle) rather than an unlimited permanent free tier; a new account's 30-day trial credit is separate and temporary |
| **Fly.io** | Free allowances for small VMs; would need a separate managed MySQL (Fly dropped its own free Postgres/MySQL offerings in prior years) | Needs its own MySQL-compatible target (e.g. PlanetScale or TiDB Cloud) alongside it |
| **Self-managed on a free-tier VM (e.g. a cloud provider's always-free compute tier)** | Full control: install Node.js, run `pm2` for the backend process, nginx as a reverse proxy and for the frontend's static files, MySQL on the same box or a managed free tier elsewhere | The most setup work, but the only option with no cold starts and no surprise plan changes |

Whichever is chosen, it must still satisfy this project's actual requirements before being treated as "deployed": correct environment variables (see the table above) set as the host's own secrets (never in a committed file), `prisma migrate deploy` run against the target database before the app starts serving traffic, a working `/health` endpoint the host's own uptime check points at, and a documented smoke test (register → login → create a workspace) run once against the live URL — none of which has happened yet.

Sources consulted for the table above: [Render — platforms with a real free tier for developers in 2026](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026), [Deploying a Node.js + MySQL app for free with Render and TiDB Cloud](https://dev.to/prince_urumbassey_6ff148/how-to-deploy-your-nodejs-mysql-app-for-free-using-render-and-tidb-cloud-4f9o), [Railway's official free plan docs](https://docs.railway.com/pricing/free-plan), [Railway free tier in 2026 — what you get and when it runs out](https://kuberns.com/blogs/railway-free-tier/).
