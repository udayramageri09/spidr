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

// --- 10-analysis-spec.md additions below ---

export interface MultiSourceBlastRadiusResult {
  rootIds: ServiceId[];
  affected: AffectedService[]; // hopDepth = shortest distance to ANY root; excludes every root
  paths: ImpactPath[]; // path from whichever root reached this service first
}

export interface RootCauseCandidate {
  serviceId: ServiceId;
  isObservedFailing: boolean;
  coverage: number; // 0..1 -- fraction of observedFailing this candidate's hypothesis explains
  explainedCount: number; // observedFailing.length - unexplainedFailures.length
  unexplainedFailures: ServiceId[]; // observed failures this candidate's hypothesis does NOT explain
  falsePositives: ServiceId[]; // services the hypothesis implies are failing but weren't observed to be (includes the candidate itself if it wasn't observed failing)
  depth: number; // max hopDepth, among explained observed failures, from the candidate
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: string;
}

export interface StronglyConnectedComponent {
  members: ServiceId[]; // order within a component is not semantically meaningful
  isCycle: boolean; // true if members.length > 1, or a single member with a self-edge
}

export interface CondensationNode {
  componentIndex: number; // index into the StronglyConnectedComponent[] this was built from
  members: ServiceId[];
}

export interface CondensationEdge {
  source: number; // componentIndex
  target: number; // componentIndex
}

export interface LongestChainResult {
  chain: ServiceId[][]; // components, in dependency order (chain[0] depends transitively on chain[last])
  length: number; // chain.length -- number of components in the path
  totalServiceCount: number; // sum of members.length across the chain
}

export interface CriticalityRanking {
  serviceId: ServiceId;
  blastRadiusSize: number;
}

export interface RiskScore {
  serviceId: ServiceId;
  blastRadiusSize: number;
  tierWeight: number;
  riskScore: number;
}

export interface BoundedNeighborhood {
  centerId: ServiceId;
  nodeIds: ServiceId[]; // includes centerId
  edges: DependencyEdge[]; // induced subgraph -- every original edge with both endpoints in nodeIds
}
