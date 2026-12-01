---
name: database-engineering
description: Prisma + MySQL schema, migrations, constraints, indexes, transactions and query debugging for SPIDR. Use when changing schema.prisma, writing or reviewing migrations, designing queries, choosing onDelete behaviour, or investigating a database error.
---

# Database Engineering — SPIDR

## When to invoke

- Any change to `backend/prisma/schema.prisma` or `backend/prisma/migrations/`.
- Writing non-trivial Prisma queries, transactions, or bulk operations (e.g. workspace cloning).
- Diagnosing constraint violations, slow queries, or migration drift.

## Source of truth

`docs/architecture/03-database-design.md` (entities, constraints, deletion behaviour, migration strategy). Audit §4 explains the original's defects this design fixes. Open decisions there (Int vs BigInt PKs, TEAM-name uniqueness) are **owner decisions** — do not resolve them in a migration.

## Standards

- **Migrations from the first schema.** Use `prisma migrate dev` to author, commit the generated SQL, `prisma migrate deploy` in CI/Docker. `prisma db push` is not the workflow (it's how the original ended up with no history).
- Every relationship's `onDelete` is a deliberate choice per `03` §6: structural data (`Domain`, `Service`, `Dependency`, owner/lead links) = `Restrict`; bookkeeping (`WorkspaceMember`, `WorkspaceInvite` → workspace/domain) = `Cascade`.
- Uniqueness lives in the database (`@@unique`), not only in app code. Translate Prisma `P2002` into `ConflictError`.
- `WorkspaceMember` has a surrogate `id`; delete memberships by that id only.
- `Dependency.sourceId` depends on `Dependency.targetId` — keep that comment and meaning intact.
- Index FK columns not already leading a unique index. Justify any new index with the query it serves.
- Multi-write operations in `prisma.$transaction`. Know that `createMany` does not return generated ids on MySQL — relevant to clone id-remapping.
- No raw SQL unless Prisma genuinely can't express it; if used, parameterize (`$queryRaw` tagged template, never string concatenation).
- Every schema change ships with a migration **and** a relevant test.

## Destructive operations — always require explicit owner approval

`prisma migrate reset`, `prisma db push --force-reset` / `--accept-data-loss`, dropping tables/columns, `docker compose down -v`, deleting volumes, `TRUNCATE`/`DELETE` without a narrow `WHERE`. State what data will be lost and whether it's recoverable before asking. These are also gated in `.claude/settings.json`, but the rule applies to any form of the command.

## Workflow for a schema change

1. Explain the change in plain language and which design-doc section it implements.
2. Owner edits `schema.prisma` (hands-on per `learning-mentor`); Claude reviews relations, constraints, `onDelete`, indexes.
3. Generate the migration (`prisma migrate dev --name <meaningful>`) — owner approves the command.
4. Read the generated SQL line by line together.
5. Add/adjust tests proving constraints reject what they should (e.g. duplicate edge, deleting a user who owns a workspace).
6. Confirm `prisma migrate deploy` applies cleanly to a fresh DB.

## Query debugging

- Enable Prisma query logging locally (never in a shared/prod log with real data).
- Reproduce with the smallest dataset; inspect actual rows with Prisma Studio or a MySQL client.
- For authorization bugs, print/inspect the actual `where` clause — the original's bugs were wrong `where` filters, which mocks hide.

## Anti-patterns

- App-only uniqueness checks (TOCTOU race).
- Uniform `NoAction` everywhere without thinking per relationship.
- Free-text status columns where an enum fits.
- Composite natural keys used as the only handle for a row that APIs must delete.
- Editing an already-applied migration file instead of adding a new one.
- Mocking Prisma in authorization tests.

## Verification checklist

- [ ] Migration generated, committed-ready, and applies to an empty DB.
- [ ] Constraints and `onDelete` match `03-database-design.md` (or a deviation is flagged).
- [ ] Destructive commands were approved explicitly.
- [ ] Tests demonstrate constraint behaviour against a real MySQL instance.

## Interview questions

- "RESTRICT vs CASCADE — give an example of each from this schema and justify it."
- "Why did the original's `removeDeveloper` bug happen, and how does a surrogate key prevent it?"
- "What's a TOCTOU race and how does a unique index fix it?"
- "Why is `prisma db push` unsuitable for production schema evolution?"
