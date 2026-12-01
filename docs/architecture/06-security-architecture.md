# SPIDR — Security Architecture and Threat Scenarios (Phase 2.G)

This document specifies security controls and decisions. Nothing here is implemented. It is organized around the concrete, verified findings in `docs/ORIGINAL_SOURCE_AUDIT.md` §9, rather than a generic security checklist — every control below either closes a specific finding or makes an explicit, flagged decision the original project never had to make (because the corresponding feature didn't exist).

---

## 1. Authorization: Workspace Isolation (the core control)

Everything in this section is the single `authz/requireWorkspaceRole` system from `02-system-architecture.md` §4 / `04-api-contracts.md` — restated here from a security lens because it is the control that closes the audit's three most serious findings at once (cross-workspace clone, unguarded list endpoints, globally-scoped `canInviteDevelopers`, Audit §6/§9).

**Refined rule for existence vs. access (new decision, not previously stated):** `requireWorkspaceRole` returns **`404 NOT_FOUND`** both when the workspace genuinely doesn't exist **and** when the caller is not a member of it at all — these two cases are deliberately indistinguishable to the caller. It returns **`403 FORBIDDEN`** only when the caller **is** a confirmed member but lacks the specific role the action requires (e.g. a `DEVELOPER` attempting to delete a workspace, which requires `OWNER`). This closes the residual information-leak the audit flagged indirectly: the original's `GET /api/workspaces/search` let any authenticated user enumerate `TEAM` workspace ids by name (Audit §9), and if every protected endpoint then cleanly distinguished "403, this exists but isn't yours" from "404, no such workspace," an attacker could still confirm which guessed/enumerated ids are real even without ever gaining data access. Conflating the two removes that oracle. (`04-api-contracts.md`'s `GET /api/workspaces/search` response is already narrowed to `{id, name, type}` with no `ownerId` — this rule is the complementary fix on the "is this id real" side.)

---

## 2. Authentication

- **Password policy** (replacing the original's weak 6-character + 1-special-character rule, Audit §6): minimum 10 characters, at least one uppercase letter, one lowercase letter, and one digit. No maximum beyond a sane upper bound (e.g. 128 characters) to prevent pathological bcrypt input costs. This is stricter than the original but still simple to state and implement — not a full passphrase-strength estimator (e.g. zxcvbn), which would be disproportionate complexity for this project's scale (CLAUDE.md §4).
- **Token lifecycle — new decision, flagged explicitly:** the original issues a 1-day JWT with no revocation mechanism at all (Audit §9) — a stolen token stays valid for up to 24 hours no matter what the server does. **Recommendation: add a `tokenVersion` field to `User`** (`Int @default(0)`), include it in the JWT payload alongside `userId` (`{ userId, tokenVersion }` — still a minimal payload, consistent with decision #6; `tokenVersion` is a revocation nonce, not a permission, so "permissions derived from the database" still holds), and increment it on password change or explicit "log out everywhere." `middleware/authenticate.ts` compares the token's `tokenVersion` against the current DB value on every request and rejects (401) a mismatch. This is a small, standard mechanism that gives SPIDR something the original never had — the ability to invalidate stolen/leaked tokens before natural expiry — and is a worthwhile, concrete teaching example of a common real-world JWT limitation and its fix. **This requires one additional field in `03-database-design.md`'s `User` model; added there as part of this decision, not left inconsistent between documents.**
- **No `console.log` of any secret, ever** — a direct, explicit rule in response to the confirmed `console.log(process.env.JWT_SECRET)` finding (Audit §3/§9 item 3). `config/env.ts` (`02-system-architecture.md` §2) validates required environment variables exist at boot and never logs their values, including in validation-failure messages.

---

## 3. Invite Codes (hardened, new fields already added in `03-database-design.md`)

The original's invite codes are 6 random digits (`Math.floor(100000 + Math.random()*900000)`), ~900,000 possible values, never expire, and are never revoked or rotated (Audit §9 item 6). For SPIDR:

- **Higher entropy**: codes are generated as a cryptographically random, URL-safe alphanumeric string (e.g. via Node's `crypto.randomBytes`, base32- or base62-encoded, ~8 characters from a large alphabet) — large enough that online guessing is infeasible even without rate limiting, though rate limiting (§5) is applied regardless as defense in depth.
- **Expiry**: `WorkspaceInvite.expiresAt` (added in `03-database-design.md` §7) is set on creation — recommended default **7 days**, reviewable later; an expired code is rejected with the same generic "invalid code" message a wrong code gets (no distinction, to avoid confirming a code once existed).
- **Revocation**: `WorkspaceInvite.revokedAt` lets a lead/owner invalidate a code on demand (e.g. "regenerate my developer invite code" explicitly revokes the old one rather than leaving both valid, which is what the original implicitly allowed since it never rotated codes).
- **No change to the join flow's authorization model**: possessing a valid, unexpired, unrevoked code remains the credential for joining (matching the original's intent), but now with a bounded lifetime and an explicit revocation path, neither of which existed before.

---

## 4. Input Validation and Injection Prevention

- Prisma's query builder parameterizes all values by construction — the original never used raw SQL (confirmed by reading every service file during the audit) and SPIDR doesn't either, so SQL injection is not a realistic risk in either version. This is stated plainly rather than claimed as a SPIDR-specific improvement, since it was already true.
- **What the original lacked and SPIDR adds**: explicit request-body validation *before* reaching Prisma, including length caps matching each column's `@db.VarChar(n)` (Audit §3 noted the original validated presence only, not length, so an over-length `workspace_name` would reach Prisma and surface a raw DB error instead of a clean `400`). Validation lives in each module's `validators.ts` (`02-system-architecture.md` §2), checked in step 4 of the request lifecycle (`02-system-architecture.md` §3), before any service/Prisma call.
- No HTML is ever rendered from user-supplied strings without the frontend framework's default escaping (React escapes by default; no `dangerouslySetInnerHTML` is planned anywhere), so XSS risk from stored names (workspace/domain/service names) is inherently low — flagged as a property to preserve, not a new control to build.

---

## 5. Rate Limiting and Brute-Force Protection

The original has **none** — no rate limiting on login, register, or invite-code validation (Audit §9 item 6). SPIDR adds, at the Express middleware layer (`02-system-architecture.md` §2), a rate limiter (e.g. `express-rate-limit` or equivalent) applied to:
- `POST /api/auth/login` — limits repeated attempts per IP/email pair, mitigating credential stuffing and brute force.
- `POST /api/auth/register` — limits automated mass account creation.
- `POST /api/workspaces/:id/join` (the invite-code redemption endpoint) — limits brute-forcing invite codes, as defense in depth alongside the higher-entropy codes from §3.

Exact thresholds (requests per minute/hour) are an implementation-time tuning decision, not an architectural one — the control's existence and placement is what's being decided here.

---

## 6. Error Handling and Information Disclosure

Covered structurally in `02-system-architecture.md` §7: one centralized error-handling middleware, no stack traces ever reach a client response (direct fix for Audit §9 item 4 — the original's `getLeadInviteCode` controller returned `error.stack` to the client), and the existence-vs-access conflation from §1 above prevents workspace-id enumeration via error-response differences.

---

## 7. Transport and Headers

- `cors` configured with an explicit, single allowed origin from an environment variable (`CLIENT_URL`) and `credentials: true` — this was already correct in the original (Audit §9 item 10: "no secrets were found committed... CORS... already satisfied") and is kept unchanged.
- `helmet` (or equivalent) added for standard security headers (`X-Content-Type-Options`, a reasonable `Content-Security-Policy`, etc.) — the original had none (Audit §9 item 8). Exact policy values are implementation-time tuning.
- Nginx serving the frontend gains cache-control and gzip configuration beyond the original's bare SPA-fallback config (Audit §11) — a performance/hygiene improvement, not a security-critical one, noted here for completeness since it lives in the same config file.

---

## 8. Secrets Management

No change needed from the original's actual practice (as opposed to its logging bug): `DATABASE_URL`, `JWT_SECRET`, `CLIENT_URL`, `PORT`, `VITE_API_URL` all come from environment variables with no literal fallbacks, `.env` is git-ignored (Audit §9 item 10 — already correct). SPIDR adds the `.env.example` the original never had (Audit §9 item 11; also required by CLAUDE.md §12), listing every variable the `env.ts` startup validator checks for, with placeholder values only.

---

## 9. Threat Scenarios

| # | Scenario | Attack vector | Original state | SPIDR mitigation |
|---|---|---|---|---|
| 1 | Cross-workspace clone | Authenticated user calls `POST /workspaces/:id/clone` for a workspace they don't belong to | **No check at all** — fully exploitable (Audit §6/§8/§9 item 1) | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"])` on the route; non-members get `404` per §1's rule |
| 2 | Cross-workspace read (domains/services/dependencies) | Authenticated user calls the "list by workspace id" endpoints for a workspace they don't belong to | **No check** on 3 of 4 structurally-identical endpoints (Audit §6/§9 item 2) | Every list endpoint uses the same `requireWorkspaceRole` gate as the graph endpoint (`04-api-contracts.md` §3/§4/§5) — no endpoint is exempt |
| 3 | Workspace-id enumeration via search | Authenticated user searches `TEAM` workspace names, harvests ids and owner ids, then probes other endpoints to see which ids exist | `owner_user_id` exposed in search results; no existence-hiding elsewhere (Audit §9) | `owner_user_id` removed from search response (`04-api-contracts.md` §2); `404` returned uniformly for "doesn't exist" and "not a member" (§1) |
| 4 | Invite-code brute force | Automated guessing of a 6-digit, ~900k-value code with no throttle | Fully exploitable in principle, no mitigation (Audit §9 item 6) | High-entropy codes + rate-limited redemption endpoint + expiry (§3, §5) |
| 5 | Stolen/leaked JWT | Token exfiltrated via logs, XSS elsewhere, or a compromised client; stays valid until natural expiry | No revocation possible at all for up to 24h (Audit §9) | `tokenVersion` check (§2) lets a password change or explicit logout invalidate the token immediately, independent of its expiry |
| 6 | Secret leaked via logs | `JWT_SECRET` printed to stdout on every login | **Confirmed, happening on every request** (Audit §3/§9 item 3) | No secret is ever logged; `config/env.ts` validates presence without echoing values |
| 7 | Internal error detail leaked to client | A thrown error's stack trace returned in a `500` response | **Confirmed on one endpoint** (Audit §9 item 4) | Centralized error handler strips all internal detail from every response path (§6) |
| 8 | Credential stuffing against login | Automated login attempts using leaked credential lists | No rate limiting (Audit §9) | Rate limiting on `/auth/login` (§5); generic "invalid email or password" message kept from the original, which was already correct on this point |
| 9 | SQL injection | Malicious input in any text field | Not exploitable in the original either — no raw SQL anywhere (verified during the audit) | Unchanged; Prisma's parameterized queries continue to be the only DB access path |
| 10 | Over-length input causing a raw DB error | A workspace/domain/service name longer than its DB column | Reaches Prisma unvalidated, surfaces as a generic error (Audit §3, implied) | Length validation in `validators.ts` before any DB call (§4), returns a clean `400 VALIDATION_ERROR` |

Each row above is either a direct citation to an audit-confirmed finding or an explicitly-flagged new decision (rows 3's existence-hiding rule, row 4's code-entropy change, row 5's `tokenVersion` mechanism) — none are generic "best practice" filler unconnected to this project's actual, verified risk profile.
