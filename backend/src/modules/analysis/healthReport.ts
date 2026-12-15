import { computeRiskScores, findLongestDependencyChain, findStronglyConnectedComponents, rankByCriticality } from "../../graph";
import { recommend } from "../../recommendations";
import type { Finding, Recommendation, ServiceTierValue, ServiceTypeValue } from "../../recommendations";
import { loadWorkspaceGraph } from "./graphData";
import { buildTierWeightMap, DEFAULT_TIER_WEIGHT } from "./tierWeights";

// Only the top N findings per category become recommendations -- a large,
// healthy workspace can have dozens of services with a nonzero blast radius;
// a health report should surface the handful that actually matter, not
// recommend on every single one (CLAUDE.md §11: prioritize, don't chase
// exhaustiveness for its own sake).
const TOP_N_RANKING = 10;
const TOP_N_RECOMMENDATIONS_PER_CATEGORY = 3;

export interface HealthReportResult {
  totalServices: number;
  totalDependencies: number;
  cycles: Array<{ members: Array<{ id: number; name: string }>; hasCriticalMember: boolean }>;
  longestChain: { chain: Array<Array<{ id: number; name: string }>>; length: number; totalServiceCount: number };
  criticalityRanking: Array<{ serviceId: number; serviceName: string; blastRadiusSize: number }>;
  riskRanking: Array<{ serviceId: number; serviceName: string; blastRadiusSize: number; tierWeight: number; riskScore: number }>;
  ownershipGaps: Array<{ serviceId: number; serviceName: string; tier: "CRITICAL" | "HIGH" }>;
  recommendations: Recommendation[];
}

export async function generateHealthReport(workspaceId: number): Promise<HealthReportResult> {
  const graph = await loadWorkspaceGraph(workspaceId);
  const serviceIds = graph.services.map((s) => s.id);
  const totalServices = serviceIds.length;

  const components = findStronglyConnectedComponents(serviceIds, graph.edges);
  const cycles = components
    .filter((c) => c.isCycle)
    .map((c) => ({
      members: c.members.map((id) => ({ id, name: graph.serviceById.get(id)!.name })),
      hasCriticalMember: c.members.some((id) => graph.serviceById.get(id)!.tier === "CRITICAL"),
    }));

  const longest = findLongestDependencyChain(serviceIds, graph.edges);
  const longestChain = {
    chain: longest.chain.map((component) => component.map((id) => ({ id, name: graph.serviceById.get(id)!.name }))),
    length: longest.length,
    totalServiceCount: longest.totalServiceCount,
  };

  const criticality = rankByCriticality(serviceIds, graph.edges);
  const criticalityRanking = criticality
    .slice(0, TOP_N_RANKING)
    .map((c) => ({ serviceId: c.serviceId, serviceName: graph.serviceById.get(c.serviceId)!.name, blastRadiusSize: c.blastRadiusSize }));

  const blastRadiusSizes = new Map(criticality.map((c) => [c.serviceId, c.blastRadiusSize]));
  const tierWeights = buildTierWeightMap(graph.services);
  const risk = computeRiskScores(blastRadiusSizes, tierWeights, DEFAULT_TIER_WEIGHT);
  const riskRanking = risk.slice(0, TOP_N_RANKING).map((r) => ({
    serviceId: r.serviceId,
    serviceName: graph.serviceById.get(r.serviceId)!.name,
    blastRadiusSize: r.blastRadiusSize,
    tierWeight: r.tierWeight,
    riskScore: r.riskScore,
  }));

  // M14: a service that is CRITICAL or HIGH tier but has no on-call contact
  // on file -- "if this breaks, who do we call?" has no answer. This is a
  // plain business-rule filter over metadata (M12/decision B17), not a
  // graph fact, which is why it lives here rather than in graph/. Domains
  // always have a mandatory lead (Domain.leadUserId is non-nullable), so
  // there is no domain-level ownership gap to find.
  const ownershipGaps = graph.services
    .filter((s) => (s.tier === "CRITICAL" || s.tier === "HIGH") && !s.onCallContact)
    .map((s) => ({ serviceId: s.id, serviceName: s.name, tier: s.tier as "CRITICAL" | "HIGH" }));

  const recommendations: Recommendation[] = [];

  for (const cycle of cycles) {
    const finding: Finding = {
      kind: "CYCLIC_DEPENDENCY",
      serviceId: cycle.members[0]!.id,
      serviceName: cycle.members[0]!.name,
      serviceType: null,
      serviceTier: null,
      cycleMemberNames: cycle.members.map((m) => m.name),
      hasCriticalMember: cycle.hasCriticalMember,
    };
    recommendations.push(recommend(finding));
  }

  for (const c of criticalityRanking.slice(0, TOP_N_RECOMMENDATIONS_PER_CATEGORY)) {
    if (c.blastRadiusSize === 0) continue;
    const service = graph.serviceById.get(c.serviceId)!;
    const finding: Finding = {
      kind: "SINGLE_POINT_OF_FAILURE",
      serviceId: c.serviceId,
      serviceName: c.serviceName,
      serviceType: service.type as ServiceTypeValue,
      serviceTier: service.tier as ServiceTierValue,
      blastRadiusSize: c.blastRadiusSize,
      totalServices,
    };
    recommendations.push(recommend(finding));
  }

  for (const r of riskRanking.slice(0, TOP_N_RECOMMENDATIONS_PER_CATEGORY)) {
    if (r.riskScore === 0) continue;
    const service = graph.serviceById.get(r.serviceId)!;
    const finding: Finding = {
      kind: "HIGH_RISK_SERVICE",
      serviceId: r.serviceId,
      serviceName: r.serviceName,
      serviceType: service.type as ServiceTypeValue,
      serviceTier: service.tier as ServiceTierValue,
      riskScore: r.riskScore,
      blastRadiusSize: r.blastRadiusSize,
    };
    recommendations.push(recommend(finding));
  }

  return {
    totalServices,
    totalDependencies: graph.edges.length,
    cycles,
    longestChain,
    criticalityRanking,
    riskRanking,
    ownershipGaps,
    recommendations,
  };
}
