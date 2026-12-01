---
name: backend-engineering
description: Express + TypeScript + Prisma backend work for SPIDR. Use when designing or reviewing routes, controllers, services, middleware, validators, error handling, env config or transactions in backend/, or when debugging a failing API request.
---

# Backend Engineering — SPIDR

## When to invoke

- Any change under `backend/src/` other than the pure `graph/` module (use `graph-algorithms` for that).
- Debugging a 4xx/5xx response, a Prisma error, or a request that behaves differently than its contract says.
- Pair with `api-design` for contract questions, `database-engineering` for schema/queries, and `security-review` for anything touching auth, authorization or input.

## Layering (from `docs/architecture/02-system-architecture.md` §2–§3)

| Layer | Owns | Must not |
|---|---|---|
| `modules/<x>/routes.ts` | Path + middleware chain | Contain logic |
| `middleware/authenticate.ts` | JWT verification → `req.auth.userId` | Check workspace roles |
| `authz/requireRole.ts` | `requireWorkspaceRole(roles, resolveWorkspaceId)` | Be bypassed or duplicated per module |
| `modules/<x>/validators.ts` | Shape, types, length caps matching `@db.VarChar(n)` | Touch the database |
| `modules/<x>/controller.ts` | Extract params/body, call service, map to `{ data }` | Hold business rules or import Prisma |
| `modules/<x>/service.ts` | Business rules, Prisma calls, `$transaction` | Know about `req`/`res` |
| `middleware/errorHandler.ts` | Map typed errors → status + `{ error: { code, message } }` | Return stack traces |
| `config/env.ts` | Validate env at boot, fail fast | Log secret values |

`server.ts` calls `listen()`; `app.ts` only wires — so Supertest can import `app` without binding a port.

## Standards

- **Every workspace-scoped route goes through `requireWorkspaceRole`.** Nested resources resolve their workspace with the three resolver helpers in `04-api-contracts.md` §8 — never ad hoc.
- Services throw typed errors (`NotFoundError`, `ForbiddenError`, `ValidationError`, `ConflictError`); they never call `res.status()`.
- Any operation with more than one write uses `prisma.$transaction`. A single-row update does not need one.
- Rely on DB constraints for uniqueness (`03-database-design.md` §5) and translate Prisma's unique-violation into `ConflictError` — don't add a racy pre-check unless the doc says so (TEAM workspace names).
- Response envelope is always `{ data }` or `{ error: { code, message } }`. camelCase in JSON.
- No `console.log` in committed code paths; use the request logger / structured error logger. Never log env values, tokens, password hashes or request bodies containing passwords.
- Strict TypeScript. No `any` in exported signatures without a written reason.

## Workflow

1. Read the endpoint's row in `04-api-contracts.md` (auth rule, resolver, request, response, error codes).
2. Write or update the integration test first for authorization-sensitive behaviour (non-member, wrong role, wrong domain).
3. Teach-first per `learning-mentor`: the owner writes the service logic and validator for significant features; Claude reviews.
4. Wire route → middleware chain → controller → service.
5. Run lint, typecheck, unit and integration tests; report actual output.
6. Inspect the diff with `code-review`.

## Debugging an API failure

1. Reproduce with an exact request (method, path, headers, body) — curl/Thunder Client/DevTools Network.
2. Read the status code as a layer hint: 401 → `authenticate`; 404/403 → `authz` or resolver; 400 → validator; 409 → constraint/business rule; 500 → unhandled error, check server log.
3. Set a VS Code breakpoint at the suspected layer; step through. Explain the root cause before proposing a fix.
4. Add a regression test that fails before the fix.

## Anti-patterns (several are confirmed bugs in the original — Audit §3/§6/§9)

- Route with `authenticate` only on workspace data (original's clone + three list endpoints).
- Middleware that checks a role without scoping it to the workspace/domain in question (original `canInviteDevelopers`).
- Two handlers disagreeing on what a shared `:id` means (original `removeDeveloper`).
- `res.status(500).json({ message: error.stack })`.
- Per-controller try/catch duplication instead of the central handler.
- `Number(...)` / BigInt coercion scattered across services.

## Verification checklist

- [ ] Route uses `requireWorkspaceRole` with the roles and resolver from the contract.
- [ ] Validator enforces types and length caps before any DB call.
- [ ] Multi-write paths are transactional; failure leaves no partial state.
- [ ] Errors go through the central handler; no stack/internal detail leaves the server.
- [ ] Integration tests cover allowed role, disallowed role, non-member, nonexistent id.
- [ ] Lint, typecheck, tests, build actually run and results reported verbatim.

## Interview questions

- "Walk me through what happens, layer by layer, when `PATCH /api/workspaces/:id` is called by a DEVELOPER."
- "Why separate `app.ts` from `server.ts`?"
- "When do you need a transaction, and what isolation problems remain even with one?"
- "Why throw typed errors from services instead of returning HTTP responses there?"
