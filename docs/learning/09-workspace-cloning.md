# Workspace Cloning: Transaction Correctness, Id Remapping, and the createMany Decision

Status: implemented and verified
Milestone: M8 · Key files: `backend/src/modules/workspaces/service.ts` (`cloneWorkspace`), `backend/tests/integration/workspaces.clone.test.ts`

This is a priority-deep topic (`authz`, `graph/`, and auth are the other three) because the clone transaction is the one place in SPIDR where correctness depends on carrying a consistent mapping of *old* ids to *new* ids through three dependent insert steps, inside one atomic transaction — a different kind of correctness problem than authorization or graph traversal, and one the original source audit found correct by reading but SPIDR had never actually tested end to end until this milestone.

## Problem it solves

Cloning isn't "copy some rows" — it's "recreate an entire graph-shaped structure under brand-new identity." A workspace's domains, services, and dependencies reference each other by id (`Service.domainId`, `Dependency.sourceId`/`targetId`), and none of the clone's new rows can reuse the source's ids (MySQL's `AUTO_INCREMENT` won't let them, and even if it could, two workspaces sharing ids would be a correctness disaster waiting to happen). So every reference inside the cloned structure has to be rewritten to point at the *new* id of whatever it used to point at — get this wrong, even slightly, and a cloned dependency edge silently points at the wrong service, which is exactly the kind of bug that wouldn't show up until someone ran a blast-radius report against their clone and got a plausible-looking but wrong answer.

`01-source-reuse-assessment.md` §4 found the original's id-remapping transaction *logic* sound by tracing it on paper, but flagged two real gaps: it was never actually exercised by a test against a non-trivial multi-domain graph, and its sequential `create` calls were flagged as a scalability question to revisit once the target database was pinned down. M8 closes both gaps with evidence instead of assumption.

## How it works (request / data / control flow)

1. `cloneWorkspace(sourceWorkspaceId, callerId)` loads the source workspace and rejects non-`TEAM` sources (409) — unchanged from M4.
2. Inside one `prisma.$transaction`, if the caller already has a clone of this name, it's deleted first (B10's replace-on-re-clone rule), then a new `PERSONAL` workspace row is created.
3. **Domains** are cloned with sequential `create`, each new row's id captured into `domainIdMap` (old domain id → new domain id) as it's created — the mapping exists *because* each insert tells us its new id immediately.
4. **Services** are cloned the same way, looking up each service's new `domainId` via `domainIdMap` first, and building `serviceIdMap` (old service id → new service id) the same way.
5. **Dependencies** are cloned last, using `serviceIdMap` to translate both `sourceId` and `targetId` to the clone's ids — and, as of this milestone, inserted with a single `createMany` call instead of one `create` per row, because nothing downstream needs a cloned dependency's own id back.
6. The transaction returns the new workspace's id; the controller responds `201 { data: { id } }`.

## Key code walkthrough

### Why domains and services *can't* just switch to `createMany`

```ts
const newDomain = await tx.domain.create({
  data: { workspaceId: clone.id, name: domain.name, leadUserId: callerId },
});
domainIdMap.set(domain.id, newDomain.id);
```

This line only works because `create` hands back the new row, including its generated id, in the same call. `createMany` on MySQL does **not** return generated ids (unlike Postgres, which supports `RETURNING`) — so if domains were cloned with `createMany`, there would be no way to know which new domain id corresponds to which old one *except* by querying the new rows back afterward and matching them to the old ones by some other identifying field. The only field guaranteed unique per workspace here is `name` (`uq_domain_workspace_name`), so that follow-up match would have to be done by name — technically possible, but strictly more code, and a strictly less direct correctness argument, than "the insert already told us."

### Why dependencies *can* switch, and the actual change made

```ts
const clonedEdges = sourceDependencies
  .map((dependency) => ({
    sourceId: serviceIdMap.get(dependency.sourceId),
    targetId: serviceIdMap.get(dependency.targetId),
  }))
  .filter((edge): edge is { sourceId: number; targetId: number } => edge.sourceId !== undefined && edge.targetId !== undefined)
  .map((edge) => ({ workspaceId: clone.id, sourceId: edge.sourceId, targetId: edge.targetId }));
if (clonedEdges.length > 0) {
  await tx.dependency.createMany({ data: clonedEdges });
}
```

Dependencies are the one step where both ids a new row needs (`sourceId`, `targetId`) are already fully known *before* the insert runs — they come from `serviceIdMap`, built in the previous step. Nothing later in the function needs a cloned dependency's own id. That means there's no round trip this step needs back from the database, which is exactly the condition under which `createMany` is a strict improvement with no added complexity: the code above is actually *shorter* than the loop it replaced, not more complex, because a `.map().filter().map()` pipeline building one array is more direct than a `for` loop with a `continue` guard repeated per row.

### The benchmark: measuring instead of guessing

The roadmap's practical exercise was explicit: benchmark ~200 services / 400 dependencies with sequential `create` vs. `createMany`, and *decide* based on the number, not a hunch (CLAUDE.md §4's "avoid unnecessary complexity"). A throwaway script (not committed — it imported the project's own `prisma` client and `resetDb()` test helper, created a disposable workspace in the real `spidr_test` database, timed each approach, then cleaned up after itself) measured, on this machine, against the real local MySQL container:

| Step | Sequential `create` | `createMany` (+ follow-up fetch where needed) | Ratio |
|---|---|---|---|
| 200 services | 1398.8 ms | 36.1 ms (`createMany` + `findMany` for ids) | ~39x |
| 400 dependencies | 2875.0 ms | 108.1 ms | ~27x |

### The decision, and why it isn't "just use createMany everywhere"

- **Dependencies: switched to `createMany`.** A ~27x measured win, and the resulting code is simpler, not more complex — there is no argument for keeping the loop.
- **Domains and services: kept sequential `create`.** The measured win (~1.36s saved on 200 services) is real, but claiming it requires adding a name-based remap step with a real, if small, correctness risk (relying on an app-level assumption — "names are unique per workspace" — that happens to be DB-enforced, but is still one more thing a future reader has to verify holds before trusting the remap). At ~1.4s total for 200 services — a size well above what a real engineering team's workspace is likely to have, and for an infrequent, synchronous "clone this workspace" action, not a hot path — the measured cost doesn't justify the added complexity. This is the actual shape of "don't optimize without evidence": the evidence showed one clear win (dependencies) and one win that wasn't worth its cost (domains/services), and the fix was scoped to exactly the first one.

## Decisions and trade-offs

- **The isomorphism test builds a real two-domain, four-service, four-edge graph (`05-graph-algorithm-spec.md` Example 4, the diamond) rather than a trivial one-edge fixture**, specifically because a trivial graph can't exercise "did the remap put the right new id in the right place" as convincingly as a graph with branching and a diamond shape can.
- **The test proves blast-radius equivalence by mapping both results' ids back to names and comparing**, not by comparing raw ids (which can never match between source and clone by construction) or by only checking counts (which wouldn't catch a remap that swapped two services' positions while keeping the same counts). Comparing by name is the only way to ask "do these two graphs, built from completely different id spaces, actually mean the same thing" — and the test additionally pins the result to the exact known-correct Example 4 shape, not just "equal to itself."
- **The benchmark script was deliberately not committed to the repository.** It's a one-off measurement, not a permanent artifact — keeping it out of the codebase avoids a stray script importing production modules for no reason a future reader would need, consistent with this project's "don't leave debugging/exploration code behind" review standard (CLAUDE.md §14 Phase 5).

## How it is tested

**`backend/tests/integration/workspaces.clone.test.ts`** (new test this milestone, alongside the five M4-era clone tests that already covered authorization, basic id-remapping, ownership transfer, PERSONAL rejection, and re-cloning): `buildDiamondWorkspace` creates two domains and four services (`A`, `B`, `C`, `D`) with the exact edge set from Example 4 (`A→B`, `A→C`, `B→D`, `C→D`). After cloning via the real HTTP endpoint:
- **Isomorphism, part 1**: the clone has exactly 2 domains, 4 services, 4 dependencies, and none of the cloned services' ids match any source service's id.
- **Isomorphism, part 2**: mapping the cloned dependencies' ids back to names and sorting gives exactly `["A->B", "A->C", "B->D", "C->D"]` — the same edges, under new ids.
- **Blast-radius equivalence**: `computeBlastRadius` is run once against the source's own ids (root `D`) and once against the clone's own ids (root `D`'s clone), and both results are mapped back to names via a `toNamedResult` helper before comparison. The two name-mapped results are asserted equal to each other, *and* separately pinned to the known-correct shape (`B`/`C` at hop 1, `A` at hop 2 via `B`) — proving not just "the clone is self-consistent" but "the clone means the same thing as the source."

**Full suite, this milestone**: lint 0 errors, typecheck clean, **28/28 unit** (unchanged — no graph/ or unit-level code touched), **131/131 integration** (130 pre-existing + 1 new), build clean.

## How to debug it

- **If a cloned dependency ever points at the wrong service**, check `serviceIdMap` construction first, not the `createMany` call — the map is built in the services-cloning loop, one step earlier, and a bug there (e.g., an id collision, or an entry never set because a service's domain wasn't found in `domainIdMap`) would silently produce a wrong-but-valid-looking edge in the dependencies step.
- **If `createMany` silently clones *fewer* dependencies than the source has**, check the `.filter()` step — it drops any edge whose `sourceId`/`targetId` didn't resolve in `serviceIdMap`, which happens if a source service somehow wasn't cloned (e.g., its domain was skipped). This mirrors the original per-row loop's `continue`, so the behavior is unchanged, just restructured.
- **If you need to re-run the benchmark yourself**: write a short script that imports `./src/config/prisma` and `./tests/helpers/resetDb`'s `resetDb()` (which refuses to run against anything but `spidr_test`), time `prisma.<model>.create` in a loop vs. `createMany`, and always clean up afterward by calling `resetDb()` again — don't leave benchmark data in the test database for the next real test run to trip over.
- **If the isomorphism test's blast-radius comparison fails**, check whether it's the *named* comparison or the *pinned* comparison that failed — a named-comparison failure means the clone and source disagree with each other (a real remap bug); a pinned-comparison failure on the *source* side would mean something is wrong with the test's own fixture, not the clone logic.

## Interview questions with model answers

1. **"Why can't workspace cloning just use `createMany` for domains and services the same way it now does for dependencies?"** Because domains and services are *referenced by* the next step (services need their domain's new id; dependencies need both services' new ids), and the only way to get a newly-inserted row's id back is for the insert itself to return it — which `create` does and `createMany` does not, on MySQL. Dependencies are the last step with nothing referencing them afterward, so they're the only one of the three where this constraint doesn't apply.
2. **"How would you clone domains/services with `createMany` if you absolutely had to?"** Insert all the new rows with `createMany`, then `findMany` the newly-created rows back by `workspaceId`, and match each one to its source counterpart by name — which works correctly only because `uq_domain_workspace_name`/`uq_service_workspace_name` guarantee names are unique within a single workspace, so name is a safe join key here specifically.
3. **"Walk through exactly how you verified the id-remapping transaction doesn't silently point an edge at the wrong node."** Built a two-domain, four-service diamond graph with a known-correct blast-radius result (Example 4 from the graph spec), cloned it through the real endpoint, then ran `computeBlastRadius` independently against the source's ids and the clone's ids, mapped both results back to service *names*, and asserted they're identical to each other and to the pinned, independently-known-correct shape. If the remap had swapped any edge's endpoint, the clone's name-mapped result would disagree with the source's, even though both would still "look like" valid output.
4. **"When is premature optimization actually premature, and how did you decide this operation needed (or didn't need) `createMany`?"** Premature optimization means changing code based on an assumption about performance instead of a measurement — the fix here was decided only after running a real benchmark against the real database at the scale the roadmap specified (~200 services / 400 dependencies), not from "sequential loops are slow" as a general rule. The measurement showed two different answers for two superficially similar loops (domains/services vs. dependencies), which is exactly why measuring mattered more than applying one blanket rule to both.
5. **"Why does the test compare blast-radius results by mapping ids to names instead of comparing the raw results directly?"** Because the source and the clone deliberately have completely different, non-overlapping id spaces — a raw `toEqual` between `{ serviceId: 7, hopDepth: 1 }` and `{ serviceId: 203, hopDepth: 1 }` would always fail even when the clone is perfectly correct, since "7" and "203" refer to the same conceptual service under different ids. Mapping both back to names (which the clone operation deliberately preserves) is what lets the comparison ask the right question: "do these mean the same thing," not "are these the same numbers."
6. **"Why is the benchmark script not part of the repository?"** It's a one-time measurement used to make a documented engineering decision, not a feature or a reusable tool — keeping it out of the codebase avoids a dead script that imports production modules, has no test coverage of its own, and would otherwise sit in the repo answering a question that's already been answered and recorded here.

## Known limitations / deferred items

- The benchmark measured one scale (~200/400) on one machine against a local Docker MySQL container — it's a real, recorded data point for the decision made here, not a guaranteed number across all environments. If the project's realistic workspace sizes ever grow meaningfully past this, the domains/services step is the one to re-measure first, since it's the one still using sequential `create`.
- No frontend changes were needed or made this milestone — M8 is backend-only per the roadmap (the clone endpoint and its authorization already existed from M4; no UI currently triggers it, which is a pre-existing, documented limitation from M6, not new here).
