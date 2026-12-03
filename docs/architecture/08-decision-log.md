# SPIDR — Decision Log (Phase 2 close-out)

**Date:** 2026-12-03 · **Decided by:** project owner (Udaykumar Maruti Ramageri)

**This document overrides any conflicting text in `02`–`07`.** Where an earlier doc says "flagged", "recommendation", "pending" or "open question" about an item below, the decision here applies. Inline text in those docs can be reconciled later; implementation follows this log.

## A. Owner decisions (resolving the Phase 2 open questions)

| # | Topic | Decision | Affects |
|---|---|---|---|
| A1 | Non-member response | **404 `NOT_FOUND`** when the workspace doesn't exist **or** the caller isn't a member (indistinguishable). **403 `FORBIDDEN`** only for a confirmed member lacking the required role. This applies to the clone endpoint too; `04` §2's "403" is superseded. | 04, 06 §1, M3, M4 |
| A2 | Primary keys | **`Int @id @default(autoincrement())`** on every model. No BigInt coercion layer is needed; `utils/serialization.ts` is dropped. | 03 §2, 02 §5 |
| A3 | TEAM workspace-name uniqueness | **Application-level check inside the creation transaction** (option 1); residual race accepted. PERSONAL uniqueness via `uq_workspace_owner_name_type`. | 03 §5 |
| A4 | JWT revocation | **Adopt `User.tokenVersion`** (`Int @default(0)`). JWT payload `{ userId, tokenVersion }`; `authenticate` rejects a mismatch with 401. Bumped on password change. | 03, 06 §2, M1, M2 |
| A5 | Phase 2 architecture | **Approved**, subject to this log. | Tracker |
| A6 | Empty placeholder docs | **Deleted** (`API_SPECIFICATION`, `DATABASE_DESIGN`, `DOMAIN_RULES`, `PRODUCT_REQUIREMENTS`, `SECURITY`, `SYSTEM_ARCHITECTURE`, `TESTING_STRATEGY`). `docs/DEPLOYMENT.md` kept for M11. | docs/ |
| A7 | Pagination | **Deferred.** List endpoints return full lists at SPIDR's expected scale. Revisit if any list can exceed ~1,000 rows. | 04, CLAUDE.md §8 |
| A8 | Implementation ownership | **Claude implements; the owner reviews, runs, commits and pushes.** See CLAUDE.md §16. | All milestones |

## B. Default resolutions for underspecified items (chosen for build speed; the owner may revise)

| # | Topic | Default |
|---|---|---|
| B1 | Lead representation | **`Domain.leadUserId` is the single source of truth for LEAD.** `WorkspaceMember` rows hold **DEVELOPER** memberships (the `role` column stays for forward compatibility). `getWorkspaceRoles` derives LEAD from `Domain.leadUserId`. |
| B2 | Domain creator | Whoever creates a domain (OWNER, or LEAD via a lead invite code) becomes its lead. In PERSONAL workspaces, the owner is therefore the lead of every domain they create. |
| B3 | Join flows | **Developer codes** are redeemed through `POST /api/workspaces/:id/join { inviteCode }`, which creates a DEVELOPER membership in the code's domain. **Lead codes** are redeemed through `POST /api/domains { workspaceId, name, inviteCode }`, which creates the caller's domain with the caller as lead (the original's flow). |
| B4 | OWNER powers over domains | As `04` specifies: the OWNER can create and delete domains and manage the workspace, but service and dependency edits require being the lead of that domain. |
| B5 | Change domain lead | `PATCH /api/domains/:id/lead { userId }`, OWNER only. The new lead must already be a member of the workspace. In scope if time allows (day 4). |
| B6 | Exit workspace | DEVELOPER: leaves (memberships removed). LEAD: must first have their domains reassigned (409 otherwise). OWNER: can't exit; must delete the workspace. In scope if time allows. |
| B7 | Password change | `PATCH /api/auth/password { currentPassword, newPassword }`; increments `tokenVersion`. In scope if time allows. |
| B8 | Severity thresholds | From `serviceImpactPercentage` = affected / (total − 1) × 100: **LOW** < 10, **MEDIUM** < 30, **HIGH** < 60, **CRITICAL** ≥ 60. With only one service in the workspace, severity is **LOW**. |
| B9 | Impact report status code | **200 OK** (stateless computation; nothing is created). Supersedes `04` §6's 201. |
| B10 | Re-cloning | Kept as `07` specifies: re-cloning replaces the caller's existing clone named `"<name> - Personal"`. |
| B11 | Token storage (frontend) | `localStorage` + Authorization header (the original's pattern). The XSS trade-off is documented; httpOnly cookies are future scope. |
| B12 | Validation library | **zod** for request validation (typed schemas, used by both validators and DTO types). |
| B13 | Service metadata | `name` + `status` only for v1. Extra metadata (description, repo URL, tier) is future scope. |
| B14 | Hosting | Deferred to M11; free tier only, with the owner's explicit approval for each step. |
| B15 | Backend web framework | **Express 5** (`express@^5.3`, `@types/express@^5.0`), owner-directed switch from M0's initial Express 4 pin. `02-system-architecture.md`'s module boundaries, the `authz`/middleware-factory pattern, and the request lifecycle in `02` §3 are otherwise unaffected. M0's lint/typecheck/build gates were re-run and stayed green after the switch. |
| B16 | Frontend linter | **oxlint** (the current `npm create vite@latest react-ts` template's default `lint` script), kept as scaffolded in M0 rather than replaced with a hand-rolled ESLint flat config. `CLAUDE.md` §5 names no specific frontend linter, so this is not a deviation from it. |
