// Hand-written to match backend/docs/architecture/04-api-contracts.md -- the
// API shape and the DB shape are allowed to diverge; this file is the single
// source of truth for what the frontend expects the backend to return.

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export interface AuthUser {
  id: number;
  name: string;
  email: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
}

// B7: PATCH /api/auth/password returns the same shape as login -- a fresh
// token, since the caller's own session must stay signed in through the
// tokenVersion bump.
export type ChangePasswordResponse = LoginResponse;

export type WorkspaceType = "TEAM" | "PERSONAL";

export interface WorkspaceSummary {
  id: number;
  name: string;
  type: WorkspaceType;
  ownerId: number;
  createdAt: string;
}

export interface WorkspaceListResponse {
  personal: WorkspaceSummary[];
  team: WorkspaceSummary[];
}

export type WorkspaceRole = "OWNER" | "LEAD" | "DEVELOPER";

export type ServiceStatus = "ACTIVE" | "INACTIVE";

// Decision B17 (M12): optional service metadata. All five nullable -- a
// service created before M12, or that never sets them, has every one null.
export type ServiceType = "API" | "DATABASE" | "CACHE" | "QUEUE" | "WORKER" | "EXTERNAL" | "FRONTEND";
export type ServiceTier = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

export interface GraphNode {
  id: number;
  name: string;
  domainId: number;
  status: ServiceStatus;
  type: ServiceType | null;
  tier: ServiceTier | null;
  description: string | null;
  onCallContact: string | null;
  repoUrl: string | null;
}

export interface GraphEdge {
  id: number;
  sourceId: number;
  targetId: number;
}

export interface WorkspaceGraphResponse {
  id: number;
  name: string;
  type: WorkspaceType;
  roles: WorkspaceRole[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface CreateWorkspaceResponse {
  id: number;
  name: string;
  type: WorkspaceType;
  leadInviteCode?: string;
}

export interface WorkspaceSearchResult {
  id: number;
  name: string;
  type: WorkspaceType;
}

export interface Domain {
  id: number;
  name: string;
  leadUserId: number;
}

export interface DomainsListResponse {
  mine: Domain[];
  others: Domain[];
}

export interface CreateDomainResponse {
  id: number;
  name: string;
  developerInviteCode?: string;
}

// B5
export interface ChangeDomainLeadResponse {
  id: number;
  name: string;
  leadUserId: number;
}

export interface ServiceSummary {
  id: number;
  name: string;
  status: ServiceStatus;
}

export interface DependencySummary {
  id: number;
  workspaceId: number;
  sourceId: number;
  targetId: number;
}

export interface WorkspaceInvitesView {
  leadInviteCode?: string;
  developerInviteCodes: Array<{ domainId: number; domainName: string; code: string }>;
}

export type MemberRole = "LEAD" | "DEVELOPER";

export interface WorkspaceMember {
  id: number;
  userId: number;
  domainId: number;
  role: MemberRole;
  joinedAt: string;
}

export interface JoinWorkspaceResponse {
  role: "DEVELOPER";
  domainId: number;
}

export type ImpactSeverity = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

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
    severity: ImpactSeverity;
  };
}

// ---------------------------------------------------------------------------
// M13 analysis engine + M12 demo/services-as-code -- mirrored field-for-field
// from backend/src/modules/analysis/** and backend/src/recommendations/**
// (see 10-analysis-spec.md for the algorithms behind these shapes).
// ---------------------------------------------------------------------------

export type Confidence = "HIGH" | "MEDIUM" | "LOW";
export type Priority = "P0" | "P1" | "P2" | "P3";

export interface Recommendation {
  priority: Priority;
  immediateMitigation: string;
  permanentFix: string;
  verificationStep: string;
  reason: string;
}

export interface IncidentRootCauseEntry {
  serviceId: number;
  serviceName: string;
  isObservedFailing: boolean;
  confidence: Confidence;
  coverage: number;
  evidence: string;
  recentActivity: string[];
}

export interface IncidentAnalysisResult {
  failedServices: Array<{ id: number; name: string }>;
  impact: {
    affectedServices: Array<{ id: number; name: string; hopDepth: number; domainId: number }>;
    affectedServiceCount: number;
  };
  rootCauses: IncidentRootCauseEntry[];
  teamsToNotify: Array<{ domainId: number; domainName: string; leadUserId: number; leadName: string }>;
  recommendations: Recommendation[];
}

export interface OwnershipGap {
  serviceId: number;
  serviceName: string;
  tier: "CRITICAL" | "HIGH";
}

export interface HealthReportResult {
  totalServices: number;
  totalDependencies: number;
  cycles: Array<{ members: Array<{ id: number; name: string }>; hasCriticalMember: boolean }>;
  longestChain: { chain: Array<Array<{ id: number; name: string }>>; length: number; totalServiceCount: number };
  criticalityRanking: Array<{ serviceId: number; serviceName: string; blastRadiusSize: number }>;
  riskRanking: Array<{ serviceId: number; serviceName: string; blastRadiusSize: number; tierWeight: number; riskScore: number }>;
  ownershipGaps: OwnershipGap[];
  recommendations: Recommendation[];
}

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

export type WhatIfEdit =
  | { type: "REMOVE_SERVICE"; serviceId: number }
  | { type: "REMOVE_EDGE"; sourceId: number; targetId: number }
  | { type: "ADD_EDGE"; sourceId: number; targetId: number }
  | { type: "ADD_REPLICA"; serviceId: number };

export interface WhatIfResult {
  before: GraphMetrics;
  after: GraphMetrics;
  delta: Record<Exclude<keyof GraphMetrics, "maxBlastRadiusServiceId">, number>;
}

export interface ChangeSafetyResult {
  safe: boolean;
  reason: string;
  before: GraphMetrics;
  after: GraphMetrics;
  recommendation: Recommendation;
}

export interface PathFinderResult {
  from: { id: number; name: string };
  to: { id: number; name: string };
  path: Array<{ id: number; name: string }> | null;
}

export interface FocusSubgraphResult {
  center: { id: number; name: string };
  nodes: Array<{ id: number; name: string; domainId: number }>;
  edges: Array<{ sourceId: number; targetId: number }>;
}

export type ExportFormat = "markdown" | "json" | "csv";

export interface DemoSessionResponse {
  token: string;
  expiresAt: string;
  workspaceId: number;
  template: "ecommerce" | "ridehailing";
}

export interface ImportValidationError {
  line: number;
  column: number;
  message: string;
}

export interface ImportSummary {
  domainsToCreate: number;
  domainsReused: number;
  servicesToCreate: number;
  dependenciesToCreate: number;
}

export interface ImportPreviewResult {
  valid: boolean;
  errors: ImportValidationError[];
  summary: ImportSummary;
  preview: {
    domains: string[];
    services: Array<{ name: string; domain: string; type: string | null; tier: string | null }>;
    dependencies: Array<{ source: string; target: string }>;
  };
}

export interface ImportApplyResult {
  domainsCreated: number;
  servicesCreated: number;
  dependenciesCreated: number;
}

export interface ActivityEntry {
  id: number;
  actorId: number | null;
  actorName: string;
  action: "CREATED" | "UPDATED" | "DELETED";
  entityType: "SERVICE" | "DEPENDENCY";
  entityId: number;
  entityName: string;
  createdAt: string;
}

export interface ActivityPage {
  entries: ActivityEntry[];
  nextBefore: number | null;
}
