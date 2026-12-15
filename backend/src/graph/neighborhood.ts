import { buildUndirectedAdjacency } from "./adjacency";
import type { BoundedNeighborhood, DependencyEdge, ServiceId } from "./types";

// Bounded neighborhood ("focus mode" -- 10-analysis-spec.md §9): everything
// within `maxHops` of `centerId`, upstream OR downstream -- a focus view
// wants to show what a service depends on AND what depends on it, so
// traversal here is deliberately undirected, unlike every other algorithm in
// this module. Returns the INDUCED subgraph: every node within range, plus
// every original edge whose two endpoints are both within range (an edge
// where only one endpoint is in range is cut off at the boundary, not
// included dangling).
export function boundedNeighborhood(edges: DependencyEdge[], centerId: ServiceId, maxHops: number): BoundedNeighborhood {
  const undirected = buildUndirectedAdjacency(edges);
  const visited = new Set<ServiceId>([centerId]);
  let frontier = [centerId];

  for (let hop = 0; hop < maxHops; hop++) {
    const nextFrontier: ServiceId[] = [];
    for (const node of frontier) {
      for (const neighbor of undirected.get(node) ?? []) {
        if (visited.has(neighbor)) continue;
        visited.add(neighbor);
        nextFrontier.push(neighbor);
      }
    }
    if (nextFrontier.length === 0) break;
    frontier = nextFrontier;
  }

  const inducedEdges = edges.filter((edge) => visited.has(edge.source) && visited.has(edge.target));
  return { centerId, nodeIds: [...visited], edges: inducedEdges };
}
