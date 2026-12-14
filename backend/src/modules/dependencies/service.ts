import prisma from "../../config/prisma";
import { ConflictError, ForbiddenError, NotFoundError } from "../../errors/AppError";
import { getWorkspaceRoles } from "../../authz/getWorkspaceRoles";
import { isUniqueConstraintViolation } from "../../utils/prismaErrors";
import { recordActivity } from "../activity/service";
import type { CreateDependencyInput } from "./validators";

interface PublicDependency {
  id: number;
  workspaceId: number;
  sourceId: number;
  targetId: number;
}

interface ServiceWithDomainLead {
  id: number;
  name: string;
  workspaceId: number;
  domain: { leadUserId: number };
}

async function getServiceWithDomainLead(serviceId: number): Promise<ServiceWithDomainLead | null> {
  return prisma.service.findUnique({
    where: { id: serviceId },
    select: { id: true, name: true, workspaceId: true, domain: { select: { leadUserId: true } } },
  });
}

// Shared by create and delete: the caller must specifically lead the source
// OR the target service's domain (04-api-contracts.md §5, ported directly
// from the original's correct rule, Audit §3/§7). Leading either domain
// already implies workspace-level LEAD status (M3's getWorkspaceRoles derives
// LEAD from leading *any* domain in the workspace), so this check alone is
// strictly stronger than -- and makes redundant -- a separate workspace-role
// check.
async function assertLeadsSourceOrTarget(
  callerId: number,
  workspaceId: number,
  source: ServiceWithDomainLead,
  target: ServiceWithDomainLead,
): Promise<void> {
  if (source.domain.leadUserId === callerId || target.domain.leadUserId === callerId) {
    return;
  }
  const roles = await getWorkspaceRoles(callerId, workspaceId);
  if (roles.length === 0) {
    throw new NotFoundError();
  }
  throw new ForbiddenError();
}

export async function createDependency(callerId: number, input: CreateDependencyInput): Promise<PublicDependency> {
  const [source, target] = await Promise.all([
    getServiceWithDomainLead(input.sourceServiceId),
    getServiceWithDomainLead(input.targetServiceId),
  ]);

  // Cross-workspace rejection: a service that doesn't exist, or doesn't
  // belong to the claimed workspace, is treated as not found within this
  // scope -- consistent with this project's general rule of never confirming
  // a resource's existence across a workspace boundary.
  if (!source || source.workspaceId !== input.workspaceId || !target || target.workspaceId !== input.workspaceId) {
    throw new NotFoundError();
  }

  await assertLeadsSourceOrTarget(callerId, input.workspaceId, source, target);

  if (input.sourceServiceId === input.targetServiceId) {
    throw new ConflictError("A service cannot depend on itself");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const dependency = await tx.dependency.create({
        data: { workspaceId: input.workspaceId, sourceId: input.sourceServiceId, targetId: input.targetServiceId },
      });
      await recordActivity(tx, {
        workspaceId: dependency.workspaceId,
        actorId: callerId,
        action: "CREATED",
        entityType: "DEPENDENCY",
        entityId: dependency.id,
        entityName: `${source.name} -> ${target.name}`,
      });
      return { id: dependency.id, workspaceId: dependency.workspaceId, sourceId: dependency.sourceId, targetId: dependency.targetId };
    });
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("This dependency already exists");
    }
    throw err;
  }
}

export async function deleteDependency(callerId: number, dependencyId: number): Promise<{ message: string }> {
  const dependency = await prisma.dependency.findUnique({ where: { id: dependencyId } });
  if (!dependency) {
    throw new NotFoundError();
  }

  const [source, target] = await Promise.all([
    getServiceWithDomainLead(dependency.sourceId),
    getServiceWithDomainLead(dependency.targetId),
  ]);
  if (!source || !target) {
    // Unreachable in practice -- Restrict FKs mean a service referenced by a
    // live dependency row can never have been deleted.
    throw new NotFoundError();
  }

  await assertLeadsSourceOrTarget(callerId, dependency.workspaceId, source, target);

  await prisma.$transaction(async (tx) => {
    await tx.dependency.delete({ where: { id: dependencyId } });
    await recordActivity(tx, {
      workspaceId: dependency.workspaceId,
      actorId: callerId,
      action: "DELETED",
      entityType: "DEPENDENCY",
      entityId: dependency.id,
      entityName: `${source.name} -> ${target.name}`,
    });
  });
  return { message: "Dependency deleted" };
}

export async function listDependencies(
  callerId: number,
  workspaceId: number,
): Promise<{ mine: PublicDependency[]; others: PublicDependency[] }> {
  const dependencies = await prisma.dependency.findMany({
    where: { workspaceId },
    include: {
      source: { select: { domain: { select: { leadUserId: true } } } },
      target: { select: { domain: { select: { leadUserId: true } } } },
    },
  });

  const toPublic = (d: { id: number; workspaceId: number; sourceId: number; targetId: number }): PublicDependency => ({
    id: d.id,
    workspaceId: d.workspaceId,
    sourceId: d.sourceId,
    targetId: d.targetId,
  });

  const isMine = (d: { source: { domain: { leadUserId: number } }; target: { domain: { leadUserId: number } } }) =>
    d.source.domain.leadUserId === callerId || d.target.domain.leadUserId === callerId;

  const mine = dependencies.filter(isMine).map(toPublic);
  const others = dependencies.filter((d) => !isMine(d)).map(toPublic);
  return { mine, others };
}
