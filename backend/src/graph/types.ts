// Zero imports from Prisma, Express, or any other backend module
// (05-graph-algorithm-spec.md §2) -- enforced by eslint.config.ts's
// no-restricted-imports rule scoped to this directory.

export type ServiceId = number;

export interface DependencyEdge {
  source: ServiceId; // the service that DEPENDS ON target
  target: ServiceId; // the service being depended on
}

export interface AffectedService {
  serviceId: ServiceId;
  hopDepth: number; // 1 = directly impacted, 2 = impacted via one intermediary, etc.
}

export interface ImpactPath {
  serviceId: ServiceId;
  path: ServiceId[]; // [rootId, ..., serviceId] -- root-to-target, in traversal order
}

export interface BlastRadiusResult {
  rootId: ServiceId;
  affected: AffectedService[]; // does NOT include rootId itself (see spec §5)
  paths: ImpactPath[];
}
