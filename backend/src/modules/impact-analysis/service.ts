import prisma from "../../config/prisma";
import { NotFoundError } from "../../errors/AppError";
import { computeBlastRadius } from "../../graph";
import type { DependencyEdge } from "../../graph";

export type Severity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export interface ImpactReport {
  rootService: { id: number; name: string };
  affectedServices: Array<{ id: number; name: string; hopDepth: number }>;
  affectedDomains: Array<{ id: number; name: string }>;
  paths: Array<{ serviceId: number; path: number[] }>;
  metrics: {
    affectedServiceCount: number;
    affectedDomainCount: number;
    serviceImpactPercentage: number;
    domainImpactPercentage: number;
    severity: Severity;
  };
}

// Decision B8: thresholds on serviceImpactPercentage alone.
// domainImpactPercentage is informational only and never affects severity.
function severityFor(serviceImpactPercentage: number): Severity {
  if (serviceImpactPercentage >= 60) return "CRITICAL";
  if (serviceImpactPercentage >= 30) return "HIGH";
  if (serviceImpactPercentage >= 10) return "MEDIUM";
  return "LOW";
}

export async function generateImpactReport(workspaceId: number, rootServiceId: number): Promise<ImpactReport> {
  const [rootService, services, domains, dependencies] = await Promise.all([
    prisma.service.findUnique({ where: { id: rootServiceId }, select: { id: true, name: true, workspaceId: true } }),
    prisma.service.findMany({ where: { workspaceId }, select: { id: true, name: true, domainId: true } }),
    prisma.domain.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
    // orderBy: id asc -- MySQL makes no row-order guarantee without one, and
    // 05-graph-algorithm-spec.md §5's tie-break ("whichever path BFS visits
    // first") is only deterministic across runs if the edge list computeBlastRadius
    // builds its reverse adjacency from is itself in a stable, repeatable order.
    prisma.dependency.findMany({ where: { workspaceId }, select: { sourceId: true, targetId: true }, orderBy: { id: "asc" } }),
  ]);

  // Cross-workspace rejection: same "not found within this scope" rule every
  // other cross-workspace lookup in this project applies (dependencies,
  // workspace clone, etc.) -- a service that exists but belongs to a
  // different workspace than the one the caller was authorized against is
  // treated as not found, never confirmed.
  if (!rootService || rootService.workspaceId !== workspaceId) {
    throw new NotFoundError();
  }

  const edges: DependencyEdge[] = dependencies.map((d) => ({ source: d.sourceId, target: d.targetId }));
  const result = computeBlastRadius(edges, rootServiceId);

  const servicesById = new Map(services.map((s) => [s.id, s]));
  const domainsById = new Map(domains.map((d) => [d.id, d]));

  const affectedServices = result.affected.map((a) => {
    const service = servicesById.get(a.serviceId);
    if (!service) {
      // Unreachable in practice -- Restrict FKs mean a dependency edge can
      // only ever reference a service that still exists in this workspace.
      throw new NotFoundError();
    }
    return { id: service.id, name: service.name, hopDepth: a.hopDepth };
  });

  const affectedDomainIds = new Set(affectedServices.map((s) => servicesById.get(s.id)!.domainId));
  const affectedDomains = [...affectedDomainIds]
    .map((id) => domainsById.get(id))
    .filter((d): d is { id: number; name: string } => d !== undefined)
    .map((d) => ({ id: d.id, name: d.name }));

  const totalServices = services.length;
  // B8: a single-service workspace has nothing left to divide by -- its
  // severity is LOW, which 0% naturally produces without a special case.
  const serviceImpactPercentage = totalServices <= 1 ? 0 : (affectedServices.length / (totalServices - 1)) * 100;

  const totalDomains = domains.length;
  const domainImpactPercentage = totalDomains === 0 ? 0 : (affectedDomains.length / totalDomains) * 100;

  return {
    rootService: { id: rootService.id, name: rootService.name },
    affectedServices,
    affectedDomains,
    paths: result.paths,
    metrics: {
      affectedServiceCount: affectedServices.length,
      affectedDomainCount: affectedDomains.length,
      serviceImpactPercentage,
      domainImpactPercentage,
      severity: severityFor(serviceImpactPercentage),
    },
  };
}
