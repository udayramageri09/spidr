import { serviceTypeGuidance } from "./serviceTypeGuidance";
import { countWord } from "../utils/pluralize";
import type {
  ChangeRiskFinding,
  CyclicDependencyFinding,
  Finding,
  HighRiskServiceFinding,
  Recommendation,
  RootCauseFinding,
  SinglePointOfFailureFinding,
} from "./types";

export function recommend(finding: Finding): Recommendation {
  switch (finding.kind) {
    case "ROOT_CAUSE_CANDIDATE":
      return recommendRootCause(finding);
    case "SINGLE_POINT_OF_FAILURE":
      return recommendSinglePointOfFailure(finding);
    case "CYCLIC_DEPENDENCY":
      return recommendCyclicDependency(finding);
    case "HIGH_RISK_SERVICE":
      return recommendHighRiskService(finding);
    case "CHANGE_RISK":
      return recommendChangeRisk(finding);
  }
}

// Hard requirement (10-analysis-spec.md §9): the word "likely" and an
// explicit statement that this is inferred from the dependency map's
// structure, not logs or metrics SPIDR does not have. recentActivity is
// fetched by the service layer (modules/analysis/), never by this module.
function recommendRootCause(finding: RootCauseFinding): Recommendation {
  const guidance = serviceTypeGuidance(finding.serviceType);
  const priority = finding.confidence === "HIGH" ? "P0" : finding.confidence === "MEDIUM" ? "P1" : "P2";
  const activityNote =
    finding.recentActivity.length > 0
      ? ` Recent activity on this service: ${finding.recentActivity.join("; ")}.`
      : " No recent activity log entries were found for this service.";

  return {
    priority,
    immediateMitigation: `${guidance.immediate} ${finding.serviceName} is the likely origin of this incident.`,
    permanentFix: guidance.permanent,
    verificationStep: `Confirm whether ${finding.serviceName} actually failed using its own logs/metrics/health checks -- SPIDR has access to neither and cannot confirm this on its own.`,
    reason:
      `${finding.serviceName} is a likely root cause: ${finding.evidence} This is inferred from the dependency map's ` +
      `structure, not from logs or metrics.${activityNote}`,
  };
}

function recommendSinglePointOfFailure(finding: SinglePointOfFailureFinding): Recommendation {
  const guidance = serviceTypeGuidance(finding.serviceType);
  const ratio = finding.totalServices > 0 ? finding.blastRadiusSize / finding.totalServices : 0;
  const priority = ratio >= 0.5 ? "P0" : "P1";

  return {
    priority,
    immediateMitigation: guidance.immediate,
    permanentFix: `${guidance.permanent} Consider adding redundancy so ${finding.serviceName}'s failure no longer cascades to ${countWord(finding.blastRadiusSize, "other service")}.`,
    verificationStep: `After mitigating, regenerate the health report and confirm ${finding.serviceName}'s blast radius has shrunk.`,
    reason: `${finding.serviceName} is a single point of failure: its blast radius covers ${finding.blastRadiusSize} of ${countWord(finding.totalServices, "other service")} in this workspace.`,
  };
}

function recommendCyclicDependency(finding: CyclicDependencyFinding): Recommendation {
  const priority = finding.hasCriticalMember ? "P1" : "P2";
  const members = finding.cycleMemberNames.join(" -> ");

  return {
    priority,
    immediateMitigation: "No immediate action is required unless this cycle is actively causing a cascading failure right now.",
    permanentFix: `Break the cycle by introducing an interface or event boundary between two of: ${finding.cycleMemberNames.join(", ")} -- a direct dependency cycle makes it impossible to deploy or reason about any one of these services independently of the others.`,
    verificationStep: "Re-run the health report after refactoring and confirm this set of services no longer forms a cycle.",
    reason: `${members} -> ${finding.cycleMemberNames[0]} form a dependency cycle${finding.hasCriticalMember ? ", including at least one CRITICAL-tier service" : ""}.`,
  };
}

function recommendHighRiskService(finding: HighRiskServiceFinding): Recommendation {
  const guidance = serviceTypeGuidance(finding.serviceType);
  const priority = finding.serviceTier === "CRITICAL" ? "P1" : "P2";

  return {
    priority,
    immediateMitigation: guidance.immediate,
    permanentFix: guidance.permanent,
    verificationStep: `Confirm ${finding.serviceName}'s risk score after any mitigation by regenerating the health report.`,
    reason: `${finding.serviceName} has a risk score of ${finding.riskScore} (blast radius ${finding.blastRadiusSize} x tier weight) -- high enough to warrant attention ahead of lower-tier services with a similar blast radius.`,
  };
}

function recommendChangeRisk(finding: ChangeRiskFinding): Recommendation {
  const priority = finding.unsafe ? "P1" : "P3";

  return {
    priority,
    immediateMitigation: finding.unsafe
      ? "Do not apply this change without review -- it increases risk."
      : "No action required; this change appears safe based on the dependency map.",
    permanentFix: "Review the proposed change against the impact summary below before applying it.",
    verificationStep: "After applying, regenerate the health/impact report and confirm the predicted impact matched reality.",
    reason: `${finding.description}: ${finding.impactSummary}`,
  };
}
