import type { ServiceStatus, ServiceTier, ServiceType } from "@prisma/client";

export interface NormalizedService {
  name: string;
  domainName: string;
  type?: ServiceType;
  tier?: ServiceTier;
  status?: ServiceStatus;
  description?: string;
  onCallContact?: string;
  repoUrl?: string;
  dependsOn: string[]; // service names, resolved against this document and the target workspace
}

export interface NormalizedImport {
  domainNames: string[]; // document order, deduplicated
  services: NormalizedService[]; // document order
}

export interface ImportValidationError {
  line: number;
  column: number;
  message: string;
}

export interface ParsedImport {
  normalized: NormalizedImport | null;
  errors: ImportValidationError[];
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
