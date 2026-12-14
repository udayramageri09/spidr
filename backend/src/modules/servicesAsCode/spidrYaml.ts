import { z } from "zod";
import type { ImportValidationError, NormalizedImport, NormalizedService, ParsedImport } from "./types";
import { locateYamlPath, toValidationError } from "./yamlPosition";
import { safeParseYaml, safeResolveYaml } from "./safeParseYaml";
import { MAX_DEPENDENCIES_PER_IMPORT, MAX_DOMAINS_PER_IMPORT, MAX_SERVICES_PER_IMPORT } from "./limits";

const serviceTypeSchema = z.enum(["API", "DATABASE", "CACHE", "QUEUE", "WORKER", "EXTERNAL", "FRONTEND"]);
const serviceTierSchema = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);

const serviceEntrySchema = z.object({
  name: z.string().trim().min(1, "Service name is required").max(150, "Service name must be at most 150 characters"),
  type: serviceTypeSchema.optional(),
  tier: serviceTierSchema.optional(),
  status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  description: z.string().max(500, "description must be at most 500 characters").optional(),
  onCallContact: z.string().max(255, "onCallContact must be at most 255 characters").optional(),
  repoUrl: z.url("repoUrl must be a valid URL").max(500).optional(),
  dependsOn: z.array(z.string()).optional(),
});

const domainEntrySchema = z.object({
  name: z.string().trim().min(1, "Domain name is required").max(150, "Domain name must be at most 150 characters"),
  services: z.array(serviceEntrySchema).optional(),
});

// Documented in docs/architecture/09-services-as-code.md.
const importDocumentSchema = z.object({
  version: z.literal(1, { message: "version must be 1 (the only schema version SPIDR currently understands)" }),
  domains: z.array(domainEntrySchema).min(1, "At least one domain is required"),
});

// `existingServiceNames`: every service name already in the target workspace
// -- a dependsOn reference that resolves to neither a service defined in
// this document nor one already in the workspace is reported with a real
// line number, not deferred to a generic post-parse check.
export function parseSpidrYaml(content: string, existingServiceNames: ReadonlySet<string>): ParsedImport {
  const { doc, lineCounter, errors: parseErrors } = safeParseYaml(content);
  if (!doc) {
    return { normalized: null, errors: parseErrors };
  }

  const { value: raw, error: resolveError } = safeResolveYaml(doc);
  if (resolveError) {
    return { normalized: null, errors: [resolveError] };
  }

  const result = importDocumentSchema.safeParse(raw);
  if (!result.success) {
    const errors = result.error.issues.map((issue) =>
      toValidationError(locateYamlPath(doc, lineCounter, issue.path as Array<string | number>), issue.message),
    );
    return { normalized: null, errors };
  }

  if (result.data.domains.length > MAX_DOMAINS_PER_IMPORT) {
    return {
      normalized: null,
      errors: [toValidationError(locateYamlPath(doc, lineCounter, ["domains"]), `A single import may define at most ${MAX_DOMAINS_PER_IMPORT} domains`)],
    };
  }
  const totalServices = result.data.domains.reduce((sum, d) => sum + (d.services?.length ?? 0), 0);
  if (totalServices > MAX_SERVICES_PER_IMPORT) {
    return {
      normalized: null,
      errors: [toValidationError(locateYamlPath(doc, lineCounter, ["domains"]), `A single import may define at most ${MAX_SERVICES_PER_IMPORT} services`)],
    };
  }

  const errors: ImportValidationError[] = [];
  const domainNames: string[] = [];
  const seenDomainNames = new Set<string>();
  const services: NormalizedService[] = [];
  const seenServiceNames = new Set<string>();

  // Pass 1: collect domains/services, flagging duplicate names. A service
  // may legitimately depend on one defined later in the file, so every name
  // must be known before pass 2 resolves any dependsOn reference.
  result.data.domains.forEach((domainEntry, domainIdx) => {
    if (seenDomainNames.has(domainEntry.name)) {
      errors.push(
        toValidationError(
          locateYamlPath(doc, lineCounter, ["domains", domainIdx, "name"]),
          `Duplicate domain name "${domainEntry.name}"`,
        ),
      );
    } else {
      seenDomainNames.add(domainEntry.name);
      domainNames.push(domainEntry.name);
    }

    (domainEntry.services ?? []).forEach((serviceEntry, serviceIdx) => {
      if (seenServiceNames.has(serviceEntry.name) || existingServiceNames.has(serviceEntry.name)) {
        errors.push(
          toValidationError(
            locateYamlPath(doc, lineCounter, ["domains", domainIdx, "services", serviceIdx, "name"]),
            `Service name "${serviceEntry.name}" already exists in this workspace or is duplicated in this file`,
          ),
        );
        return;
      }
      seenServiceNames.add(serviceEntry.name);
      services.push({
        name: serviceEntry.name,
        domainName: domainEntry.name,
        type: serviceEntry.type,
        tier: serviceEntry.tier,
        status: serviceEntry.status,
        description: serviceEntry.description,
        onCallContact: serviceEntry.onCallContact,
        repoUrl: serviceEntry.repoUrl,
        dependsOn: serviceEntry.dependsOn ?? [],
      });
    });
  });

  const totalDependencies = services.reduce((sum, s) => sum + s.dependsOn.length, 0);
  if (totalDependencies > MAX_DEPENDENCIES_PER_IMPORT) {
    return {
      normalized: null,
      errors: [toValidationError(locateYamlPath(doc, lineCounter, ["domains"]), `A single import may define at most ${MAX_DEPENDENCIES_PER_IMPORT} dependencies`)],
    };
  }

  // Pass 2: resolve every dependsOn entry, reject self-dependency and
  // duplicate edges -- the same three rules Dependency creation already
  // enforces (services/dependencies modules), checked here too so an
  // invalid import is rejected at preview time, not partway through apply.
  const knownServiceNames = new Set([...seenServiceNames, ...existingServiceNames]);
  const seenEdges = new Set<string>();
  result.data.domains.forEach((domainEntry, domainIdx) => {
    (domainEntry.services ?? []).forEach((serviceEntry, serviceIdx) => {
      (serviceEntry.dependsOn ?? []).forEach((depName, depIdx) => {
        const path = ["domains", domainIdx, "services", serviceIdx, "dependsOn", depIdx] as const;
        if (depName === serviceEntry.name) {
          errors.push(toValidationError(locateYamlPath(doc, lineCounter, [...path]), "A service cannot depend on itself"));
          return;
        }
        if (!knownServiceNames.has(depName)) {
          errors.push(
            toValidationError(
              locateYamlPath(doc, lineCounter, [...path]),
              `"${depName}" does not match any service in this file or in the target workspace`,
            ),
          );
          return;
        }
        const edgeKey = `${serviceEntry.name}->${depName}`;
        if (seenEdges.has(edgeKey)) {
          errors.push(toValidationError(locateYamlPath(doc, lineCounter, [...path]), "Duplicate dependency edge"));
          return;
        }
        seenEdges.add(edgeKey);
      });
    });
  });

  if (errors.length > 0) {
    return { normalized: null, errors };
  }

  const normalized: NormalizedImport = { domainNames, services };
  return { normalized, errors: [] };
}
