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

export interface GraphNode {
  id: number;
  name: string;
  domainId: number;
  status: ServiceStatus;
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
