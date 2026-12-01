---
name: devops-engineering
description: Docker, Docker Compose, GitHub Actions CI and deployment planning for SPIDR. Use when working on Dockerfiles, docker-compose.yml, .github/workflows, environment configuration, migrations in containers, health checks, or deployment/rollback documentation.
---

# DevOps Engineering — SPIDR

## When to invoke

- M0 (scaffold CI + Compose skeleton) and M11 (complete Compose, CI, deployment docs).
- Any change to `Dockerfile`s, `docker-compose.yml`, `.github/workflows/*.yml`, `.env.example`.
- Diagnosing a failing container or CI run.

## Source of truth

`docs/architecture/02-system-architecture.md` §8, `07-testing-strategy.md` §4 (CI gates), roadmap M0/M11, Audit §11 (original's good Dockerfiles; no CI, no Compose, no migrations).

## Standards

- **Compose**: `mysql`, `backend`, `frontend`. Backend waits on a MySQL **healthcheck** (`depends_on: condition: service_healthy`), not just container start. Named volume for MySQL data.
- **Migrations** run as an explicit, versioned step (`prisma migrate deploy`) — never `db push`, never implicit/unrecorded.
- **Images**: multi-stage; TypeScript build stage; production stage with `npm ci --omit=dev`; non-root user in backend; `VITE_API_URL` is a build-time arg (changing it means rebuilding).
- **CI** on push/PR: install → lint → typecheck → unit → migrate deploy on a MySQL service container → integration → build. CI validates; it does **not** deploy.
- Pin action versions (`actions/checkout@v4` or a SHA); minimal `permissions:` block; cache npm.
- Secrets only via GitHub Actions secrets / host env, configured by the owner. Never in YAML, Dockerfiles or Compose files committed to Git (Compose may reference `${VAR}` from an untracked `.env`).
- Health endpoint on the backend for container/host checks; deployment smoke test documented.

## Cost and approval rules

- **No paid cloud resources, billing changes, or account sign-ups.** Hosting is undecided (`02` §8) and must stay free-tier unless the owner explicitly decides otherwise.
- Production deployment, `docker push`, PaaS CLIs (`railway`, `vercel`, `fly`, etc.) and cloud CLIs require explicit owner approval each time; cloud CLIs (`aws`, `az`, `gcloud`) are denied in project settings.
- Claude proposes CI/workflow changes; the owner pushes them. Claude never triggers workflows via `gh`.
- Don't claim a deployment succeeded without verifying the live app's health endpoint and a smoke test (CLAUDE.md §13).

## Workflow

1. Explain what the file does, line by line, before writing it (Compose/CI are hands-on learning items per CLAUDE.md §16).
2. Owner writes or adapts the file; Claude reviews.
3. Validate locally: `docker compose config`, `docker compose up`, `docker logs <svc>`; for CI, use `act` only if already installed (installing it needs approval), otherwise push via the owner.
4. Break something deliberately (wrong env var name, missing healthcheck) and diagnose from logs.
5. Document setup and rollback in `docs/DEPLOYMENT.md` at M11.

## Anti-patterns

- `depends_on` without a healthcheck and assuming MySQL is ready.
- Running as root in the production image.
- Dev dependencies in the runtime image.
- `latest` tags for base images in production.
- Secrets baked into images via `ARG`/`ENV`.
- Auto-deploy to a paid target from CI.

## Verification checklist

- [ ] `docker compose up` from a clean clone reaches a working app (M11 acceptance).
- [ ] CI gates match `07` §4 and fail on a deliberately broken commit.
- [ ] No secret literal anywhere in tracked config.
- [ ] Rollback procedure documented.

## Interview questions

- "CI vs CD — why does SPIDR have one without the other?"
- "Why doesn't `depends_on` alone solve database readiness?"
- "How does a multi-stage build reduce image size and attack surface?"
- "Your CI run fails at the migrate step but passes locally — how do you debug it?"
