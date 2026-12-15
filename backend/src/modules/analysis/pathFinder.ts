import { NotFoundError } from "../../errors/AppError";
import { findPath } from "../../graph";
import { loadWorkspaceGraph } from "./graphData";

export interface PathFinderResult {
  from: { id: number; name: string };
  to: { id: number; name: string };
  path: Array<{ id: number; name: string }> | null;
}

// Forward dependency direction, not the blast-radius reverse convention --
// see 10-analysis-spec.md §8's explicit warning about conflating the two.
export async function findPathBetween(workspaceId: number, fromServiceId: number, toServiceId: number): Promise<PathFinderResult> {
  const graph = await loadWorkspaceGraph(workspaceId);
  for (const id of [fromServiceId, toServiceId]) {
    if (!graph.serviceById.has(id)) {
      throw new NotFoundError("One or both services were not found in this workspace");
    }
  }

  const path = findPath(graph.edges, fromServiceId, toServiceId);

  return {
    from: { id: fromServiceId, name: graph.serviceById.get(fromServiceId)!.name },
    to: { id: toServiceId, name: graph.serviceById.get(toServiceId)!.name },
    path: path ? path.map((id) => ({ id, name: graph.serviceById.get(id)!.name })) : null,
  };
}
