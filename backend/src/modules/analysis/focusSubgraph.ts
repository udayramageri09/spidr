import { NotFoundError } from "../../errors/AppError";
import { boundedNeighborhood } from "../../graph";
import { loadWorkspaceGraph } from "./graphData";

export interface FocusSubgraphResult {
  center: { id: number; name: string };
  nodes: Array<{ id: number; name: string; domainId: number }>;
  edges: Array<{ sourceId: number; targetId: number }>;
}

// Focus mode (10-analysis-spec.md §8): the bounded, undirected neighborhood
// of one service, for a zoomed-in graph view.
export async function getFocusSubgraph(workspaceId: number, centerServiceId: number, maxHops: number): Promise<FocusSubgraphResult> {
  const graph = await loadWorkspaceGraph(workspaceId);
  if (!graph.serviceById.has(centerServiceId)) {
    throw new NotFoundError("Service not found in this workspace");
  }

  const result = boundedNeighborhood(graph.edges, centerServiceId, maxHops);

  return {
    center: { id: centerServiceId, name: graph.serviceById.get(centerServiceId)!.name },
    nodes: result.nodeIds.map((id) => {
      const service = graph.serviceById.get(id)!;
      return { id: service.id, name: service.name, domainId: service.domainId };
    }),
    edges: result.edges.map((e) => ({ sourceId: e.source, targetId: e.target })),
  };
}
