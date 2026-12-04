# Blast-Radius Analysis: the graph/ Module and the Impact-Report Endpoint

Status: implemented and verified
Milestone: M7 · Key files: `backend/src/graph/{types,adjacency,traverse,index}.ts`, `backend/src/modules/impact-analysis/{routes,controller,service,validators}.ts`, `backend/tests/unit/graph.computeBlastRadius.test.ts`, `backend/tests/integration/impactAnalysis.test.ts`, `backend/eslint.config.ts`, `frontend/src/components/graph/buildFlowGraph.ts`, `frontend/src/pages/WorkspacePage.tsx`

This is the deepest learning note in the project so far, by design: CLAUDE.md §7 and the roadmap both single out this traversal as the single most important piece of engineering in SPIDR, and the original project's confirmed, most consequential bug lives exactly here.

## Problem it solves

A dependency graph answers "what does X need to run" naturally — that's how you'd draw it on a whiteboard, and it's how the UI's arrows already point (M6). But the actual product question SPIDR exists to answer is the opposite one: **"if X fails, what breaks?"** Those are not the same graph walked in the same direction, and conflating them is exactly the bug the original source audit found (`docs/ORIGINAL_SOURCE_AUDIT.md` §7): its blast-radius feature almost certainly walked the dependency graph **forward** — from the failing service toward the things *it* depends on — which answers "what does this service need," not "what needs this service." A feature that silently answers the wrong question is worse than one that doesn't exist, because it looks correct in a demo (it returns *some* services) while being backwards in every case that matters.

Without a module that gets this right, independently verified against hand-traced examples, SPIDR's headline feature — the thing that justifies drawing the graph at all — would be decorative.

## How it works (request / data / control flow)

1. A client calls `POST /api/workspaces/:id/impact-report { rootServiceId }`.
2. `requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"], req => req.params.id)` runs first, exactly like every other workspace-scoped route — this endpoint has no bespoke authorization logic at all, it reuses M3's primitive unchanged.
3. `impact-analysis/controller.ts` validates the body with zod (`rootServiceId` must be a positive integer) and calls `impact-analysis/service.ts`.
4. The service function does four things, in order:
   - Loads the root service, every service in the workspace, every domain in the workspace, and every dependency edge in the workspace — four queries, run concurrently via `Promise.all` (the same pattern `workspaces/service.ts`'s `getWorkspaceGraph` already uses).
   - Rejects with 404 if the root service doesn't exist or belongs to a different workspace than the one the caller was just authorized against — the same "never confirm existence across a workspace boundary" rule `dependencies/service.ts` already applies.
   - Maps the raw `{ sourceId, targetId }` rows into the graph module's `DependencyEdge[]` shape and calls **`computeBlastRadius(edges, rootServiceId)`** — a plain function call, no database, no HTTP, nothing Express-shaped crosses into `graph/` at all.
   - Maps the pure result back into the rich `ImpactReport` shape the API contract promises: service/domain names attached, percentages computed, severity derived.
5. The controller sends `200 { data: ImpactReport }` — not 201, deliberately (decision B9): nothing was created, this is a stateless read-shaped computation that happens to be a `POST` only because it takes a body.
6. On the frontend, `WorkspacePage` lets the user pick a service from a `<select>`, calls the same endpoint, and passes the result into `GraphCanvas` as an `impact` prop that `buildFlowGraph` uses to recolor nodes — the root in red, each affected node shaded by `hopDepth`, everything else dimmed.

## Key code walkthrough

### The convention, stated once and enforced by data, not by comments

`Dependency.sourceId` is the service that **depends on** `targetId` (`A → B` means "A depends on B"). If `B` fails, `A` is at risk. So "what's impacted if B fails" means: starting at `B`, find everything that **points at** `B`, then everything that points at *those*, and so on. That's a walk against the direction the arrows are drawn — a **reverse** traversal.

### `adjacency.ts` — the one-line fix for the original's bug

```ts
export function buildReverseAdjacency(edges: DependencyEdge[]): Map<ServiceId, ServiceId[]> {
  const reverse = new Map<ServiceId, ServiceId[]>();
  for (const { source, target } of edges) {
    if (!reverse.has(target)) reverse.set(target, []);
    reverse.get(target)!.push(source);
  }
  return reverse;
}
```

Read this function by its *index*, not its loop body: `reverse.get(X)` answers "who depends on X" — i.e., who is a `source` of an edge where `X` is the `target`. The original's bug (per the audit) was almost certainly building `graph.get(source).push(target)` instead — indexed by "what do I depend on," which answers a completely different question. The fix isn't a smarter algorithm; it's indexing the same edge list by its *other* field.

### `traverse.ts` — BFS, and why not DFS

```ts
const visited = new Set<ServiceId>([rootId]);
const hopDepth = new Map<ServiceId, number>([[rootId, 0]]);
const parent = new Map<ServiceId, ServiceId>();
const queue: ServiceId[] = [rootId];
let head = 0;

while (head < queue.length) {
  const current = queue[head++];
  for (const dependent of reverse.get(current) ?? []) {
    if (visited.has(dependent)) continue;
    visited.add(dependent);
    hopDepth.set(dependent, hopDepth.get(current)! + 1);
    parent.set(dependent, current);
    queue.push(dependent);
  }
}
```

The queue is drained with an index pointer (`head`) instead of `Array.prototype.shift()` -- `shift()` is O(n) per call in JS engines (every remaining element has to be re-indexed down by one), which would silently turn this BFS into O(V^2) overall on a large graph; advancing `head` is O(1), preserving the real O(V+E) bound.

BFS processes the queue in the order nodes were discovered — which means **the first time any node is reached, it was reached by the shortest possible path from the root.** That single property is what makes `hopDepth` and `path` correct *for free*: `hopDepth.set(dependent, hopDepth.get(current)! + 1)` only ever runs once per node (the `visited.has` guard blocks every later attempt), so the depth recorded is always the depth of the *first* route found, which BFS guarantees is the shortest one.

A DFS can be forced to track the same thing, but only by abandoning DFS's natural recursion: it would need to keep searching after finding *a* path, compare candidate depths, and potentially revisit a node if a shorter path is found later via a different branch — exactly the bookkeeping BFS gives away for nothing, because of the order its queue visits nodes in. This is a textbook example of picking a traversal strategy because of a property of its *visit order*, not because of style preference.

### One `visited` Set, two unrelated-looking guarantees

The single line `if (visited.has(dependent)) continue;` is simultaneously:
- **The cycle guard.** In Example 3's cycle (`A→B→C→A`, root `A`), the BFS reaches `C`, then `B`, and `B`'s own reverse-neighbor is `A` — but `A` is already in `visited` (it was seeded there at initialization, since the root trivially "depends on" nothing extra to reach itself). The walk simply stops; nothing special had to be written for cycles specifically.
- **The no-double-count guard.** In Example 4's diamond (`A→B→D`, `A→C→D`, root `D`), `A` is reachable via both `B` and `C`. BFS visits `B` and `C` first (both one hop from `D`), then tries to reach `A` from *both* — the first one to get there (`B`, since it was enqueued first) wins and marks `A` visited; the second attempt (`C`'s turn) finds `A` already visited and skips it. `A` is recorded exactly once, at the correct (shortest) depth, via the path that actually found it first.

These read like two different problems — "don't loop forever" and "don't count twice" — solved by exactly the same three words of code. Being able to explain *why one guard solves both* is one of the strongest signals in an interview about this feature, because it shows you understand the mechanism, not just the result.

### `reconstructPath` — walking parent pointers backward, then reversing

```ts
function reconstructPath(rootId, targetId, parent) {
  const path: ServiceId[] = [targetId];
  let current = targetId;
  while (current !== rootId) {
    current = parent.get(current)!;
    path.push(current);
  }
  return path.reverse();
}
```

`parent` only ever records *one* predecessor per node (the one that first discovered it, per the BFS guarantee above), so there is only ever one path to reconstruct, and it's always the shortest one found. The function walks from the target back to the root (the only direction the `parent` map supports), then reverses once at the end to present it root-to-target, matching how a human reads "C fails, which breaks B, which breaks A" left to right.

### `graph/` is a sealed module, enforced by a lint rule, not just a comment

`eslint.config.ts` adds a block scoped to `src/graph/**/*.ts` with `no-restricted-imports`: any `../*` import (anything that escapes the directory) or a direct import of `express`/`@prisma/client` is a lint **error**, not a warning. This exists because the module's testability guarantee — "every worked example is a plain function call, no database, no HTTP" — is only actually true if nothing inside `graph/` can reach outside it. A comment saying "don't import Prisma here" can be forgotten; a lint rule that fails CI cannot.

### `impact-analysis/service.ts` — the seam between the pure module and real data

This file is the entire reason `graph/` doesn't need to know about Prisma: it loads rows, converts `{ sourceId, targetId }` into `{ source, target }` (a one-line `.map`), calls `computeBlastRadius`, and converts the result back into named, percentage-bearing API shapes. If the data source ever changed (a different ORM, a cache, a test fixture), only this file would need to change — `graph/` would be untouched, because it never knew where the edges came from in the first place.

### Severity (decision B8) depends on one metric only

```ts
function severityFor(serviceImpactPercentage: number): Severity {
  if (serviceImpactPercentage >= 60) return "CRITICAL";
  if (serviceImpactPercentage >= 30) return "HIGH";
  if (serviceImpactPercentage >= 10) return "MEDIUM";
  return "LOW";
}
```

`domainImpactPercentage` is returned for display but never feeds severity — B8 defines the thresholds purely in terms of `serviceImpactPercentage = affected / (total - 1) × 100`. The `total - 1` excludes the root itself from the denominator (a service can't be "impacted by its own failure" in a way that counts against it), which also means a workspace with exactly one service divides by zero unless guarded — handled by `totalServices <= 1 ? 0 : ...`, which also happens to satisfy B8's explicit rule that a single-service workspace is always `LOW` (0% is always below every threshold, so no separate branch for "severity" itself was needed, only for avoiding the division).

## Decisions and trade-offs

- **Only one path per affected service, not all of them.** CLAUDE.md §7 asks for "meaningful dependency paths," not an exhaustive enumeration — in a dense graph, the number of distinct paths between two nodes can grow combinatorially, while the number of *shortest* paths BFS naturally finds is bounded by the number of nodes. This is a documented scope boundary (`05-graph-algorithm-spec.md` §5), not an oversight.
- **Self-dependency and duplicate-edge rejection happen at creation time (`dependencies/service.ts`), not inside `graph/`.** The traversal module is still provably *correct* on degenerate input as a defense-in-depth property (a self-loop is a no-op because the root is already visited; a duplicate edge's second occurrence always finds its target already visited) — proven by the Example 6 tests, not merely assumed.
- **The dependency query in `impact-analysis/service.ts` has an explicit `orderBy: { id: "asc" }`.** The spec's tie-break rule (§5: ties are broken by "whichever path BFS visits first," deterministic given a fixed input order but not canonical) only actually holds across repeated runs if the edge list fed into `computeBlastRadius` is itself in a stable order every time -- MySQL makes no row-order guarantee for a query with no `ORDER BY`, even though it often happens to return rows in insertion order in practice.
- **The impact-report endpoint reuses `requireWorkspaceRole` unchanged**, with no new authorization primitive. Unlike M6's dependency creation (which needed a genuine two-domain OR that no existing primitive expressed), "can this caller see this workspace's impact report" is exactly the same question `/:id/graph` already answers, so no new middleware was justified.
- **200 OK, not 04-api-contracts.md §6's literal 201 (decision B9).** A `POST` body was the natural way to pass `rootServiceId`, but nothing is created or persisted — the response code reflects what actually happened server-side, not the HTTP verb used to ask for it.
- **The frontend's highlight is computed entirely in `buildFlowGraph`, not `GraphCanvas`.** Exactly like M6's layout/rendering split, the *data* for "what color should this node be" is a pure function of `(nodeId, impact)` with no React Flow types involved; `GraphCanvas` only forwards the `impact` prop through. This keeps the coloring logic unit-testable without rendering anything.

## How it is tested

**`backend/tests/unit/graph.computeBlastRadius.test.ts` (9 tests, no database, no HTTP)** — this is the project's single most important test file, by CLAUDE.md's own framing. It is a literal transcription of every one of `05-graph-algorithm-spec.md` §7's six worked examples, asserting the *exact* expected JSON for each (not an approximation): linear chain, branching (proves siblings aren't falsely flagged), cycle (proves termination), multiple paths (proves no double-count, and specifically that the winning path is `D→B→A`, not `D→C→A`, matching the queue-order tie-break the spec documents), disconnected service, and three degenerate-input variants (empty graph, self-loop, duplicate edge). A tenth test builds a naive **forward** adjacency inline and runs the same BFS shape over it, proving it returns an empty result for a case where the correct (reverse) answer is non-empty — a direct, executable regression guard against the original project's exact confirmed bug, not just a comment describing it.

**`backend/tests/integration/impactAnalysis.test.ts` (7 tests, real database, real HTTP)** — the headline test builds the branching example's graph with real `Service`/`Domain`/`Dependency` rows spread across the fixture's two domains, calls the real endpoint, and asserts the *entire* response body against the hand-computed correct answer: exact `affectedServices` with hop depths, exact `paths`, both domains present in `affectedDomains`, and `severity: "CRITICAL"` falling out of a 66.7% `serviceImpactPercentage`. Separate tests cover the single-service/`LOW`-severity edge case, a non-owner role succeeding (proving the endpoint isn't accidentally owner-only), a non-member's 404, a nonexistent workspace's 404, a cross-workspace `rootServiceId`'s 404 (never confirming the foreign service's existence), and a missing `rootServiceId`'s 400.

**Frontend (`GraphCanvas.test.tsx`, 4 new tests; `WorkspacePage.test.tsx`, 2 new tests)** — `buildFlowGraph` is tested directly for its coloring rules (no report → neutral style; root → red; hop 1 → the darkest shade; hop 2 → a visibly different, lighter shade; an unaffected node → dimmed), continuing M6's established pattern of testing the pure data-transformation function rather than rendered DOM. `WorkspacePage` is tested with the API module mocked (`vi.mock("../api/workspaces")`) — the user selects a service, clicks "Generate impact report," and the severity badge and affected-count text appear; a second test confirms a rejected request surfaces its error message via the existing `getApiErrorMessage` helper.

**Full suite, this milestone:** backend lint 0 errors, typecheck clean, **28/28 unit** (19 pre-existing + 9 new), **130/130 integration** (123 pre-existing + 7 new), build clean. Frontend lint 0 errors (the one pre-existing, documented `set-state-in-effect` warning on `WorkspacePage.tsx`, unrelated to this change), typecheck clean, **10/10 component tests** (5 pre-existing + 3 `buildFlowGraph` coloring tests + 2 `WorkspacePage` flow tests), build clean (521 kB bundle, the same pre-existing warning from M6, deferred to M9).

## How to debug it

- **Trace Example 3 (the cycle) on paper before trusting a breakpoint.** Write out `visited`, `queue`, and `hopDepth` after each iteration by hand; if your trace doesn't match the test's expected output, that's the thing to resolve, not a debugger step you skipped.
- **Set a breakpoint inside `while (queue.length > 0)` in `traverse.ts` and step through the Example 4 test (multiple paths) live.** Watch `A` get added to `visited` exactly once, during `B`'s turn, and watch the later attempt from `C`'s turn hit the `continue` and do nothing — this is the fastest way to *see* the dedup mechanism instead of just reading about it.
- **If a result's `hopDepth` or `path` looks right but `affected` is missing an expected service entirely**, check `buildReverseAdjacency` first, not the BFS loop — a service missing from the result almost always means the edge list it was built from didn't include an edge you expected (e.g., a cross-workspace dependency silently excluded by the `workspaceId` filter in `impact-analysis/service.ts`'s query), not a traversal bug.
- **If the impact-report endpoint 404s unexpectedly**, check whether `rootServiceId` actually belongs to the workspace in the URL — this mirrors the same cross-workspace check `dependencies/service.ts` already uses, and the same debugging instinct applies: a 404 here almost never means "the service doesn't exist," it means "not within this scope."
- **If `eslint` reports a `no-restricted-imports` error inside `graph/`**, that's the rule working as intended, not a false positive to suppress — it means something (often a type import for convenience) tried to reach outside the directory; move the conversion logic into `impact-analysis/service.ts` instead of relaxing the rule.
- **On the frontend, if nodes don't recolor after generating a report**, check `GraphCanvas`'s `useMemo` dependency array first — `impact` has to be listed alongside `nodes`/`edges`, or React Flow will keep rendering the stale, memoized flow graph from before the report existed.

## Interview questions with model answers

1. **"Explain, precisely, why the original project's blast-radius feature almost certainly returned the wrong answer, using the schema's own field names."** `Dependency.sourceId` depends on `Dependency.targetId`. "What's impacted if X fails" means "who depends on X" — i.e., who has an edge where X is the `targetId`. The original very likely built its adjacency map keyed by `sourceId` (`graph.get(sourceId).push(targetId)`) and then traversed outward from the failing service using that map, which answers "what does X depend on," not "what depends on X." The fix isn't a smarter algorithm, it's building the adjacency map indexed by the *other* column.
2. **"What is the time and space complexity, and when does the space complexity for `paths` degrade?"** Time is O(V+E): building the reverse map is one pass over all edges, and the BFS visits each node once (the `visited` guard) while iterating each node's reverse-adjacency list once, which sums to E across the whole traversal. Space is O(V+E) in the typical case (`visited`/`hopDepth`/`parent` each hold at most V entries; the reverse map holds E entries), but path *storage* specifically degrades toward O(V²) in the pathological case of a dense graph where every node's reconstructed path is close to V long — for the sparse, tree-like dependency graphs this tool targets in practice, that worst case doesn't bite.
3. **"How does this algorithm avoid infinite loops on a cycle, and how does it avoid double-counting a node reachable by two paths — are these the same mechanism?"** Yes, the exact same one: the `visited` Set. A cycle means a node's own dependents eventually loop back to something already visited (often the root itself); `continue` on that check stops the loop without any cycle-specific code. A diamond/multi-path case means two different nodes both have the same dependent; whichever reaches it first marks it visited, so the second attempt hits the identical `continue` and is simply never counted again. One guard, two apparently different correctness properties.
4. **"Why BFS instead of DFS, specifically?"** Because BFS's visit order guarantees the first time any node is reached is via a shortest path from the root — which is exactly what `hopDepth` needs to mean "directly impacted" at depth 1, "impacted via one intermediary" at depth 2, and so on. A DFS can be adapted to track minimum depth too, but only by tracking candidate depths across multiple visits and potentially revising them, which is strictly more bookkeeping than BFS's queue order gives away for free.
5. **"Why does `graph/` have an ESLint rule forbidding imports from outside the directory, when a comment could say the same thing?"** Because the whole point of extracting this module is that its correctness can be verified with nothing but plain function calls — no database, no HTTP server, no mocks. A comment can be ignored or forgotten during a future refactor; a lint rule that fails CI the moment someone imports `@prisma/client` into `graph/` enforces the boundary structurally, the same reason the project uses TypeScript's type system instead of only JSDoc comments for type safety.
6. **"Walk me through what happens, step by step, if `rootServiceId` belongs to a different workspace than the one in the URL."** `requireWorkspaceRole` has already confirmed the *caller* is a member of the workspace in the URL — but it never looked at `rootServiceId` at all, because that's a request-body field, not something middleware resolves generically. `impact-analysis/service.ts` loads the root service and explicitly checks `rootService.workspaceId !== workspaceId`; if that's true (or the service doesn't exist at all), it throws the same `NotFoundError` used everywhere else a resource might belong to a different workspace — so a caller can't use this field to probe whether a service id exists anywhere in the system, only within the workspace they're already authorized for.
7. **"Why does severity only depend on `serviceImpactPercentage`, when the response also returns `domainImpactPercentage`?"** Because decision B8 defines the thresholds purely in terms of the service-level metric; `domainImpactPercentage` is informational context for a human reading the report ("this affects 2 of 5 domains"), not an input to an automated severity classification. Mixing two percentages into one threshold calculation (e.g., requiring both to cross a bound) would need its own explicit, documented rule — not assumed silently.
8. **"What would you change if a future requirement needed the blast radius of *multiple* simultaneous failures (e.g., 'if both A and B fail')?"** `computeBlastRadius` takes a single `rootId` because BFS needs exactly one starting point to make `hopDepth` mean "hops from the root" unambiguously. A multi-root version would seed `visited`/`hopDepth`/`queue` with *all* the roots at hop 0 simultaneously (a standard "multi-source BFS") rather than running the single-root version once per root and merging results — merging separately would lose the "shortest distance from *any* failing service" semantic and instead give "shortest distance from whichever root happened to be checked first."

## Known limitations / deferred items

- `domainImpactPercentage`'s denominator is every domain in the workspace (via `prisma.domain.count`), not just domains that contain at least one service — a workspace with an empty domain would slightly understate the percentage of *populated* domains affected. Not corrected now since B8 doesn't specify this edge case and it doesn't affect severity.
- The frontend's impact panel shows severity and counts but not the `paths` field yet (the exact route from the root to each affected service) — the data is already in the API response and available for a future "show me why" expansion; this milestone's scope was selecting a service, generating a report, and highlighting by `hopDepth`, per the brief.
- No UI exists yet for seeing a report's `affectedDomains` list by name, only the count — consistent with this milestone's deliberately minimal frontend scope (M9 is where this project's design system and richer displays get applied).
