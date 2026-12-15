// Pure, unit-testable with zero database/HTTP involvement -- but deliberately
// NOT under backend/src/graph/ (10-analysis-spec.md §9): these are
// domain/business concepts (a service's type and tier, human-readable
// mitigation text), not graph-theory primitives. graph/'s eslint
// no-restricted-imports rule is specifically about keeping the algorithm
// module Prisma/Express-free, not a blanket "every pure module lives there."

export type ServiceTypeValue = "API" | "DATABASE" | "CACHE" | "QUEUE" | "WORKER" | "EXTERNAL" | "FRONTEND" | null;
export type ServiceTierValue = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | null;
export type Priority = "P0" | "P1" | "P2" | "P3";

export interface Recommendation {
  priority: Priority;
  immediateMitigation: string;
  permanentFix: string;
  verificationStep: string;
  reason: string;
}

interface BaseFinding {
  serviceId: number;
  serviceName: string;
  serviceType: ServiceTypeValue;
  serviceTier: ServiceTierValue;
}

export interface RootCauseFinding extends BaseFinding {
  kind: "ROOT_CAUSE_CANDIDATE";
  confidence: "HIGH" | "MEDIUM" | "LOW";
  evidence: string; // pure graph evidence text from graph/rootCause.ts
  recentActivity: string[]; // ActivityLog-derived evidence lines, fetched by the service layer; may be empty
}

export interface SinglePointOfFailureFinding extends BaseFinding {
  kind: "SINGLE_POINT_OF_FAILURE";
  blastRadiusSize: number;
  totalServices: number;
}

export interface CyclicDependencyFinding extends BaseFinding {
  kind: "CYCLIC_DEPENDENCY";
  cycleMemberNames: string[];
  hasCriticalMember: boolean;
}

export interface HighRiskServiceFinding extends BaseFinding {
  kind: "HIGH_RISK_SERVICE";
  riskScore: number;
  blastRadiusSize: number;
}

export interface ChangeRiskFinding extends BaseFinding {
  kind: "CHANGE_RISK";
  description: string;
  unsafe: boolean;
  impactSummary: string;
}

export type Finding =
  | RootCauseFinding
  | SinglePointOfFailureFinding
  | CyclicDependencyFinding
  | HighRiskServiceFinding
  | ChangeRiskFinding;
