import prisma from "../../config/prisma";
import type { DependencyEdge, ServiceId } from "../../graph";

export interface WorkspaceServiceInfo {
  id: number;
  name: string;
  domainId: number;
  type: string | null;
  tier: string | null;
  onCallContact: string | null;
}

export interface WorkspaceDomainInfo {
  id: number;
  name: string;
  leadUserId: number;
}

export interface WorkspaceGraphData {
  services: WorkspaceServiceInfo[];
  domains: WorkspaceDomainInfo[];
  edges: DependencyEdge[];
  serviceById: Map<ServiceId, WorkspaceServiceInfo>;
  domainById: Map<number, WorkspaceDomainInfo>;
}

// One shared loader for every analysis endpoint (10-analysis-spec.md) -- every
// algorithm in graph/ takes plain services/edges, so this is the one place
// that loads a workspace's current state out of Prisma and shapes it for
// them, mirroring modules/impact-analysis/service.ts's existing pattern
// (including the dependency orderBy: "id" asc, for the same determinism
// reason documented there).
export async function loadWorkspaceGraph(workspaceId: number): Promise<WorkspaceGraphData> {
  const [services, domains, dependencies] = await Promise.all([
    prisma.service.findMany({
      where: { workspaceId },
      select: { id: true, name: true, domainId: true, type: true, tier: true, onCallContact: true },
    }),
    prisma.domain.findMany({ where: { workspaceId }, select: { id: true, name: true, leadUserId: true } }),
    prisma.dependency.findMany({ where: { workspaceId }, select: { sourceId: true, targetId: true }, orderBy: { id: "asc" } }),
  ]);

  const edges: DependencyEdge[] = dependencies.map((d) => ({ source: d.sourceId, target: d.targetId }));

  return {
    services,
    domains,
    edges,
    serviceById: new Map(services.map((s) => [s.id, s])),
    domainById: new Map(domains.map((d) => [d.id, d])),
  };
}
