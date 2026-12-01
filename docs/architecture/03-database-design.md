# SPIDR — Target Database Design (Phase 2.D)

This is a **design specification**, not an implemented schema — no `prisma/schema.prisma` file has been created in `backend/` and no migration has been run. The Prisma-syntax blocks below are the proposal to review, written in the same style the actual file will eventually use.

Baseline: the original's seven-table structure (`docs/ORIGINAL_SOURCE_AUDIT.md` §4, corrected count), classified **Refactor** in `01-source-reuse-assessment.md` §10. Every change from that baseline is justified against a specific audit finding or an explicit, flagged judgment call.

---

## 1. Entities and Relationships

Same seven entities as the original, one relationship diagram (ASCII, since this is a planning doc, not an artifact):

```
users 1───owns───* workspaces
users 1───leads───* domains
users 1───has roles via───* workspace_members
workspaces 1───contains───* domains
workspaces 1───contains───* services
workspaces 1───contains───* dependencies
workspaces 1───has───* workspace_members
workspaces 1───has───* workspace_invites
domains 1───contains───* services
domains 1───has───* workspace_members (scoped membership)
domains 0..1───scopes───* workspace_invites (nullable: a LEAD invite has no domain yet)
services 1───source of───* dependencies
services 1───target of───* dependencies
```

No new entities are introduced. CLAUDE.md §10's candidate list (`ImpactAnalysis`, `ImpactedService`, `ActivityLog`) is **deliberately not added** — the blast-radius computation is stateless and on-demand (per the graph module design in `05-graph-algorithm-spec.md`), so there is nothing to persist unless a future "save past reports" feature is explicitly requested. Adding those tables now would be exactly the kind of unjustified entity CLAUDE.md §10 and §4 warn against.

---

## 2. Judgment Call: Primary Key Type (flagged for your confirmation)

**Recommendation: `Int @id @default(autoincrement())` instead of the original's `BigInt`.**

The original used `BigInt` for every primary key, which forced every single service function to wrap ids in `Number(...)` before comparison or JSON serialization (Audit §4) — a real, verified maintainability cost. `02-system-architecture.md` §5 proposes centralizing that coercion in one place (`utils/serialization.ts`) *if* BigInt is kept. But the underlying reason BigInt was needed in the first place — row counts near or beyond 2³¹ (~2.1 billion) — does not apply to SPIDR's realistic scale (an internal dependency-mapping tool; even a very large organization's services/domains/workspaces number in the thousands, not billions). Switching to `Int` autoincrement removes the whole category of BigInt-serialization bugs at the source instead of centralizing a workaround for them.

This is a deviation from the audited reference, not a bug fix to it, so it's called out explicitly here rather than silently decided: **please confirm `Int` is acceptable before this is implemented.** If there's a reason to anticipate a much larger scale, `BigInt` with the centralized-coercion approach from `02-system-architecture.md` is the fallback.

---

## 3. Schema (proposed)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mysql"
  url      = env("DATABASE_URL")
}

enum WorkspaceType {
  TEAM
  PERSONAL
}

enum MemberRole {
  LEAD
  DEVELOPER
}

enum ServiceStatus {
  ACTIVE
  INACTIVE
}

model User {
  id           Int        @id @default(autoincrement())
  name         String     @db.VarChar(100)
  email        String     @unique @db.VarChar(255)
  passwordHash String     @db.VarChar(255)
  tokenVersion Int        @default(0)   // revocation nonce — see 06-security-architecture.md §2.
                                         // Incremented on password change / explicit "log out everywhere";
                                         // included in the JWT payload and checked on every request.
                                         // The original had no equivalent and no way to revoke a token
                                         // before its natural 1-day expiry (Audit §9).
  createdAt    DateTime   @default(now())

  ownedWorkspaces  Workspace[]        @relation("WorkspaceOwner")
  ledDomains       Domain[]           @relation("DomainLead")
  memberships      WorkspaceMember[]

  @@map("users")
}

model Workspace {
  id            Int           @id @default(autoincrement())
  name          String        @db.VarChar(150)
  type          WorkspaceType
  ownerId       Int
  createdAt     DateTime      @default(now())

  owner         User               @relation("WorkspaceOwner", fields: [ownerId], references: [id], onDelete: Restrict)
  domains       Domain[]
  services      Service[]
  dependencies  Dependency[]
  members       WorkspaceMember[]
  invites       WorkspaceInvite[]

  // Enforces per-owner uniqueness for PERSONAL workspace names (directly expressible).
  // TEAM-name global uniqueness is NOT enforced at the DB level — see "Judgment Call:
  // Workspace Name Uniqueness" below for why, and the accepted residual risk.
  @@unique([ownerId, name, type], map: "uq_workspace_owner_name_type")
  @@index([ownerId])
  @@map("workspaces")
}

model Domain {
  id          Int      @id @default(autoincrement())
  workspaceId Int
  name        String   @db.VarChar(150)
  leadUserId  Int
  createdAt   DateTime @default(now())

  workspace   Workspace          @relation(fields: [workspaceId], references: [id], onDelete: Restrict)
  lead        User               @relation("DomainLead", fields: [leadUserId], references: [id], onDelete: Restrict)
  services    Service[]
  members     WorkspaceMember[]
  invites     WorkspaceInvite[]

  @@unique([workspaceId, name], map: "uq_domain_workspace_name")
  @@index([leadUserId])
  @@map("domains")
}

model Service {
  id          Int           @id @default(autoincrement())
  workspaceId Int
  domainId    Int
  name        String        @db.VarChar(150)
  status      ServiceStatus @default(ACTIVE)
  createdAt   DateTime      @default(now())

  workspace         Workspace    @relation(fields: [workspaceId], references: [id], onDelete: Restrict)
  domain            Domain       @relation(fields: [domainId], references: [id], onDelete: Restrict)
  outgoingEdges     Dependency[] @relation("DependencySource")
  incomingEdges     Dependency[] @relation("DependencyTarget")

  @@unique([workspaceId, name], map: "uq_service_workspace_name")
  @@index([domainId])
  @@map("services")
}

model Dependency {
  id          Int      @id @default(autoincrement())
  workspaceId Int
  sourceId    Int   // the service that DEPENDS ON targetId — see 05-graph-algorithm-spec.md for the
                     // canonical convention this encodes: source → target means source depends on target
  targetId    Int
  createdAt   DateTime @default(now())

  workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Restrict)
  source    Service   @relation("DependencySource", fields: [sourceId], references: [id], onDelete: Restrict)
  target    Service   @relation("DependencyTarget", fields: [targetId], references: [id], onDelete: Restrict)

  @@unique([workspaceId, sourceId, targetId], map: "uq_dependency_edge")
  @@index([targetId])
  @@map("dependencies")
}

model WorkspaceMember {
  id          Int        @id @default(autoincrement())   // surrogate key — see note below
  workspaceId Int
  domainId    Int
  userId      Int
  role        MemberRole
  joinedAt    DateTime   @default(now())

  workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  domain    Domain    @relation(fields: [domainId], references: [id], onDelete: Cascade)
  user      User      @relation(fields: [userId], references: [id], onDelete: Restrict)

  @@unique([workspaceId, domainId, userId], map: "uq_membership")
  @@index([userId])
  @@map("workspace_members")
}

model WorkspaceInvite {
  id          Int        @id @default(autoincrement())
  workspaceId Int
  domainId    Int?
  role        MemberRole
  code        String     @unique @db.VarChar(32)
  expiresAt   DateTime?
  revokedAt   DateTime?
  createdAt   DateTime   @default(now())

  workspace Workspace @relation(fields: [workspaceId], references: [id], onDelete: Cascade)
  domain    Domain?   @relation(fields: [domainId], references: [id], onDelete: Cascade)

  @@index([workspaceId, role])
  @@map("workspace_invites")
}
```

---

## 4. Primary and Foreign Keys

- Every table keeps a surrogate `id` primary key — **including `WorkspaceMember`**, which the original left as a composite `(workspace_id, domain_id, user_id)` primary key with no surrogate. This is a direct, targeted fix for the audit's confirmed `removeDeveloper` bug (Audit §6): that bug existed *because* the only way to identify "this specific membership" required correctly assembling three separate ids across two different layers of the call chain, and the original's frontend/backend disagreed about which id went where. With a surrogate `id`, the delete endpoint becomes `DELETE /workspace-members/:id` — one unambiguous identifier, no reconstruction, no slot to confuse. The composite uniqueness rule is preserved as a `@@unique` constraint so the business rule ("one role per user per domain") is still enforced at the DB level.
- All foreign keys reference the parent's `id`; no composite foreign keys.

---

## 5. Constraints and Indexes

| Constraint | Purpose | Audit/design link |
|---|---|---|
| `uq_workspace_owner_name_type` | A given owner can't have two PERSONAL (or, incidentally, two TEAM) workspaces with the same name | Fixes the app-level-only check noted in Audit §4/§9 item 9 — **for the PERSONAL case fully; see the judgment call below for TEAM** |
| `uq_domain_workspace_name` | A domain name is unique within its workspace | Same category of fix, directly expressible (no partial-index issue) |
| `uq_service_workspace_name` | A service name is unique within its workspace | Same |
| `uq_dependency_edge` | No duplicate `(workspace, source, target)` edge | Ported directly — this one was already correct in the original (Audit §4, §7) |
| `uq_membership` | One role per user per domain | Ported directly, now backed by a surrogate PK (see §4) |
| FK indexes on every `*Id` column that isn't already the leading column of a `@@unique` | Join performance for the lookups every authorization check and every list endpoint performs | Matches the original's indexing choices (Audit §4), which were reasonable |

### Judgment Call: Workspace Name Uniqueness (TEAM scope)

The original enforced global uniqueness of `TEAM` workspace names (any two team workspaces, regardless of owner, can't share a name) **in application code only**, with no DB-level backstop (Audit §4/§9 item 9 — a genuine TOCTOU race). The proposed schema's `uq_workspace_owner_name_type` constraint fully closes this for `PERSONAL` workspaces (scoped per owner, directly expressible), but **does not** close it for `TEAM` workspaces, because MySQL/Prisma has no native partial/conditional unique index (there's no way to say "unique on `name` only when `type = TEAM`").

Two real options exist:
1. **Accept the residual race for TEAM names** (narrow window, low real-world concurrency for "create a team workspace" in practice) and keep the existing application-level pre-check inside the creation transaction — the same mitigation the original used, now just explicitly acknowledged rather than silently inherited.
2. **Add a generated "shadow" column** (e.g. `teamNameKey String? @unique`, set by application code to `name` when `type = TEAM` and left `null` otherwise — MySQL unique indexes treat multiple `NULL`s as distinct, so this is a standard, if slightly unusual, workaround) to get a true DB-level guarantee.

**Recommendation: option 1 for now.** This is an internal tool, not a high-write-concurrency public system; the practical risk of two people creating identically-named team workspaces in the same instant is low, and option 2 adds a column whose entire purpose is working around a MySQL limitation — a complexity CLAUDE.md §4 would flag as questionable unless the risk is real. Flagged here, not decided silently, in case you'd rather have the stronger guarantee from day one.

---

## 6. Deletion Behavior (decided per relationship, not defaulted)

| Relationship | `onDelete` | Rationale |
|---|---|---|
| `Workspace.owner → User` | `Restrict` | Matches the original's explicit app-level rule ("transfer or delete all owned workspaces before deleting your account," Audit §3) — now also guaranteed at the DB level, not just in the `deleteAccount` service function. |
| `Domain.lead → User` | `Restrict` | Same pattern for the "can't delete your account while a domain lead" rule. |
| `Domain.workspace`, `Service.workspace`, `Service.domain`, `Dependency.workspace`, `Dependency.source`, `Dependency.target` → `Workspace`/`Domain`/`Service` | `Restrict` | Preserves the original's deliberate product rule that you cannot delete a workspace/domain/service while it still has real child data (domains under a workspace, services under a domain, dependencies on a service) — the same rule that currently makes `deleteWorkspace`, `deleteDomain`, and `deleteService` explicitly clean up or refuse (Audit §3). The app still performs explicit, transactional cleanup for the cases the original allows cascading on (e.g. deleting a `PERSONAL` workspace wipes its own domains/services/dependencies, Audit §8) — that's application logic choosing to clean up before deleting, not a DB-level cascade, so the *rule* ("don't silently nuke children") stays enforced as a backstop even if a future code path forgets a step. |
| `WorkspaceMember.workspace`, `WorkspaceMember.domain` → `Workspace`/`Domain` | `Cascade` | Membership rows are pure join/assignment data with no independent meaning once their workspace or domain is gone — safe to cascade, and doing so removes one explicit `deleteMany` step the original had to remember to call every time (e.g. inside `deleteWorkspace`, `deleteDomain`). |
| `WorkspaceMember.user → User` | `Restrict` | A user can't be deleted while still a member of any workspace — matches the original's `deleteAccount` cleanup (`workspace_members.deleteMany` runs before the user row is deleted), now enforced at the DB level too. |
| `WorkspaceInvite.workspace`, `WorkspaceInvite.domain` → `Workspace`/`Domain` | `Cascade` | Invite codes are disposable, time-bound artifacts (see `expiresAt`/`revokedAt`, new fields — §7) with no standalone value once their workspace/domain is gone. |

**Net effect**: every relationship that represents "real" structural data (domains, services, dependencies) keeps the original's protective `Restrict` behavior; every relationship that represents disposable bookkeeping (memberships, invites) is simplified to `Cascade`, removing explicit cleanup code the original needed. This is a deliberate per-relationship decision, not a copy of the original's uniform `NoAction` choice.

---

## 7. New Fields Not in the Original (each justified)

- `User.tokenVersion` (default `0`): a JWT-revocation nonce. See `06-security-architecture.md` §2 for the full mechanism and rationale — the original had no way to invalidate a token before its natural expiry (Audit §9).
- `WorkspaceInvite.expiresAt` (nullable) and `WorkspaceInvite.revokedAt` (nullable): the original's invite codes never expire and can't be revoked (Audit §9 item 6 — a 6-digit, ~900,000-value keyspace with no throttling or expiry). These fields make expiry/revocation *possible* at the data layer; the actual policy (how long codes live, whether creating a new code invalidates the old one) is a decision for `06-security-architecture.md`, not this document.
- `Service.status` as an enum (`ACTIVE`/`INACTIVE`) instead of a free-text `VarChar(50)` that the original only ever set to `"ACTIVE"` (Audit §4). `INACTIVE` is the minimal, justified second state for a dependency-mapping tool (marking a service as decommissioned without deleting its historical dependency edges) — anything beyond these two states (e.g. a richer lifecycle) is explicitly **not** added here, since nothing in CLAUDE.md's product requirements or the audit calls for it.

---

## 8. Migration Strategy

The original has **no migration history at all** (`prisma/migrations` doesn't exist; the schema was applied with `prisma db push`, Audit §4/§11). SPIDR's strategy:

1. **`prisma migrate dev` from the very first schema**, committed to `backend/prisma/migrations/` — every schema change from day one is a reviewable, timestamped SQL migration, not a silent `db push`.
2. **CI runs `prisma migrate deploy` against a throwaway MySQL service container** as part of the integration-test job (`02-system-architecture.md` §8) — this both validates the migrations apply cleanly and provides the schema the integration tests run against.
3. **Local development** runs the same `prisma migrate deploy` (or `dev`, for iterative schema work) via `docker-compose`, as specified in `02-system-architecture.md` §8 — migrations are explicit and versioned, never applied implicitly on container start without a record of what ran.
4. **No seed-data script is required by any current requirement**, so none is planned yet; if one becomes necessary for local development ergonomics, it is a `prisma/seed.ts` added later, not now.

This directly closes Audit §4/§11's "no migration history" finding and satisfies CLAUDE.md §10's "every schema change must include appropriate migrations" requirement from the first commit onward.
