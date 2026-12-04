import { buildReverseAdjacency } from "./adjacency";
import type { AffectedService, BlastRadiusResult, DependencyEdge, ImpactPath, ServiceId } from "./types";

// BFS, not DFS, by deliberate choice (05-graph-algorithm-spec.md §4): BFS
// visiting order guarantees the first time a node is reached is via a
// shortest path from the root, which gives hopDepth and paths their correct
// meaning for free, without extra bookkeeping a DFS would need.
export function computeBlastRadius(edges: DependencyEdge[], rootId: ServiceId): BlastRadiusResult {
  const reverse = buildReverseAdjacency(edges);

  const visited = new Set<ServiceId>([rootId]);
  const hopDepth = new Map<ServiceId, number>([[rootId, 0]]);
  const parent = new Map<ServiceId, ServiceId>();
  const queue: ServiceId[] = [rootId];
  // An index pointer instead of queue.shift(): shift() is O(n) per call in
  // JS engines (it re-indexes every remaining element), which would make
  // this BFS O(V^2) overall instead of O(V+E); advancing `head` is O(1).
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++]!; // head < queue.length just above guarantees this is defined
    const dependents = reverse.get(current) ?? [];
    for (const dependent of dependents) {
      if (visited.has(dependent)) {
        // Already reached via an equal-or-shorter path. This single check is
        // what makes cycles safe (a cycle just means a node's own dependents
        // loop back to something already visited -- the loop simply stops)
        // and what makes "multiple paths to the same service" correct (the
        // service is recorded once, at its shortest hop depth, not revisited
        // or double-counted). No special-case code is needed for either case.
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
    if (serviceId === rootId) continue; // root is excluded from "affected" -- see spec §5
    affected.push({ serviceId, hopDepth: hopDepth.get(serviceId)! });
    paths.push({ serviceId, path: reconstructPath(rootId, serviceId, parent) });
  }

  return { rootId, affected, paths };
}

function reconstructPath(rootId: ServiceId, targetId: ServiceId, parent: Map<ServiceId, ServiceId>): ServiceId[] {
  const path: ServiceId[] = [targetId];
  let current = targetId;
  while (current !== rootId) {
    current = parent.get(current)!;
    path.push(current);
  }
  return path.reverse();
}
