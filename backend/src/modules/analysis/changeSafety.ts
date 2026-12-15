import { recommend } from "../../recommendations";
import type { Finding, Recommendation } from "../../recommendations";
import { applyEdit, describeEdit, validateEditReferences } from "./edits";
import type { WhatIfEdit } from "./edits";
import { loadWorkspaceGraph } from "./graphData";
import { computeGraphMetrics } from "./graphMetrics";
import type { GraphMetrics } from "./graphMetrics";

export interface ChangeSafetyResult {
  safe: boolean;
  reason: string;
  before: GraphMetrics;
  after: GraphMetrics;
  recommendation: Recommendation;
}

// A single hypothetical edit, judged against two simple, explainable rules
// (10-analysis-spec.md, M13 change #3/#4) -- deliberately not a magic score,
// the same philosophy as root-cause inference's lexicographic ranking.
// Unsafe iff the edit either:
//   1. introduces a NEW cycle that didn't exist before, or
//   2. increases the single largest blast radius anywhere in the workspace
// A removal (REMOVE_SERVICE / REMOVE_EDGE) can only ever shrink or leave
// unchanged both of these, so it is always judged safe; ADD_EDGE and
// ADD_REPLICA are the only edit kinds that can trip either rule.
export async function checkChangeSafety(workspaceId: number, edit: WhatIfEdit): Promise<ChangeSafetyResult> {
  const graph = await loadWorkspaceGraph(workspaceId);
  validateEditReferences(graph, edit);

  const serviceIds = graph.services.map((s) => s.id);
  const before = computeGraphMetrics(serviceIds, graph.edges, new Set());

  const redundant = new Set<number>();
  const { serviceIds: afterIds, edges: afterEdges } = applyEdit(serviceIds, graph.edges, redundant, edit);
  const after = computeGraphMetrics(afterIds, afterEdges, redundant);

  const introducesNewCycle = after.cycleCount > before.cycleCount;
  const increasesMaxBlastRadius = after.maxBlastRadiusSize > before.maxBlastRadiusSize;
  const unsafe = introducesNewCycle || increasesMaxBlastRadius;

  const reasons: string[] = [];
  if (introducesNewCycle) reasons.push("introduces a new dependency cycle");
  if (increasesMaxBlastRadius) {
    reasons.push(`increases the largest blast radius in the workspace from ${before.maxBlastRadiusSize} to ${after.maxBlastRadiusSize}`);
  }
  const impactSummary = unsafe ? reasons.join("; ") : "no existing blast radius increases and no new cycle is introduced";

  const description = describeEdit(edit, graph);
  const finding: Finding = {
    kind: "CHANGE_RISK",
    serviceId: edit.type === "REMOVE_EDGE" || edit.type === "ADD_EDGE" ? edit.sourceId : edit.serviceId,
    serviceName: description,
    serviceType: null,
    serviceTier: null,
    description,
    unsafe,
    impactSummary,
  };

  return { safe: !unsafe, reason: impactSummary, before, after, recommendation: recommend(finding) };
}
