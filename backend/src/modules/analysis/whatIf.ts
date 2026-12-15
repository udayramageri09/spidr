import { applyEdit, validateEditReferences } from "./edits";
import type { WhatIfEdit } from "./edits";
import { loadWorkspaceGraph } from "./graphData";
import { computeGraphMetrics } from "./graphMetrics";
import type { GraphMetrics } from "./graphMetrics";

export interface WhatIfResult {
  before: GraphMetrics;
  after: GraphMetrics;
  delta: Record<Exclude<keyof GraphMetrics, "maxBlastRadiusServiceId">, number>;
}

// Applies every edit in order to an in-memory snapshot of the workspace's
// current services/edges -- never a database write (10-analysis-spec.md, M13
// change #3). Multiple edits compose: e.g. REMOVE_SERVICE followed by
// REMOVE_EDGE referencing that same now-removed service's id simply finds no
// matching edge left to remove, which is a harmless no-op, not an error --
// the edits are validated against the ORIGINAL graph up front (so a typo'd
// id is still rejected), not re-validated against each intermediate state.
export async function simulateWhatIf(workspaceId: number, edits: WhatIfEdit[]): Promise<WhatIfResult> {
  const graph = await loadWorkspaceGraph(workspaceId);
  for (const edit of edits) validateEditReferences(graph, edit);

  const serviceIds = graph.services.map((s) => s.id);
  const before = computeGraphMetrics(serviceIds, graph.edges, new Set());

  let editedServiceIds = serviceIds;
  let editedEdges = graph.edges;
  const redundant = new Set<number>();
  for (const edit of edits) {
    const result = applyEdit(editedServiceIds, editedEdges, redundant, edit);
    editedServiceIds = result.serviceIds;
    editedEdges = result.edges;
  }

  const after = computeGraphMetrics(editedServiceIds, editedEdges, redundant);

  const delta = {
    serviceCount: after.serviceCount - before.serviceCount,
    dependencyCount: after.dependencyCount - before.dependencyCount,
    cycleCount: after.cycleCount - before.cycleCount,
    longestChainLength: after.longestChainLength - before.longestChainLength,
    maxBlastRadiusSize: after.maxBlastRadiusSize - before.maxBlastRadiusSize,
    singlePointOfFailureCount: after.singlePointOfFailureCount - before.singlePointOfFailureCount,
    averageBlastRadiusSize: after.averageBlastRadiusSize - before.averageBlastRadiusSize,
  };

  return { before, after, delta };
}
