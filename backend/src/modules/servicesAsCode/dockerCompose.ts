import { z } from "zod";
import type { ImportValidationError, NormalizedImport, NormalizedService, ParsedImport } from "./types";
import { locateYamlPath, toValidationError } from "./yamlPosition";
import { safeParseYaml, safeResolveYaml } from "./safeParseYaml";
import { MAX_DEPENDENCIES_PER_IMPORT, MAX_SERVICES_PER_IMPORT } from "./limits";

// `depends_on` is either a plain name list (Compose v2 short form) or a map
// keyed by service name with per-dependency options (long form, e.g.
// `condition: service_healthy`) -- only the keys/names matter here, the
// dependency *graph*, not Compose's own startup-ordering semantics.
const composeServiceSchema = z
  .object({
    depends_on: z.union([z.array(z.string()), z.record(z.string(), z.unknown())]).optional(),
  })
  .passthrough()
  .nullable();

const composeFileSchema = z
  .object({
    services: z.record(z.string(), composeServiceSchema),
  })
  .passthrough();

function dependsOnNames(value: string[] | Record<string, unknown> | undefined): string[] {
  if (!value) {
    return [];
  }
  return Array.isArray(value) ? value : Object.keys(value);
}

// All services land in ONE caller-named target domain -- docker-compose has
// no concept of a domain, so inventing a per-service split here would be
// guessing at a grouping the source file never expressed. No metadata
// (type/tier/description/...) is inferred either, for the same reason.
export function parseDockerCompose(content: string, targetDomainName: string, existingServiceNames: ReadonlySet<string>): ParsedImport {
  const { doc, lineCounter, errors: parseErrors } = safeParseYaml(content);
  if (!doc) {
    return { normalized: null, errors: parseErrors };
  }

  const { value: raw, error: resolveError } = safeResolveYaml(doc);
  if (resolveError) {
    return { normalized: null, errors: [resolveError] };
  }

  const result = composeFileSchema.safeParse(raw);
  if (!result.success) {
    const errors = result.error.issues.map((issue) =>
      toValidationError(locateYamlPath(doc, lineCounter, issue.path as Array<string | number>), issue.message),
    );
    return { normalized: null, errors };
  }

  if (Object.keys(result.data.services).length > MAX_SERVICES_PER_IMPORT) {
    return {
      normalized: null,
      errors: [toValidationError(locateYamlPath(doc, lineCounter, ["services"]), `A single import may define at most ${MAX_SERVICES_PER_IMPORT} services`)],
    };
  }

  const errors: ImportValidationError[] = [];
  const serviceNames = Object.keys(result.data.services);
  const services: NormalizedService[] = [];

  for (const name of serviceNames) {
    if (existingServiceNames.has(name)) {
      errors.push(
        toValidationError(
          locateYamlPath(doc, lineCounter, ["services", name]),
          `Service name "${name}" already exists in this workspace`,
        ),
      );
      continue;
    }
    services.push({ name, domainName: targetDomainName, dependsOn: [] });
  }

  const knownServiceNames = new Set([...serviceNames, ...existingServiceNames]);
  const seenEdges = new Set<string>();
  for (const [name, def] of Object.entries(result.data.services)) {
    const depNames = dependsOnNames(def?.depends_on);
    const service = services.find((s) => s.name === name);
    depNames.forEach((depName, depIdx) => {
      const path = ["services", name, "depends_on", Array.isArray(def?.depends_on) ? depIdx : depName];
      if (depName === name) {
        errors.push(toValidationError(locateYamlPath(doc, lineCounter, path), "A service cannot depend on itself"));
        return;
      }
      if (!knownServiceNames.has(depName)) {
        errors.push(
          toValidationError(locateYamlPath(doc, lineCounter, path), `"${depName}" does not match any service in this file or in the target workspace`),
        );
        return;
      }
      const edgeKey = `${name}->${depName}`;
      if (seenEdges.has(edgeKey)) {
        errors.push(toValidationError(locateYamlPath(doc, lineCounter, path), "Duplicate dependency edge"));
        return;
      }
      seenEdges.add(edgeKey);
      service?.dependsOn.push(depName);
    });
  }

  if (errors.length > 0) {
    return { normalized: null, errors };
  }

  const totalDependencies = services.reduce((sum, s) => sum + s.dependsOn.length, 0);
  if (totalDependencies > MAX_DEPENDENCIES_PER_IMPORT) {
    return {
      normalized: null,
      errors: [toValidationError(locateYamlPath(doc, lineCounter, ["services"]), `A single import may define at most ${MAX_DEPENDENCIES_PER_IMPORT} dependencies`)],
    };
  }

  const normalized: NormalizedImport = { domainNames: [targetDomainName], services };
  return { normalized, errors: [] };
}
