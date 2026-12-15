// 10-analysis-spec.md §7 -- the business mapping from a ServiceTier to a
// numeric risk weight. Deliberately lives here, not in graph/, which stays
// unaware of what a "tier" even is (graph/criticality.ts takes plain
// Map<ServiceId, number> weights).
const TIER_WEIGHTS: Record<string, number> = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

// An untiered service gets the same weight as a confirmed LOW -- never
// treated as riskier OR safer just because its tier was never set.
export const DEFAULT_TIER_WEIGHT = 1;

export function tierWeightFor(tier: string | null): number {
  if (tier === null) return DEFAULT_TIER_WEIGHT;
  return TIER_WEIGHTS[tier] ?? DEFAULT_TIER_WEIGHT;
}

export function buildTierWeightMap(services: Array<{ id: number; tier: string | null }>): Map<number, number> {
  return new Map(services.map((s) => [s.id, tierWeightFor(s.tier)]));
}
