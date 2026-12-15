import { buildReverseAdjacency } from "./adjacency";
import type { AffectedService, ImpactPath, MultiSourceBlastRadiusResult, ServiceId } from "./types";

// Multi-source BFS (10-analysis-spec.md §2): the same reverse-adjacency BFS
// as computeBlastRadius, but seeded with every rootId at hop depth 0
// simultaneously instead of a single root. hopDepth therefore means "shortest
// distance to ANY failing root," which is exactly what "if these N services
// fail at once, who's affected" needs -- a service transitively downstream of
// two different roots is only ever recorded once, at its shortest distance to
// whichever root is nearest.
export function computeMultiSourceBlastRadius(
  edges: { source: ServiceId; target: ServiceId }[],
  rootIds: ServiceId[],
): MultiSourceBlastRadiusResult {
  const reverse = buildReverseAdjacency(edges);
  const rootSet = new Set(rootIds);

  const visited = new Set<ServiceId>(rootIds);
  const hopDepth = new Map<ServiceId, number>();
  const parent = new Map<ServiceId, ServiceId>();
  const queue: ServiceId[] = [];
  // Seeding order matters only for the tie-break below (same deliberate,
  // non-canonical tie-break as computeBlastRadius's own §5): roots earlier in
  // rootIds are enqueued, and therefore have their dependents explored,
  // first.
  for (const root of rootIds) {
    hopDepth.set(root, 0);
    queue.push(root);
  }

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++]!;
    for (const dependent of reverse.get(current) ?? []) {
      if (visited.has(dependent)) continue;
      visited.add(dependent);
      hopDepth.set(dependent, hopDepth.get(current)! + 1);
      parent.set(dependent, current);
      queue.push(dependent);
    }
  }

  const affected: AffectedService[] = [];
  const paths: ImpactPath[] = [];
  for (const serviceId of visited) {
    if (rootSet.has(serviceId)) continue; // no root is ever its own "affected" entry
    affected.push({ serviceId, hopDepth: hopDepth.get(serviceId)! });
    paths.push({ serviceId, path: reconstructMultiSourcePath(serviceId, rootSet, parent) });
  }

  return { rootIds, affected, paths };
}

// Walks parent pointers back from serviceId until it reaches ANY root (not a
// single fixed one), then reverses -- the path always starts at whichever
// root actually reached this service first in the BFS.
function reconstructMultiSourcePath(serviceId: ServiceId, rootSet: Set<ServiceId>, parent: Map<ServiceId, ServiceId>): ServiceId[] {
  const path: ServiceId[] = [serviceId];
  let current = serviceId;
  while (!rootSet.has(current)) {
    current = parent.get(current)!;
    path.push(current);
  }
  return path.reverse();
}
