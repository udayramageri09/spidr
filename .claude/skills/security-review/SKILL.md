---
name: security-review
description: Security design and review for SPIDR, centred on workspace-scoped authorization, JWT handling, input validation, secrets management and the original-source audit findings. Use for any change touching auth, authz, routes, validators, env/config, logging, invites, CORS/headers, rate limiting, or before completing any milestone.
---

# Security Review — SPIDR

## When to invoke

- Any new or changed route, middleware, validator, auth flow, invite flow, env variable or logging statement.
- Before marking a milestone complete (CLAUDE.md §11: "no known critical security issue remains unresolved").
- When reviewing a diff with `code-review`.

## Sources

`docs/architecture/06-security-architecture.md` (controls + threat table) and `docs/ORIGINAL_SOURCE_AUDIT.md` §6, §9, §13 (the confirmed findings these controls exist to prevent).

## Priority 1 — Workspace-scoped authorization

- Every route touching workspace data uses `requireWorkspaceRole(allowedRoles, resolveWorkspaceId)`. No exceptions, including reads and list endpoints.
- Roles are always derived from the database for the **specific** workspace (and domain where relevant) — never from the JWT, request body, or frontend.
- Domain-scoped actions check the caller leads **that** domain, not "a" domain.
- Fail closed: unknown role, missing resolver result, or lookup error → deny.
- Existence hiding: follow the 404-vs-403 rule the owner confirms (see `api-design` — currently an open decision between `04` and `06`).

Regression tests that must exist and stay green (Audit §9 items 1, 2, 5):
- Non-member `POST /workspaces/:id/clone` → rejected and **no clone created**.
- Non-member list domains/services/dependencies → rejected.
- LEAD of workspace X cannot list/remove members or read invite codes in workspace Y.
- LEAD of domain A cannot mutate a service in domain B of the same workspace.

## Priority 2 — JWT handling

- Payload `{ userId }` plus `tokenVersion` if that decision is approved (`06` §2). No roles, emails or permissions in the token.
- Verify signature **and** algorithm explicitly (pin `HS256` or the chosen alg; reject `none`), check expiry; 401 on any failure with a generic message.
- `JWT_SECRET` comes only from validated env; long and random; never logged, never defaulted to a literal.
- If `tokenVersion` is adopted: compare on every request; bump on password change / logout-everywhere; test that an old token is rejected after a bump.

## Priority 3 — Input validation

- Validate every body, param and query in `validators.ts` before any DB call: types, required fields, length caps matching `@db.VarChar(n)`, enums, integer ids.
- Coerce/validate numeric ids; reject `NaN`, negatives, non-integers.
- Password policy per `06` §2 (min 10, upper, lower, digit; sane max ~128).
- No `dangerouslySetInnerHTML`; no raw SQL string building.

## Priority 4 — Secrets management

- Secrets only in env; `.env` git-ignored; `.env.example` holds placeholders only and lists every variable `config/env.ts` checks.
- Claude does not read, print or overwrite `.env` (deny rules in `.claude/settings.json` back this up, but the rule applies regardless of tool).
- No secrets in code, tests, fixtures, docs, CI YAML, Dockerfiles, commit messages, or logs. CI secrets go in GitHub Actions secrets by the owner.
- If a secret is ever found in the working tree or history: stop, tell the owner, recommend rotation. Do not attempt history rewriting.

## Also in scope (`06` §3, §5–§7)

High-entropy, expiring, revocable invite codes (`crypto.randomBytes`), uniform "invalid code" message · rate limiting on login, register, join · central error handler with no stack traces · `helmet` headers · explicit single-origin CORS from `CLIENT_URL` · generic login failure message · dependency CVE check once `package.json` exists (`npm audit` — unverified so far, Audit §9).

## Review workflow

1. List every entry point the change adds or alters.
2. For each: who can call it, how the workspace is resolved, what roles are allowed, what input is accepted, what is returned, what is logged.
3. Map against the threat table in `06` §9; note any new threat.
4. Check tests exist for the denial paths, not just the happy path.
5. Report findings with severity (Critical / High / Medium / Low), evidence (file:line), and a fix — then let the owner implement significant fixes.

## Anti-patterns (all confirmed in the original)

`authenticate`-only workspace routes · unscoped role checks · `console.log(process.env.JWT_SECRET)` · `error.stack` in responses · 6-digit non-expiring invite codes · exposing `ownerId` in search · trusting frontend role checks.

## Checklist

- [ ] Every workspace-scoped route has `requireWorkspaceRole` with the documented resolver.
- [ ] Denial-path tests exist and pass.
- [ ] No secret, token or password in code, logs, responses, or fixtures.
- [ ] Validation precedes DB access with length caps.
- [ ] Errors leak no internals.

## Interview questions

- "How could a stolen workspace id alone exfiltrate data from the original, and what single structural change closes it?"
- "Why not put roles in the JWT?"
- "JWTs are stateless — how do you revoke one?"
- "What does `helmet` actually set, and which header matters most for SPIDR?"
