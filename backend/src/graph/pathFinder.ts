import { buildForwardAdjacency } from "./adjacency";
import type { DependencyEdge, ServiceId } from "./types";

// Path finder (10-analysis-spec.md §8) -- deliberately the LITERAL edge
// direction (A->B means A depends on B), NOT the reverse convention blast-
// radius analysis uses. This answers a different question: "if I follow the
// dependency arrows starting at `fromId`, how do I reach `toId`?" -- useful
// for "why does my checkout service indirectly depend on this legacy
// billing system?", which is the opposite framing from "what fails if this
// breaks." Mixing the two conventions up would silently give the right
// answer to the wrong question, which is exactly the class of bug
// 05-graph-algorithm-spec.md §1 exists to prevent -- so this is called out
// explicitly here too.
//
// Plain BFS (shortest path by hop count) over the forward adjacency, O(V+E).
// Returns null if toId is unreachable from fromId at all.
export function findPath(edges: DependencyEdge[], fromId: ServiceId, toId: ServiceId): ServiceId[] | null {
  if (fromId === toId) return [fromId];

  const forward = buildForwardAdjacency(edges);
  const visited = new Set<ServiceId>([fromId]);
  const parent = new Map<ServiceId, ServiceId>();
  const queue: ServiceId[] = [fromId];

  let head = 0;
  while (head < queue.length) {
    const current = queue[head++]!;
    for (const next of forward.get(current) ?? []) {
      if (visited.has(next)) continue;
      visited.add(next);
      parent.set(next, current);
      if (next === toId) {
        const path: ServiceId[] = [toId];
        let node = toId;
        while (node !== fromId) {
          node = parent.get(node)!;
          path.push(node);
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
