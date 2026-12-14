import { stringify } from "yaml";
import prisma from "../../config/prisma";
import { ConflictError, NotFoundError } from "../../errors/AppError";
import { recordActivity } from "../activity/service";
import { parseDockerCompose } from "./dockerCompose";
import { parseSpidrYaml } from "./spidrYaml";
import type { ImportPreviewResult, NormalizedImport, ParsedImport } from "./types";
import type { ImportRequestInput } from "./validators";

const DEFAULT_COMPOSE_DOMAIN_NAME = "Imported";

async function getExistingServiceNames(workspaceId: number): Promise<Set<string>> {
  const services = await prisma.service.findMany({ where: { workspaceId }, select: { name: true } });
  return new Set(services.map((s) => s.name));
}

function parse(input: ImportRequestInput, existingServiceNames: Set<string>): ParsedImport {
  if (input.format === "spidr-yaml") {
    return parseSpidrYaml(input.content, existingServiceNames);
  }
  return parseDockerCompose(input.content, input.targetDomainName?.trim() || DEFAULT_COMPOSE_DOMAIN_NAME, existingServiceNames);
}

function buildSummary(normalized: NormalizedImport, existingDomainNames: Set<string>) {
  const newDomainCount = normalized.domainNames.filter((name) => !existingDomainNames.has(name)).length;
  const dependenciesToCreate = normalized.services.reduce((sum, s) => sum + s.dependsOn.length, 0);
  return {
    domainsToCreate: newDomainCount,
    domainsReused: normalized.domainNames.length - newDomainCount,
    servicesToCreate: normalized.services.length,
    dependenciesToCreate,
  };
}

export async function previewImport(workspaceId: number, input: ImportRequestInput): Promise<ImportPreviewResult> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new NotFoundError();
  }

  const [existingServiceNames, existingDomains] = await Promise.all([
    getExistingServiceNames(workspaceId),
    prisma.domain.findMany({ where: { workspaceId }, select: { name: true } }),
  ]);
  const existingDomainNames = new Set(existingDomains.map((d) => d.name));

  const parsed = parse(input, existingServiceNames);
  if (!parsed.normalized) {
    return {
      valid: false,
      errors: parsed.errors,
      summary: { domainsToCreate: 0, domainsReused: 0, servicesToCreate: 0, dependenciesToCreate: 0 },
      preview: { domains: [], services: [], dependencies: [] },
    };
  }

  return {
    valid: true,
    errors: [],
    summary: buildSummary(parsed.normalized, existingDomainNames),
    preview: {
      domains: parsed.normalized.domainNames,
      services: parsed.normalized.services.map((s) => ({ name: s.name, domain: s.domainName, type: s.type ?? null, tier: s.tier ?? null })),
      dependencies: parsed.normalized.services.flatMap((s) => s.dependsOn.map((dep) => ({ source: s.name, target: dep }))),
    },
  };
}

export interface ApplyResult {
  domainsCreated: number;
  servicesCreated: number;
  dependenciesCreated: number;
}

// Decision B20: re-validates from scratch -- never trusts a client-cached
// "preview said valid," since the target workspace's domain/service names
// can change in the time between the two calls. Everything below runs in
// one $transaction: any single invalid row aborts the whole import.
export async function applyImport(callerId: number, workspaceId: number, input: ImportRequestInput): Promise<ApplyResult> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new NotFoundError();
  }

  const [existingServiceNames, existingDomains] = await Promise.all([
    getExistingServiceNames(workspaceId),
    prisma.domain.findMany({ where: { workspaceId }, select: { id: true, name: true } }),
  ]);
  const existingDomainIdByName = new Map(existingDomains.map((d) => [d.name, d.id] as const));

  const parsed = parse(input, existingServiceNames);
  if (!parsed.normalized) {
    throw new ConflictError("Import is not valid -- call preview first to see the specific errors");
  }
  const normalized = parsed.normalized;

  return prisma.$transaction(async (tx) => {
    // Existing domains are matched and reused by name; only genuinely new
    // ones are created, with the importing caller as their lead (decision
    // B2's existing "whoever creates a domain becomes its lead" rule).
    const domainIdByName = new Map(existingDomainIdByName);
    let domainsCreated = 0;
    for (const domainName of normalized.domainNames) {
      if (domainIdByName.has(domainName)) {
        continue;
      }
      const domain = await tx.domain.create({ data: { workspaceId, name: domainName, leadUserId: callerId } });
      domainIdByName.set(domainName, domain.id);
      domainsCreated += 1;
    }

    // Sequential create, not createMany, for the same reason cloneWorkspace
    // uses it for domains/services (workspaces/service.ts): each row's
    // generated id is needed immediately to resolve dependsOn references.
    const serviceIdByName = new Map<string, number>();
    for (const serviceDef of normalized.services) {
      const domainId = domainIdByName.get(serviceDef.domainName);
      if (domainId === undefined) {
        // Unreachable: every domainName here comes from normalized.domainNames,
        // which the loop above just fully populated.
        throw new NotFoundError();
      }
      const service = await tx.service.create({
        data: {
          workspaceId,
          domainId,
          name: serviceDef.name,
          type: serviceDef.type,
          tier: serviceDef.tier,
          status: serviceDef.status,
          description: serviceDef.description,
          onCallContact: serviceDef.onCallContact,
          repoUrl: serviceDef.repoUrl,
        },
      });
      serviceIdByName.set(serviceDef.name, service.id);
      await recordActivity(tx, {
        workspaceId,
        actorId: callerId,
        action: "CREATED",
        entityType: "SERVICE",
        entityId: service.id,
        entityName: service.name,
      });
    }

    // A dependsOn target may be a service imported in this same file (already
    // in serviceIdByName) or one that already existed in the workspace before
    // this import ran (parseSpidrYaml/parseDockerCompose already confirmed it
    // resolves to one or the other) -- look up the latter case explicitly.
    const edges: Array<{ sourceId: number; targetId: number }> = [];
    for (const serviceDef of normalized.services) {
      const sourceId = serviceIdByName.get(serviceDef.name);
      if (sourceId === undefined) {
        continue;
      }
      for (const depName of serviceDef.dependsOn) {
        const targetId =
          serviceIdByName.get(depName) ?? (await tx.service.findFirst({ where: { workspaceId, name: depName }, select: { id: true } }))?.id;
        if (targetId === undefined) {
          continue; // unreachable given the parser's own resolution check, kept as defense in depth
        }
        edges.push({ sourceId, targetId });
      }
    }

    if (edges.length > 0) {
      await tx.dependency.createMany({ data: edges.map((e) => ({ workspaceId, sourceId: e.sourceId, targetId: e.targetId })) });
      // createMany returns only a count, not the created rows/ids -- refetch
      // by the exact pairs just inserted (safe: every sourceId here was just
      // created in this same transaction, so none of these edges could have
      // pre-existed) purely to log each one with a readable actorName/entityName.
      const created = await tx.dependency.findMany({
        where: { workspaceId, OR: edges.map((e) => ({ sourceId: e.sourceId, targetId: e.targetId })) },
      });
      for (const dep of created) {
        const [sourceRow, targetRow] = await Promise.all([
          tx.service.findUnique({ where: { id: dep.sourceId }, select: { name: true } }),
          tx.service.findUnique({ where: { id: dep.targetId }, select: { name: true } }),
        ]);
        await recordActivity(tx, {
          workspaceId,
          actorId: callerId,
          action: "CREATED",
          entityType: "DEPENDENCY",
          entityId: dep.id,
          entityName: `${sourceRow?.name ?? dep.sourceId} -> ${targetRow?.name ?? dep.targetId}`,
        });
      }
    }

    return { domainsCreated, servicesCreated: serviceIdByName.size, dependenciesCreated: edges.length };
  });
}

// The inverse of parseSpidrYaml -- round-trip tested (export this workspace,
// re-import the result into a different, empty workspace, compare shapes).
export async function exportWorkspace(workspaceId: number): Promise<{ yaml: string }> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new NotFoundError();
  }

  const domains = await prisma.domain.findMany({
    where: { workspaceId },
    orderBy: { id: "asc" },
    include: {
      services: {
        orderBy: { id: "asc" },
        include: { outgoingEdges: { include: { target: { select: { name: true } } }, orderBy: { id: "asc" } } },
      },
    },
  });

  const doc = {
    version: 1,
    domains: domains.map((domain) => ({
      name: domain.name,
      services: domain.services.map((service) => ({
        name: service.name,
        ...(service.type ? { type: service.type } : {}),
        ...(service.tier ? { tier: service.tier } : {}),
        status: service.status,
        ...(service.description ? { description: service.description } : {}),
        ...(service.onCallContact ? { onCallContact: service.onCallContact } : {}),
        ...(service.repoUrl ? { repoUrl: service.repoUrl } : {}),
        ...(service.outgoingEdges.length > 0 ? { dependsOn: service.outgoingEdges.map((e) => e.target.name) } : {}),
      })),
    })),
  };

  return { yaml: stringify(doc) };
}
