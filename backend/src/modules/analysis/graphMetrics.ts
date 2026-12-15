import { findLongestDependencyChain, findStronglyConnectedComponents, rankByCriticality } from "../../graph";
import type { DependencyEdge, ServiceId } from "../../graph";

export interface GraphMetrics {
  serviceCount: number;
  dependencyCount: number;
  cycleCount: number;
  longestChainLength: number;
  maxBlastRadiusSize: number;
  maxBlastRadiusServiceId: number | null;
  singlePointOfFailureCount: number;
  averageBlastRadiusSize: number;
}

// A single-point-of-failure threshold consistent in spirit with decision B8's
// severity-threshold style: a service whose blast radius covers at least 20%
// of the rest of the workspace counts as a SPOF. A service marked
// `redundant` (an ADD_REPLICA edit, edits.ts) never counts, regardless of its
// raw blast-radius size -- that's the entire point of simulating a replica.
const SPOF_BLAST_RADIUS_RATIO = 0.2;

// Shared snapshot used by both what-if simulation and the change-safety
// check (10-analysis-spec.md, M13 change #3/#4) to compare "before" and
// "after" a hypothetical edit, entirely in memory.
export function computeGraphMetrics(serviceIds: ServiceId[], edges: DependencyEdge[], redundant: Set<ServiceId>): GraphMetrics {
  const totalServices = serviceIds.length;
  const components = findStronglyConnectedComponents(serviceIds, edges);
  const cycleCount = components.filter((c) => c.isCycle).length;
  const longest = findLongestDependencyChain(serviceIds, edges);
  const criticality = rankByCriticality(serviceIds, edges);

  const spofThreshold = totalServices > 1 ? (totalServices - 1) * SPOF_BLAST_RADIUS_RATIO : 0;

  let singlePointOfFailureCount = 0;
  let sum = 0;
  let maxSize = -1;
  let maxServiceId: number | null = null;
  for (const c of criticality) {
    sum += c.blastRadiusSize;
    if (c.blastRadiusSize > maxSize) {
      maxSize = c.blastRadiusSize;
      maxServiceId = c.serviceId;
    }
    if (!redundant.has(c.serviceId) && c.blastRadiusSize > 0 && c.blastRadiusSize >= spofThreshold) {
      singlePointOfFailureCount++;
    }
  }

  return {
    serviceCount: totalServices,
    dependencyCount: edges.length,
    cycleCount,
    longestChainLength: longest.length,
    maxBlastRadiusSize: maxSize < 0 ? 0 : maxSize,
    maxBlastRadiusServiceId: maxServiceId,
    singlePointOfFailureCount,
    averageBlastRadiusSize: totalServices > 0 ? sum / totalServices : 0,
  };
}
