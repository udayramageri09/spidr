---
name: api-design
description: REST contract design and conformance for SPIDR. Use when adding or changing an endpoint, request/response shape, status code, error code, route parameter, resolver helper, or frontend DTO, or when checking an implementation against docs/architecture/04-api-contracts.md.
---

# API Design — SPIDR

## When to invoke

- Before implementing any endpoint: confirm its row in `04-api-contracts.md`.
- When an endpoint needs to change shape, status code or authorization rule.
- When frontend `types/api.ts` and backend responses might drift.

## Conventions (from `04-api-contracts.md`)

- Base path `/api`, no version prefix (not justified yet).
- camelCase JSON; DB naming stays in Prisma via `@map`.
- Success: `{ "data": ... }`. Error: `{ "error": { "code", "message" } }`, codes `NOT_FOUND | FORBIDDEN | VALIDATION_ERROR | CONFLICT | INTERNAL` (plus 401 from `authenticate`). Never a stack trace.
- Every authenticated endpoint except register/login requires `Authorization: Bearer <jwt>`.
- Every workspace-scoped endpoint documents **who is allowed** and **which parameter resolves the workspace id**. Nested resources use only `resolveWorkspaceIdFromDomain`, `resolveWorkspaceIdFromService`, `resolveWorkspaceIdFromMembership` (§8).
- One identifier per path parameter, unambiguous. Memberships are deleted by surrogate id (`DELETE /api/workspace-members/:id`).
- `GET /api/workspaces/search` returns only `id`, `name`, `type`.
- Impact report includes `hopDepth` and `paths`; `rootServiceId` is the *failing* service (reverse traversal — see `graph-algorithms`).

## Status code guidance

| Situation | Code |
|---|---|
| Created | 201 |
| Body/query invalid | 400 `VALIDATION_ERROR` |
| Missing/invalid/expired/revoked token | 401 |
| Member, but role insufficient | 403 `FORBIDDEN` |
| Resource doesn't exist | 404 `NOT_FOUND` |
| Non-member of the workspace | **Open decision** — `06-security-architecture.md` §1 says 404 (hide existence); `04` §2 says 403 for clone. Ask the owner; don't pick silently. |
| Uniqueness / blocked delete / self or duplicate edge | 409 `CONFLICT` |
| Unexpected | 500 `INTERNAL`, generic message |

## Workflow for a new or changed endpoint

1. Write the contract row first: method, path, authorization + resolver, request, response, errors.
2. Check consistency: naming, envelope, status codes, and that no existing endpoint already does this.
3. If it changes `04-api-contracts.md`, propose the doc edit and get owner approval.
4. Update `frontend/src/types/api.ts` to match.
5. Integration tests assert status code **and** envelope shape for success and each error path.

## Pagination

CLAUDE.md §8 requires pagination for potentially large datasets; `04` defers it as not needed at SPIDR's scale. If a list could grow unbounded, raise it as a decision rather than adding or omitting pagination silently.

## Anti-patterns

- Different handlers interpreting the same `:id` differently.
- Returning raw Prisma objects (leaks columns like `passwordHash`, `tokenVersion`).
- Inconsistent envelopes (`{ message }` here, raw object there).
- 200 with an error message in the body.
- Duplicate/dead routes (original `GET /services/:workspaceId/dependencies`).
- Distinguishing "exists but not yours" from "doesn't exist" if the 404 rule is adopted.

## Verification checklist

- [ ] Implementation matches the contract row exactly (or the doc was updated with approval).
- [ ] Response objects are explicitly mapped DTOs, not raw rows.
- [ ] Frontend type updated.
- [ ] Tests cover every listed status code.

## Interview questions

- "Why put the workspace resolver in the route definition instead of the service?"
- "When would you deliberately return 404 instead of 403?"
- "Why camelCase in the API but snake_case-style names in the database?"
- "How would you introduce API versioning later without breaking clients?"
