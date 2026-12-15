import { buildForwardAdjacency } from "./adjacency";
import type { DependencyEdge, ServiceId, StronglyConnectedComponent } from "./types";

// Tarjan's strongly-connected-components algorithm (10-analysis-spec.md §4),
// run over the literal forward dependency edges (A->B means A depends on
// B) -- SCC membership is direction-invariant (reversing every edge in a
// graph never changes which nodes share a cycle), so forward vs. reverse
// adjacency would give the identical partition; forward is used here simply
// because it's the graph's own natural representation.
//
// A single DFS pass, O(V+E): every node gets an `index` (DFS visit order) and
// a `lowlink` (the lowest index reachable from it, including via back-edges
// to an ancestor still on the stack). A node is the ROOT of its SCC exactly
// when lowlink === index -- at that point every node pushed onto the stack
// since it was first visited belongs to the same component and is popped off.
//
// `serviceIds` must be passed explicitly (not inferred from `edges`) so that
// a service with zero dependency edges at all still gets its own,
// correctly-reported singleton component -- the same "disconnected service is
// not an error" principle 05-graph-algorithm-spec.md §7 Example 5 established
// for blast-radius analysis.
export function findStronglyConnectedComponents(
  serviceIds: ServiceId[],
  edges: DependencyEdge[],
): StronglyConnectedComponent[] {
  const forward = buildForwardAdjacency(edges);
  const selfEdges = new Set(edges.filter((e) => e.source === e.target).map((e) => e.source));

  let nextIndex = 0;
  const indices = new Map<ServiceId, number>();
  const lowlink = new Map<ServiceId, number>();
  const onStack = new Set<ServiceId>();
  const stack: ServiceId[] = [];
  const components: StronglyConnectedComponent[] = [];

  // Recursive by design, for clarity: this project's realistic scale (up to
  // ~1,000 services, 10-analysis-spec.md §9) keeps the deepest possible
  // recursion (a single unbranched chain) well within Node's default call
  // stack. An iterative, explicit-stack rewrite would be the correct next
  // step if a future workspace's longest chain ever approached that limit --
  // flagged as a scope boundary, not an oversight.
  function strongConnect(v: ServiceId): void {
    indices.set(v, nextIndex);
    lowlink.set(v, nextIndex);
    nextIndex++;
    stack.push(v);
    onStack.add(v);

    for (const w of forward.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const members: ServiceId[] = [];
      let w: ServiceId;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        members.push(w);
      } while (w !== v);
      components.push({ members, isCycle: members.length > 1 || selfEdges.has(members[0]!) });
    }
  }

  for (const id of serviceIds) {
    if (!indices.has(id)) strongConnect(id);
  }
  return components;
}
