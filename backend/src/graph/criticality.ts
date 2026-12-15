import { computeBlastRadius } from "./traverse";
import type { CriticalityRanking, DependencyEdge, RiskScore, ServiceId } from "./types";

// Criticality ranking (10-analysis-spec.md §6): the simplest, most literal
// reading of "how critical is this service" -- the size of its own blast
// radius. No weighting, no tiers, just "how many other services would be
// affected if this one failed." O(V * (V+E)): one full BFS per service.
export function rankByCriticality(serviceIds: ServiceId[], edges: DependencyEdge[]): CriticalityRanking[] {
  const rankings = serviceIds.map((serviceId) => ({
    serviceId,
    blastRadiusSize: computeBlastRadius(edges, serviceId).affected.length,
  }));
  return rankings.sort((a, b) => b.blastRadiusSize - a.blastRadiusSize || a.serviceId - b.serviceId);
}

// Risk score = blast-radius size x tier weight (10-analysis-spec.md §7).
// Deliberately kept to plain numbers, not a ServiceTier enum import --
// mapping a tier to a weight is a business-metadata decision (made by the
// caller, modules/analysis/), not something this zero-dependency module
// should know about. A service with no entry in tierWeights (never set a
// tier, or isn't in the map at all) gets `defaultWeight`.
export function computeRiskScores(
  blastRadiusSizes: Map<ServiceId, number>,
  tierWeights: Map<ServiceId, number>,
  defaultWeight: number,
): RiskScore[] {
  return [...blastRadiusSizes.entries()]
    .map(([serviceId, blastRadiusSize]) => {
      const tierWeight = tierWeights.get(serviceId) ?? defaultWeight;
      return { serviceId, blastRadiusSize, tierWeight, riskScore: blastRadiusSize * tierWeight };
    })
    .sort((a, b) => b.riskScore - a.riskScore || a.serviceId - b.serviceId);
}
