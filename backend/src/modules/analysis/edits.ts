import { NotFoundError } from "../../errors/AppError";
import type { DependencyEdge, ServiceId } from "../../graph";
import type { WorkspaceGraphData } from "./graphData";

// Hypothetical, in-memory-only edits (10-analysis-spec.md, M13 change #3):
// what-if simulation and the change-safety check share this one edit model
// and application logic, since "apply a hypothetical edit and compare
// before/after" is the same operation either way -- what-if just applies a
// batch of them, change-safety applies exactly one and renders a verdict.
export type WhatIfEdit =
  | { type: "REMOVE_SERVICE"; serviceId: number }
  | { type: "REMOVE_EDGE"; sourceId: number; targetId: number }
  | { type: "ADD_EDGE"; sourceId: number; targetId: number }
  | { type: "ADD_REPLICA"; serviceId: number };

export function validateEditReferences(graph: WorkspaceGraphData, edit: WhatIfEdit): void {
  const ids = edit.type === "REMOVE_EDGE" || edit.type === "ADD_EDGE" ? [edit.sourceId, edit.targetId] : [edit.serviceId];
  for (const id of ids) {
    if (!graph.serviceById.has(id)) {
      throw new NotFoundError("A service referenced by this edit was not found in this workspace");
    }
  }
}

// Applies one edit to a plain (serviceIds, edges) snapshot, never touching
// the database -- this is the entire "no DB writes" guarantee for both
// endpoints that use it. ADD_REPLICA has no graph-structural effect at all;
// it is recorded into `redundant` instead, which graphMetrics.ts reads when
// deciding whether a service still counts as a single point of failure.
export function applyEdit(
  serviceIds: ServiceId[],
  edges: DependencyEdge[],
  redundant: Set<ServiceId>,
  edit: WhatIfEdit,
): { serviceIds: ServiceId[]; edges: DependencyEdge[] } {
  switch (edit.type) {
    case "REMOVE_SERVICE":
      return {
        serviceIds: serviceIds.filter((id) => id !== edit.serviceId),
        edges: edges.filter((e) => e.source !== edit.serviceId && e.target !== edit.serviceId),
      };
    case "REMOVE_EDGE":
      return { serviceIds, edges: edges.filter((e) => !(e.source === edit.sourceId && e.target === edit.targetId)) };
    case "ADD_EDGE":
      return { serviceIds, edges: [...edges, { source: edit.sourceId, target: edit.targetId }] };
    case "ADD_REPLICA":
      redundant.add(edit.serviceId);
      return { serviceIds, edges };
  }
}

export function describeEdit(edit: WhatIfEdit, graph: WorkspaceGraphData): string {
  const nameOf = (id: number): string => graph.serviceById.get(id)?.name ?? `service ${id}`;
  switch (edit.type) {
    case "REMOVE_SERVICE":
      return `Remove ${nameOf(edit.serviceId)}`;
    case "REMOVE_EDGE":
      return `Remove the ${nameOf(edit.sourceId)} -> ${nameOf(edit.targetId)} dependency`;
    case "ADD_EDGE":
      return `Add a dependency from ${nameOf(edit.sourceId)} to ${nameOf(edit.targetId)}`;
    case "ADD_REPLICA":
      return `Add a replica of ${nameOf(edit.serviceId)}`;
  }
}
