# SPIDR — Graph Algorithm Specification (Phase 2.F)

This is the authoritative specification for the one component CLAUDE.md §7 and §1 single out as the most important piece of engineering in the project. Nothing here is implemented yet — this document is what the eventual `backend/src/graph/` module (per `02-system-architecture.md` §2/§6) must satisfy, including its test suite's expected outputs.

---

## 1. The Convention (Decision #8, restated precisely)

**`A → B` means service A depends on service B.** In the database, this is stored as a `Dependency` row with `sourceId = A`, `targetId = B` (`03-database-design.md` §3). If `B` fails, `A` is potentially impacted — directly, because `A` relies on `B`; transitively, because anything that relies on `A` is then also at risk, and so on.

**Blast-radius analysis therefore answers: "if this service fails, what depends on it, directly or transitively?"** This requires traversing the dependency graph in **reverse** — starting at the failing service and walking backward along every edge that points *at* it, then backward again from each of those, and so on.

This corrects the original project's implementation, which the audit found very likely traverses **forward** instead (Audit §7) — computing "what does this service depend on" rather than "what depends on this service." The evidence for the convention above (schema field naming, the UI's arrow rendering, and the UI's own "downstream impact" copy) is laid out in full in `docs/ORIGINAL_SOURCE_AUDIT.md` §7 and is not repeated here.

---

## 2. Data Structures

```ts
// graph/types.ts — zero imports from Prisma, Express, or any other backend module
type ServiceId = number;

interface DependencyEdge {
  source: ServiceId;   // the service that DEPENDS ON target
  target: ServiceId;   // the service being depended on
}

interface AffectedService {
  serviceId: ServiceId;
  hopDepth: number;      // 1 = directly impacted, 2 = impacted via one intermediary, etc.
}

interface ImpactPath {
  serviceId: ServiceId;
  path: ServiceId[];     // [rootId, ..., serviceId] — root-to-target, in traversal order
}

interface BlastRadiusResult {
  rootId: ServiceId;
  affected: AffectedService[];   // does NOT include rootId itself (see §5)
  paths: ImpactPath[];
}
```

## 3. Reverse Adjacency Construction

```ts
function buildReverseAdjacency(edges: DependencyEdge[]): Map<ServiceId, ServiceId[]> {
  const reverse = new Map<ServiceId, ServiceId[]>();
  for (const { source, target } of edges) {
    // target is depended on BY source, so from target's perspective, source is a dependent
    if (!reverse.has(target)) reverse.set(target, []);
    reverse.get(target)!.push(source);
  }
  return reverse;
}
```

This is the one-line conceptual fix for the original's bug: the original built `graph.get(source).push(target)` (forward) and traversed forward from the root; this builds `reverse.get(target).push(source)` and the traversal below walks it starting from the root, reaching every node that transitively depends on the root.

## 4. The Traversal Algorithm

**BFS, not DFS**, by deliberate choice: BFS visiting order guarantees that the **first** time a node is reached is via a **shortest** path from the root, which gives `hopDepth` and `paths` their natural, correct meaning ("directly impacted" = reached in 1 hop) without extra bookkeeping. A DFS can be made to track depth too, but would require tracking the *minimum* depth across multiple visits before a node's edges are explored, which BFS gives for free via its queue order. This is a specific, justified choice, not an arbitrary one.

```ts
function computeBlastRadius(edges: DependencyEdge[], rootId: ServiceId): BlastRadiusResult {
  const reverse = buildReverseAdjacency(edges);

  const visited = new Set<ServiceId>([rootId]);
  const hopDepth = new Map<ServiceId, number>([[rootId, 0]]);
  const parent = new Map<ServiceId, ServiceId>();
  const queue: ServiceId[] = [rootId];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const dependents = reverse.get(current) ?? [];
    for (const dependent of dependents) {
      if (visited.has(dependent)) {
        // Already reached via an equal-or-shorter path. This single check is what makes
        // cycles safe (a cycle just means a node's own dependents loop back to something
        // already visited — the loop simply stops) and what makes "multiple paths to the
        // same service" correct (the service is recorded once, at its shortest hop depth,
        // not revisited or double-counted). No special-case code is needed for either case.
        continue;
      }
      visited.add(dependent);
      hopDepth.set(dependent, hopDepth.get(current)! + 1);
      parent.set(dependent, current);
      queue.push(dependent);
    }
  }

  const affected: AffectedService[] = [];
  const paths: ImpactPath[] = [];

  for (const serviceId of visited) {
    if (serviceId === rootId) continue;   // root is excluded from "affected" — see §5
    affected.push({ serviceId, hopDepth: hopDepth.get(serviceId)! });
    paths.push({ serviceId, path: reconstructPath(rootId, serviceId, parent) });
  }

  return { rootId, affected, paths };
}

function reconstructPath(
  rootId: ServiceId,
  targetId: ServiceId,
  parent: Map<ServiceId, ServiceId>
): ServiceId[] {
  const path: ServiceId[] = [targetId];
  let current = targetId;
  while (current !== rootId) {
    current = parent.get(current)!;
    path.push(current);
  }
  return path.reverse();
}
```

## 5. Explicit Design Decisions

- **The root is never included in its own `affected` list.** A service's own failure isn't something it is "impacted by" — it's the premise of the analysis. This matches the original's behavior (its `visited` set also started with and implicitly excluded the root from "affected," Audit §7) and is kept deliberately, not by accident.
- **Ties between equally-short paths are broken by edge iteration order, not defined canonically.** If a service is reachable from the root via two paths of the same length, BFS records whichever one its adjacency list happens to visit first — deterministic given a fixed input order, but not a specific one the caller should rely on semantically (e.g. "the alphabetically first path"). If a future requirement needs a canonical tie-break (e.g. "prefer the path through the domain with fewer services"), that's an explicit addition to make then, not assumed now.
- **Only one path per affected service is returned, not all possible paths.** CLAUDE.md §7 asks for "meaningful dependency paths," not an exhaustive enumeration — and in a dense or heavily-interconnected graph, the number of distinct paths between two nodes can grow combinatorially. One shortest path is meaningful and bounded; all paths is not bounded and would need its own complexity analysis and a different data structure (e.g. a DAG of paths) if ever required. Flagged as a deliberate scope boundary.
- **Self-dependency and duplicate-edge rejection happen at creation time, not inside this module** (`04-api-contracts.md` §5, matching the original's correct behavior, Audit §7) — this module does not re-validate that. As defense in depth, it is still *correct* even if handed degenerate input: a self-loop edge (`source === target`) simply never changes the outcome (the root is already visited, so a self-edge is a no-op in the `visited.has` check), and a duplicate edge in the input array produces the exact same no-op the second time it's processed. No crash, no double-count, no special-case code required — this is a property of the algorithm, verified by Worked Example 6 below, not an assumption.

## 6. Complexity

**Time: O(V + E).** Building the reverse adjacency map is one pass over all `E` edges. The BFS visits each node at most once (`visited` guard) and, for each visited node, iterates its reverse-adjacency list once — across the whole traversal this is bounded by the total number of edges, `E`. Total: O(V + E), the standard bound for graph traversal, where `V` = services in the workspace and `E` = dependencies in the workspace.

**Space: O(V + E).** The reverse adjacency map holds every edge once (`O(E)`); `visited`, `hopDepth`, and `parent` each hold at most `V` entries (`O(V)`); the output (`affected`, `paths`) holds at most `V` entries, and each path is at most `V` long in the worst case (a single long chain), so `paths` is bounded by `O(V²)` only in the pathological case of a dense graph where every node's path is maximally long — in practice, for the sparse, tree-like dependency graphs this tool targets, total path storage is `O(V + E)`. This nuance (worst-case path storage vs. typical-case) is stated honestly rather than glossed over.

## 7. Worked Examples

All examples use the convention from §1: an edge `A→B` means **A depends on B**.

### Example 1 — Linear chain
**Edges:** `A→B`, `B→C` (A depends on B, B depends on C)
**Query:** blast radius if `C` fails
**Reverse adjacency:** `{ B: [A], C: [B] }`
**Expected result:**
```json
{
  "rootId": "C",
  "affected": [ { "serviceId": "B", "hopDepth": 1 }, { "serviceId": "A", "hopDepth": 2 } ],
  "paths": [ { "serviceId": "B", "path": ["C","B"] }, { "serviceId": "A", "path": ["C","B","A"] } ]
}
```
**Why**: B directly depends on C (1 hop); A depends on B, which depends on C, so A is transitively impacted (2 hops).

### Example 2 — Branching graph (confirms siblings are NOT falsely impacted)
**Edges:** `Payment→Database`, `Payment→Cache`, `Checkout→Payment`
**Query:** blast radius if `Database` fails
**Reverse adjacency:** `{ Database: [Payment], Cache: [Payment], Payment: [Checkout] }`
**Expected result:**
```json
{
  "rootId": "Database",
  "affected": [ { "serviceId": "Payment", "hopDepth": 1 }, { "serviceId": "Checkout", "hopDepth": 2 } ],
  "paths": [ { "serviceId": "Payment", "path": ["Database","Payment"] }, { "serviceId": "Checkout", "path": ["Database","Payment","Checkout"] } ]
}
```
**Why**: `Cache` is correctly **excluded** — it's a sibling dependency of `Payment`, not a dependent of `Database`. A naive forward traversal from `Database` (the original's bug, Audit §7) would never reach `Payment`/`Checkout` at all and would wrongly suggest `Database` failing has zero impact — the exact inversion this spec corrects.

### Example 3 — Cyclic graph (confirms no infinite loop)
**Edges:** `A→B`, `B→C`, `C→A` (a dependency cycle)
**Query:** blast radius if `A` fails
**Reverse adjacency:** `{ B: [A], C: [B], A: [C] }`
**Expected result:**
```json
{
  "rootId": "A",
  "affected": [ { "serviceId": "C", "hopDepth": 1 }, { "serviceId": "B", "hopDepth": 2 } ],
  "paths": [ { "serviceId": "C", "path": ["A","C"] }, { "serviceId": "B", "path": ["A","C","B"] } ]
}
```
**Why**: the BFS reaches `C` (hop 1), then `B` via `C` (hop 2); `B`'s own reverse-neighbor is `A`, which is already `visited` — the loop terminates there instead of cycling back through `A→C→B→A→C→...` forever. This is the direct, concrete demonstration of CLAUDE.md §7's "handle cyclic dependencies" requirement.

### Example 4 — Multiple paths to the same service (confirms no double-counting)
**Edges:** `A→B`, `A→C`, `B→D`, `C→D` (D is reachable from A via two different paths)
**Query:** blast radius if `D` fails
**Reverse adjacency:** `{ B: [A], C: [A], D: [B, C] }`
**Expected result:**
```json
{
  "rootId": "D",
  "affected": [
    { "serviceId": "B", "hopDepth": 1 },
    { "serviceId": "C", "hopDepth": 1 },
    { "serviceId": "A", "hopDepth": 2 }
  ],
  "paths": [
    { "serviceId": "B", "path": ["D","B"] },
    { "serviceId": "C", "path": ["D","C"] },
    { "serviceId": "A", "path": ["D","B","A"] }
  ]
}
```
**Why**: `A` is reachable from `D` via both `D→B→A` and `D→C→A`. BFS visits `B` and `C` at hop 1 (both direct dependents of `D`), then reaches `A` at hop 2 — the **first** time, via whichever of `B`/`C` is processed first in the queue (here, `B`, since it was pushed first). `A` is recorded exactly once, at hopDepth 2, with path `["D","B","A"]` — not twice, and not via the `C` path, demonstrating the tie-break rule from §5.

### Example 5 — Disconnected service (confirms no false positives)
**Edges:** none involving service `E`; `E` exists in the workspace but has no dependency edges at all
**Query:** blast radius if `E` fails
**Reverse adjacency:** `{}` has no entry for `E`, so `reverse.get(E)` returns `undefined`, treated as `[]`
**Expected result:**
```json
{ "rootId": "E", "affected": [], "paths": [] }
```
**Why**: nothing depends on `E`, so nothing is impacted by its failure — correctly an empty result, not an error.

### Example 6 — Empty graph / degenerate input (confirms robustness, not just the happy path)
**Input:** `edges = []` (a workspace with zero dependencies recorded at all, or `edges` containing only a self-loop `X→X` or a duplicate `A→B, A→B`)
**Expected result:** `{ rootId: X, affected: [], paths: [] }` in every one of these cases — a self-loop never causes `visited.has(X)` to be false a second time (it's already true from initialization), and a duplicate edge is processed twice but only ever finds its target already `visited` the second time, so the output is identical to having the edge once. No exception is thrown; no infinite loop occurs.

---

## 8. What This Replaces

Side-by-side with `docs/ORIGINAL_SOURCE_AUDIT.md` §7's description of the original: same visited-set cycle-safety property (kept), same O(V+E) complexity class (kept), but **reverse** instead of forward adjacency (the core fix), **extracted into a standalone, Prisma/Express-free module** instead of an inline closure (the structural fix, satisfying CLAUDE.md §7's independence requirement), and **hop depth and paths are now part of the output** instead of being computed internally and discarded (the fix for CLAUDE.md §6's "distinguish direct and transitive impacts" and "return meaningful dependency paths" requirements, which the original's response shape could not satisfy even though its traversal computed exactly this information, Audit §14).
