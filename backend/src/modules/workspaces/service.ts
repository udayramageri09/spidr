import prisma from "../../config/prisma";
import { ConflictError, NotFoundError } from "../../errors/AppError";
import { getWorkspaceRoles } from "../../authz/getWorkspaceRoles";
import { createInvite } from "../invites/service";
import { isForeignKeyConstraintViolation, isUniqueConstraintViolation } from "../../utils/prismaErrors";
import type { CreateWorkspaceInput, RenameWorkspaceInput } from "./validators";

interface PublicWorkspace {
  id: number;
  name: string;
  type: "TEAM" | "PERSONAL";
  ownerId: number;
  createdAt: Date;
}

export async function createWorkspace(ownerId: number, input: CreateWorkspaceInput): Promise<{
  id: number;
  name: string;
  type: "TEAM" | "PERSONAL";
  leadInviteCode?: string;
}> {
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.type === "TEAM") {
        // Decision A3: application-level check inside the creation transaction
        // (option 1) -- TEAM names are meant to be globally unique for
        // discoverability via search, but MySQL/Prisma has no native partial
        // unique index to enforce this at the DB level for one `type` value
        // only. The residual TOCTOU race is an accepted, documented risk.
        const existing = await tx.workspace.findFirst({ where: { name: input.name, type: "TEAM" } });
        if (existing) {
          throw new ConflictError("A team workspace with this name already exists");
        }
      }

      const workspace = await tx.workspace.create({
        data: { name: input.name, type: input.type, ownerId },
      });

      if (input.type === "PERSONAL") {
        return { id: workspace.id, name: workspace.name, type: workspace.type };
      }

      // TEAM: a lead invite code is generated in the same transaction as the
      // workspace itself -- there is no window where a TEAM workspace exists
      // with no way for anyone else to ever join it as a lead.
      const invite = await createInvite(tx, {
        workspaceId: workspace.id,
        domainId: null,
        role: "LEAD",
      });

      return { id: workspace.id, name: workspace.name, type: workspace.type, leadInviteCode: invite.code };
    });
  } catch (err) {
    // PERSONAL-type collisions are caught here (uq_workspace_owner_name_type);
    // TEAM-type collisions are already thrown as ConflictError above and pass
    // through untouched.
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A workspace with this name already exists");
    }
    throw err;
  }
}

export async function listMyWorkspaces(userId: number): Promise<{ personal: PublicWorkspace[]; team: PublicWorkspace[] }> {
  const [ledDomains, memberships] = await Promise.all([
    prisma.domain.findMany({ where: { leadUserId: userId }, select: { workspaceId: true } }),
    prisma.workspaceMember.findMany({ where: { userId }, select: { workspaceId: true } }),
  ]);
  const accessibleWorkspaceIds = [
    ...ledDomains.map((d) => d.workspaceId),
    ...memberships.map((m) => m.workspaceId),
  ];

  const [personal, team] = await Promise.all([
    prisma.workspace.findMany({ where: { ownerId: userId, type: "PERSONAL" } }),
    prisma.workspace.findMany({
      where: {
        type: "TEAM",
        OR: [{ ownerId: userId }, { id: { in: accessibleWorkspaceIds } }],
      },
    }),
  ]);

  return { personal, team };
}

export async function searchWorkspaces(query: string): Promise<Array<{ id: number; name: string; type: "TEAM" | "PERSONAL" }>> {
  // Search is intentionally over TEAM workspaces discoverable-by-name only
  // (docs/architecture/04-api-contracts.md §2) -- never ownerId in the
  // response (Audit §9: the original exposed owner_user_id here).
  return prisma.workspace.findMany({
    where: { type: "TEAM", name: { contains: query } },
    select: { id: true, name: true, type: true },
  });
}

export async function getWorkspaceGraph(userId: number, workspaceId: number) {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    // Unreachable in practice -- requireWorkspaceRole already confirmed the
    // workspace exists and the caller has a role in it before this runs.
    throw new NotFoundError();
  }

  const [roles, services, dependencies] = await Promise.all([
    getWorkspaceRoles(userId, workspaceId),
    prisma.service.findMany({ where: { workspaceId } }),
    prisma.dependency.findMany({ where: { workspaceId } }),
  ]);

  return {
    id: workspace.id,
    name: workspace.name,
    type: workspace.type,
    roles,
    nodes: services.map((service) => ({
      id: service.id,
      name: service.name,
      domainId: service.domainId,
      status: service.status,
      // M14: the service detail drawer reads these -- decision B17's
      // metadata fields existed since M12 but had no frontend consumer
      // until now, so this mapping never surfaced them.
      type: service.type,
      tier: service.tier,
      description: service.description,
      onCallContact: service.onCallContact,
      repoUrl: service.repoUrl,
    })),
    edges: dependencies.map((dependency) => ({
      id: dependency.id,
      sourceId: dependency.sourceId,
      targetId: dependency.targetId,
    })),
  };
}

export async function renameWorkspace(workspaceId: number, input: RenameWorkspaceInput): Promise<{ id: number; name: string }> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new NotFoundError();
  }

  if (workspace.type === "TEAM") {
    const existing = await prisma.workspace.findFirst({
      where: { name: input.name, type: "TEAM", id: { not: workspaceId } },
    });
    if (existing) {
      throw new ConflictError("A team workspace with this name already exists");
    }
  }

  try {
    const updated = await prisma.workspace.update({ where: { id: workspaceId }, data: { name: input.name } });
    return { id: updated.id, name: updated.name };
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A workspace with this name already exists");
    }
    throw err;
  }
}

export async function deleteWorkspace(workspaceId: number): Promise<{ message: string }> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    throw new NotFoundError();
  }

  if (workspace.type === "TEAM") {
    const domainCount = await prisma.domain.count({ where: { workspaceId } });
    if (domainCount > 0) {
      throw new ConflictError("Delete or reassign this workspace's domains before deleting it");
    }
    // No domains means no services, memberships, or dependencies either (all
    // are FK-scoped to a domain or require one transitively) -- WorkspaceInvite
    // rows cascade automatically on workspace delete.
    try {
      await prisma.workspace.delete({ where: { id: workspaceId } });
    } catch (err) {
      // Defense in depth: a domain created between the count check above and
      // this delete would otherwise surface as an unmapped P2003 -> 500.
      if (isForeignKeyConstraintViolation(err)) {
        throw new ConflictError("Delete or reassign this workspace's domains before deleting it");
      }
      throw err;
    }
    return { message: "Workspace deleted" };
  }

  // PERSONAL: explicit, transactional cleanup of the Restrict-FK children
  // (docs/architecture/03-database-design.md §6) -- membership/invite rows
  // cascade automatically once the workspace itself is deleted.
  await prisma.$transaction([
    prisma.dependency.deleteMany({ where: { workspaceId } }),
    prisma.service.deleteMany({ where: { workspaceId } }),
    prisma.domain.deleteMany({ where: { workspaceId } }),
    prisma.workspace.delete({ where: { id: workspaceId } }),
  ]);
  return { message: "Workspace deleted" };
}

export async function cloneWorkspace(sourceWorkspaceId: number, callerId: number): Promise<{ id: number }> {
  const source = await prisma.workspace.findUnique({ where: { id: sourceWorkspaceId } });
  if (!source) {
    throw new NotFoundError();
  }

  // Cloning exists to copy a shared TEAM workspace into your own PERSONAL
  // sandbox (CLAUDE.md §6) -- a PERSONAL source is already a single person's
  // workspace, so "cloning" it would just duplicate it under a new name, not
  // serve any real product purpose. Well-formed request, caller has access,
  // but the operation doesn't make sense for this resource's current type --
  // the same class of business-rule rejection as TEAM-delete-while-domains-exist.
  if (source.type !== "TEAM") {
    throw new ConflictError("Only TEAM workspaces can be cloned");
  }

  const cloneName = `${source.name} - Personal`;

  return prisma.$transaction(async (tx) => {
    // B10: re-cloning replaces the caller's existing clone of the same name,
    // rather than erroring or duplicating.
    const existingClone = await tx.workspace.findFirst({
      where: { ownerId: callerId, name: cloneName, type: "PERSONAL" },
    });
    if (existingClone) {
      await tx.dependency.deleteMany({ where: { workspaceId: existingClone.id } });
      await tx.service.deleteMany({ where: { workspaceId: existingClone.id } });
      await tx.domain.deleteMany({ where: { workspaceId: existingClone.id } });
      await tx.workspace.delete({ where: { id: existingClone.id } });
    }

    const clone = await tx.workspace.create({
      data: { name: cloneName, type: "PERSONAL", ownerId: callerId },
    });

    // Domains and services stay sequential create, not createMany: each new
    // row's id is needed immediately to build the next step's id-remap, and
    // createMany doesn't return generated ids on MySQL (01-source-reuse-
    // assessment.md §4). Measured at ~200 services (M8, docs/learning/09-
    // workspace-cloning.md): sequential create is ~1.4s total -- real, but
    // acceptable for an infrequent, synchronous admin action at this
    // project's realistic scale, and the alternative (createMany + a
    // follow-up findMany matched back by each row's unique name) trades that
    // ~1.3s saving for a riskier, more complex remap. Not worth it here.
    const sourceDomains = await tx.domain.findMany({ where: { workspaceId: sourceWorkspaceId } });
    const domainIdMap = new Map<number, number>();
    for (const domain of sourceDomains) {
      // The clone is a PERSONAL workspace with one owner -- that owner leads
      // every domain in it, same as any other PERSONAL workspace (decision B2).
      const newDomain = await tx.domain.create({
        data: { workspaceId: clone.id, name: domain.name, leadUserId: callerId },
      });
      domainIdMap.set(domain.id, newDomain.id);
    }

    const sourceServices = await tx.service.findMany({ where: { workspaceId: sourceWorkspaceId } });
    const serviceIdMap = new Map<number, number>();
    for (const service of sourceServices) {
      const newDomainId = domainIdMap.get(service.domainId);
      if (newDomainId === undefined) {
        continue;
      }
      const newService = await tx.service.create({
        data: { workspaceId: clone.id, domainId: newDomainId, name: service.name, status: service.status },
      });
      serviceIdMap.set(service.id, newService.id);
    }

    // Dependencies DO use createMany: unlike domains/services, nothing
    // downstream in this transaction needs a cloned dependency's own id, so
    // there's no id-remap step that needs generated ids back -- both of
    // createMany's ids are already known (serviceIdMap) before the insert.
    // Measured at ~400 dependencies (M8): sequential create took ~2.9s,
    // createMany ~0.1s -- a clear win with no added complexity, so it's not
    // a case of optimizing without evidence.
    const sourceDependencies = await tx.dependency.findMany({ where: { workspaceId: sourceWorkspaceId } });
    const clonedEdges = sourceDependencies
      .map((dependency) => ({
        sourceId: serviceIdMap.get(dependency.sourceId),
        targetId: serviceIdMap.get(dependency.targetId),
      }))
      .filter((edge): edge is { sourceId: number; targetId: number } => edge.sourceId !== undefined && edge.targetId !== undefined)
      .map((edge) => ({ workspaceId: clone.id, sourceId: edge.sourceId, targetId: edge.targetId }));
    if (clonedEdges.length > 0) {
      await tx.dependency.createMany({ data: clonedEdges });
    }

    return { id: clone.id };
  });
}
