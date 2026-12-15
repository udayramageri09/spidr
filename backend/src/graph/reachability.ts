import { buildForwardAdjacency } from "./adjacency";
import type { DependencyEdge, ServiceId } from "./types";

// Forward-transitive reachability (10-analysis-spec.md §3.1): every service
// that any of the given roots depends on, directly or transitively, plus the
// roots themselves. This is the candidate universe for root-cause inference
// -- a candidate can only ever achieve nonzero coverage of an observed
// failure if that failure is forward-reachable from the candidate
// (equivalently, the candidate is inside the failure's own blast radius), so
// anything outside this set structurally cannot explain anything and is
// never worth ranking.
//
// Deliberately walks buildForwardAdjacency, the literal, unreversed edge
// direction -- the opposite of computeBlastRadius's reverse adjacency -- for
// the same reason the path finder does (10-analysis-spec.md §8): this is
// "what does the root depend on," not "who is impacted by the root failing."
export function findForwardReachableSet(edges: DependencyEdge[], rootIds: ServiceId[]): ServiceId[] {
  const forward = buildForwardAdjacency(edges);

  const visited = new Set<ServiceId>(rootIds);
  const queue: ServiceId[] = [...rootIds];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++]!;
    for (const dependency of forward.get(current) ?? []) {
      if (visited.has(dependency)) continue;
      visited.add(dependency);
      queue.push(dependency);
    }
  }

  return [...visited];
}
