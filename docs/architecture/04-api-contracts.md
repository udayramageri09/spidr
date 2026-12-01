# SPIDR — API Contracts for Core Features (Phase 2.E)

No backend code exists yet — this specifies the contracts to be implemented against. All endpoints are versionless under `/api` (a version prefix can be added later if ever needed; not justified now). Field names are `camelCase` in request/response bodies (a deliberate break from the original's `snake_case`, to match idiomatic TypeScript/JSON conventions — the DB column names in `03-database-design.md` stay close to SQL convention via Prisma `@map`, but the API layer is where the naming boundary lives).

## Conventions Used Throughout

**Success envelope:**
```json
{ "data": <result> }
```

**Error envelope:**
```json
{ "error": { "code": "NOT_FOUND" | "FORBIDDEN" | "VALIDATION_ERROR" | "CONFLICT" | "INTERNAL", "message": "human-readable, safe to display" } }
```
No stack traces, ever, in any response — the direct fix for Audit §9 finding #4 (`02-system-architecture.md` §7).

**Authorization column** in every table below states the exact rule enforced by `authz/requireWorkspaceRole` (`02-system-architecture.md` §4) and, critically, **which parameter resolves the workspace id** — because the original's confirmed bugs (Audit §6) came specifically from different handlers disagreeing about what a route parameter named `:id` meant. Every route below states this explicitly so that ambiguity is structurally impossible.

**Authentication**: every endpoint except `POST /auth/register` and `POST /auth/login` requires `Authorization: Bearer <jwt>`; omitted from each table for brevity.

---

## 1. Authentication

| Endpoint | Request | Response | Notes |
|---|---|---|---|
| `POST /api/auth/register` | `{ name, email, password }` | `201 { data: { id, name, email } }` | Password policy TBD in `06-security-architecture.md` (the original's was weak, Audit §6) |
| `POST /api/auth/login` | `{ email, password }` | `200 { data: { token, expiresAt } }` | `token` payload is `{ userId }` only — no roles embedded (Audit §6, kept) |
| `DELETE /api/auth/me` | — | `200 { data: { message: "Account deleted" } }` | Blocked (`409 CONFLICT`) if the caller owns any workspace or leads any domain — same rule as the original (Audit §3), now also DB-enforced via `Restrict` (`03-database-design.md` §6) |

---

## 2. Workspaces

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/workspaces` | Authenticated only (creating a workspace has no pre-existing workspace to scope to) | `{ name, type: "TEAM" \| "PERSONAL" }` | `201 { data: { id, name, type, leadInviteCode? } }` — `leadInviteCode` present only for `TEAM` |
| `GET /api/workspaces` | Authenticated only; results are filtered to the caller's own workspaces inside the service, never by trusting a client-supplied id | — | `200 { data: { personal: Workspace[], team: Workspace[] } }` |
| `GET /api/workspaces/search?q=` | Authenticated only (search is intentionally over `TEAM` workspaces discoverable-by-name, matching the original's join-by-search UX, Audit §2) | — | `200 { data: Workspace[] }` — **only `id`, `name`, `type` are returned, not `ownerId`**, narrowing the original's response shape (Audit §9 noted `owner_user_id` was exposed to any authenticated user via this endpoint) |
| `GET /api/workspaces/:id/graph` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.params.id)` | — | `200 { data: { id, name, type, roles, nodes: GraphNode[], edges: GraphEdge[] } }` |
| `PATCH /api/workspaces/:id` | `requireWorkspaceRole(["OWNER"], req => req.params.id)` | `{ name }` | `200 { data: { id, name } }` |
| `DELETE /api/workspaces/:id` | `requireWorkspaceRole(["OWNER"], req => req.params.id)` | — | `200 { data: { message } }`; `409 CONFLICT` if a `TEAM` workspace still has domains (same rule as the original, Audit §3) |
| `POST /api/workspaces/:id/clone` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.params.id)` | — | `201 { data: { id } }` (id of the new personal clone) |

**This is the single most important row in this document.** `POST /api/workspaces/:id/clone` is the endpoint the audit found completely unauthorized in the original (Audit §6/§8/§9 item 1, the audit's top Critical finding) — the contract here makes the authorization check a non-optional part of the route's definition, not an afterthought. Any caller who is not at least a `DEVELOPER` member of workspace `:id` receives `403 FORBIDDEN` before the clone logic ever runs.

---

## 3. Domains

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/domains` | `requireWorkspaceRole(["OWNER","LEAD"], req => req.body.workspaceId)` + possession of a valid, unexpired lead invite code if the caller is not already OWNER/LEAD there (join-as-lead flow, same as the original's `validateLeadInviteCode`, Audit §3) | `{ workspaceId, name, inviteCode? }` | `201 { data: { id, name, developerInviteCode? } }` |
| `GET /api/domains?workspaceId=` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.query.workspaceId)` | — | `200 { data: { mine: Domain[], others: Domain[] } }` — **this fixes Audit §6/§9's finding** that the original's equivalent (`GET /domains/:workspaceId`) had `authenticate` as its *only* middleware; here, membership is required before any domain list is returned |
| `PATCH /api/domains/:id` | `requireWorkspaceRole(["LEAD"], req => resolveWorkspaceIdFromDomain(req.params.id))` — the lead must specifically be the lead **of this domain**, not just a lead somewhere; `resolveWorkspaceIdFromDomain` is a one-query helper, not a new bespoke middleware | `{ name }` | `200 { data: { id, name } }` |
| `DELETE /api/domains/:id` | `requireWorkspaceRole(["OWNER","LEAD"], req => resolveWorkspaceIdFromDomain(req.params.id))`, lead check scoped to this domain specifically | — | `200 { data: { message } }`; `409 CONFLICT` if services exist under it |

---

## 4. Services

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/services` | `requireWorkspaceRole(["LEAD"], req => resolveWorkspaceIdFromDomain(req.body.domainId))`, lead of that specific domain | `{ domainId, name }` | `201 { data: { id, name, status: "ACTIVE" } }` |
| `GET /api/services?workspaceId=` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.query.workspaceId)` | — | `200 { data: { mine: Service[], others: Service[] } }` — same fix as domains: the original's equivalent had no membership check (Audit §6/§9) |
| `PATCH /api/services/:id` | `requireWorkspaceRole(["LEAD"], req => resolveWorkspaceIdFromService(req.params.id))` | `{ name?, status? }` | `200 { data: Service }` |
| `DELETE /api/services/:id` | same as PATCH | — | `200 { data: { message } }`; `409 CONFLICT` if dependencies reference it |

**Note**: the original had a dead, duplicate route (`GET /services/:workspaceId/dependencies` mapped to the same handler as the services list, Audit §5) — it is not reproduced here. Dependency listing is its own endpoint (§5 below).

---

## 5. Dependencies

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/dependencies` | `requireWorkspaceRole(["LEAD"], req => req.body.workspaceId)`, AND the caller must specifically lead the source **or** target service's domain (ported directly from the original's correct rule, Audit §3/§7) | `{ workspaceId, sourceServiceId, targetServiceId }` | `201 { data: Dependency }`; `409 CONFLICT` on self-dependency or duplicate edge (both checks ported as-is, Audit §7) |
| `DELETE /api/dependencies/:id` | same domain-lead-of-source-or-target rule, resolved from the dependency row | — | `200 { data: { message } }` |
| `GET /api/dependencies?workspaceId=` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.query.workspaceId)` | — | `200 { data: { mine: Dependency[], others: Dependency[] } }` — same membership-check fix as domains/services |

---

## 6. Impact Analysis (Blast Radius)

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/workspaces/:id/impact-report` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.params.id)` | `{ rootServiceId }` | `201 { data: ImpactReport }` |

```ts
interface ImpactReport {
  rootService: { id: number; name: string };
  affectedServices: Array<{ id: number; name: string; hopDepth: number }>;  // hopDepth is NEW —
                                   // the original computed this internally during its DFS and then
                                   // discarded it (Audit §7/§14); exposing it is what lets the API
                                   // consumer distinguish direct vs. transitive impact, a named
                                   // CLAUDE.md §6 requirement the original never actually satisfied
  affectedDomains: Array<{ id: number; name: string }>;
  paths: Array<{ serviceId: number; path: number[] }>;      // NEW — full path from root to each
                                   // affected service, specified precisely in 05-graph-algorithm-spec.md
  metrics: {
    affectedServiceCount: number;
    affectedDomainCount: number;
    serviceImpactPercentage: number;
    domainImpactPercentage: number;
    severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  };
}
```

This response shape is deliberately richer than the original's (Audit §6's response was a flat set with no depth/path information) — the `hopDepth` and `paths` fields exist specifically to satisfy CLAUDE.md §7's "distinguish direct and transitive impacts" and "return meaningful dependency paths" requirements, which the audit confirmed the original's response shape could not do even though its DFS computed exactly this information internally before discarding it.

**Direction**: `rootServiceId` is the service whose *failure* is being analyzed. Per decision #8 (reverse adjacency), `affectedServices` contains every service that **depends on** the root, transitively — i.e. everything that would be impacted if the root failed — which is the opposite of what the original's implementation actually returned (Audit §7). Full specification, worked examples, and expected output in `05-graph-algorithm-spec.md`.

---

## 7. Membership and Invites

| Endpoint | Authorization | Request | Response |
|---|---|---|---|
| `POST /api/workspaces/:id/join` | Authenticated only; the invite code itself is the credential | `{ inviteCode }` | `201 { data: { role, domainId? } }` — replaces the original's two separate, confusingly-split endpoints (`POST /domains` with an invite code for joining-as-lead, and `POST /workspace-members/join-developer` for joining-as-developer, Audit §3) with one join endpoint that branches on the code's role, since from the caller's perspective "I have a code, let me in" is one action |
| `GET /api/workspaces/:id/invites` | `requireWorkspaceRole(["OWNER"], req => req.params.id)` for the lead code; `requireWorkspaceRole(["LEAD"], ...)` scoped to domains the caller leads for developer codes | — | `200 { data: { leadInviteCode?, developerInviteCodes: Array<{ domainId, domainName, code }> } }` |
| `GET /api/workspaces/:id/members?domainId=` | `requireWorkspaceRole(["LEAD"], req => req.params.id)`, scoped to domains the caller leads — this is the direct fix for Audit §6's finding that the original's `canInviteDevelopers` middleware checked `role: "LEAD"` with **no workspace or domain scoping at all** | — | `200 { data: WorkspaceMember[] }` |
| `DELETE /api/workspace-members/:id` | `requireWorkspaceRole(["LEAD"], req => resolveWorkspaceIdFromMembership(req.params.id))`, scoped to the domain of that specific membership | — | `200 { data: { message } }` |
| `POST /api/workspaces/:id/exit` | `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.params.id)` | `{ exitType, ...transferDetails }` | `200 { data: { message } }` |

**`DELETE /api/workspace-members/:id` is the direct fix for the audit's confirmed `removeDeveloper` bug** (Audit §6): it takes the surrogate `WorkspaceMember.id` from `03-database-design.md` §4 as its one path parameter — there is no second id to conflate, no ambiguity between "workspace id" and "domain id," because the membership row itself is the unambiguous identifier. This structurally eliminates the exact class of bug the audit found (a frontend/backend mismatch over what a shared `:id` parameter meant).

---

## 8. Resolver Helpers Referenced Above

These are one-query lookups, not new bespoke authorization logic (they feed into the single `requireWorkspaceRole` system from `02-system-architecture.md` §4, they don't duplicate it):

```ts
resolveWorkspaceIdFromDomain(domainId): Promise<number>       // Domain.workspaceId
resolveWorkspaceIdFromService(serviceId): Promise<number>     // Service.workspaceId
resolveWorkspaceIdFromMembership(membershipId): Promise<number>  // WorkspaceMember.workspaceId
```

Every route in this document that resolves a workspace id through more than one hop uses one of these three functions — there are no other ways to resolve a workspace id from a nested resource, which is what makes "never trust a workspace ID without verifying access" (your decision #5) enforceable by code review rather than by convention.

---

## What's Deliberately Not Specified Here

Full exhaustive request/response schemas for every validation error case, pagination parameters for list endpoints (CLAUDE.md §8 requires pagination for "potentially large datasets" — none of SPIDR's lists are expected to be large at the scale this tool targets, Audit's §1/§19 context; pagination is deferred until a real need appears, not speculatively added), and OpenAPI/Swagger generation are all implementation-time details, not architectural decisions, and are not blocked by anything in this document.
