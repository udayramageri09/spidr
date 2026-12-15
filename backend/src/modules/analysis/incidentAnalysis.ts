import prisma from "../../config/prisma";
import { NotFoundError } from "../../errors/AppError";
import { computeMultiSourceBlastRadius, findForwardReachableSet, inferRootCauses } from "../../graph";
import { recommend } from "../../recommendations";
import type { Finding, Recommendation, ServiceTierValue, ServiceTypeValue } from "../../recommendations";
import { loadWorkspaceGraph } from "./graphData";
import type { WorkspaceDomainInfo } from "./graphData";
import { formatRelativeTime } from "./relativeTime";

// Only the top N root-cause candidates get a full recommendation + a
// per-candidate ActivityLog lookup -- the full ranking (10-analysis-spec.md
// §3) can be long in a large workspace, but a human incident responder only
// ever acts on the top handful; querying ActivityLog for every candidate
// would be wasted work and wasted database round trips for candidates no one
// will read about.
const TOP_ROOT_CAUSE_CANDIDATES = 5;
const ACTIVITY_LOOKBACK_PER_CANDIDATE = 5;

export interface IncidentRootCauseEntry {
  serviceId: number;
  serviceName: string;
  isObservedFailing: boolean;
  confidence: "HIGH" | "MEDIUM" | "LOW";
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

export async function analyzeIncident(workspaceId: number, failedServiceIds: number[]): Promise<IncidentAnalysisResult> {
  const graph = await loadWorkspaceGraph(workspaceId);

  for (const id of failedServiceIds) {
    if (!graph.serviceById.has(id)) {
      throw new NotFoundError("One or more failed services were not found in this workspace");
    }
  }

  const failedServices = failedServiceIds.map((id) => ({ id, name: graph.serviceById.get(id)!.name }));

  const multiSource = computeMultiSourceBlastRadius(graph.edges, failedServiceIds);
  const affectedServices = multiSource.affected.map((a) => {
    const service = graph.serviceById.get(a.serviceId)!;
    return { id: service.id, name: service.name, hopDepth: a.hopDepth, domainId: service.domainId };
  });

  // The candidate universe is the observed-failing services plus everything
  // they transitively depend on (10-analysis-spec.md §3.1) -- an unobserved
  // upstream service, such as a database nothing has reported as failing,
  // can still be the likely root cause, but a candidate outside this set can
  // never achieve nonzero coverage, so including the rest of the workspace
  // would only waste ranking work on candidates that can't explain anything.
  const candidateIds = findForwardReachableSet(graph.edges, failedServiceIds);
  const ranked = inferRootCauses(graph.edges, failedServiceIds, candidateIds);
  const topCandidates = ranked.slice(0, TOP_ROOT_CAUSE_CANDIDATES);

  const activityByCandidate = await Promise.all(
    topCandidates.map((candidate) =>
      prisma.activityLog.findMany({
        where: { workspaceId, entityType: "SERVICE", entityId: candidate.serviceId },
        orderBy: { createdAt: "desc" },
        take: ACTIVITY_LOOKBACK_PER_CANDIDATE,
      }),
    ),
  );

  const rootCauses: IncidentRootCauseEntry[] = topCandidates.map((candidate, index) => {
    const service = graph.serviceById.get(candidate.serviceId)!;
    const recentActivity = activityByCandidate[index]!.map(
      (entry) => `${entry.entityName} was ${entry.action} ${formatRelativeTime(entry.createdAt)} by ${entry.actorName}`,
    );
    return {
      serviceId: candidate.serviceId,
      serviceName: service.name,
      isObservedFailing: candidate.isObservedFailing,
      confidence: candidate.confidence,
      coverage: candidate.coverage,
      evidence: candidate.evidence,
      recentActivity,
    };
  });

  const recommendations = rootCauses.map((rc) => {
    const service = graph.serviceById.get(rc.serviceId)!;
    const finding: Finding = {
      kind: "ROOT_CAUSE_CANDIDATE",
      serviceId: rc.serviceId,
      serviceName: rc.serviceName,
      serviceType: service.type as ServiceTypeValue,
      serviceTier: service.tier as ServiceTierValue,
      confidence: rc.confidence,
      evidence: rc.evidence,
      recentActivity: rc.recentActivity,
    };
    return recommend(finding);
  });

  const affectedDomainIds = new Set<number>([
    ...affectedServices.map((s) => s.domainId),
    ...failedServices.map((s) => graph.serviceById.get(s.id)!.domainId),
  ]);
  const domainsToNotify = [...affectedDomainIds]
    .map((id) => graph.domainById.get(id))
    .filter((d): d is WorkspaceDomainInfo => d !== undefined);
  const leadUsers = await prisma.user.findMany({
    where: { id: { in: domainsToNotify.map((d) => d.leadUserId) } },
    select: { id: true, name: true },
  });
  const leadNameById = new Map(leadUsers.map((u) => [u.id, u.name]));
  const teamsToNotify = domainsToNotify.map((d) => ({
    domainId: d.id,
    domainName: d.name,
    leadUserId: d.leadUserId,
    leadName: leadNameById.get(d.leadUserId) ?? "Unknown",
  }));

  return {
    failedServices,
    impact: { affectedServices, affectedServiceCount: affectedServices.length },
    rootCauses,
    teamsToNotify,
    recommendations,
  };
}
