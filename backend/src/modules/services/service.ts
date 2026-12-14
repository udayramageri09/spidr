import prisma from "../../config/prisma";
import { ConflictError, NotFoundError } from "../../errors/AppError";
import { isForeignKeyConstraintViolation, isUniqueConstraintViolation } from "../../utils/prismaErrors";
import { recordActivity } from "../activity/service";
import type { CreateServiceInput, UpdateServiceInput } from "./validators";

export interface PublicService {
  id: number;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  type: string | null;
  tier: string | null;
  description: string | null;
  onCallContact: string | null;
  repoUrl: string | null;
}

interface ServiceRow {
  id: number;
  name: string;
  status: "ACTIVE" | "INACTIVE";
  type: string | null;
  tier: string | null;
  description: string | null;
  onCallContact: string | null;
  repoUrl: string | null;
}

function toPublicService(service: ServiceRow): PublicService {
  return {
    id: service.id,
    name: service.name,
    status: service.status,
    type: service.type,
    tier: service.tier,
    description: service.description,
    onCallContact: service.onCallContact,
    repoUrl: service.repoUrl,
  };
}

export async function createService(callerId: number, input: CreateServiceInput): Promise<PublicService> {
  const domain = await prisma.domain.findUnique({ where: { id: input.domainId } });
  if (!domain) {
    // Defensive -- requireDomainLead already confirmed this domain exists
    // before the request ever reached here.
    throw new NotFoundError();
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const service = await tx.service.create({
        data: {
          workspaceId: domain.workspaceId,
          domainId: input.domainId,
          name: input.name,
          type: input.type,
          tier: input.tier,
          description: input.description,
          onCallContact: input.onCallContact,
          repoUrl: input.repoUrl,
        },
      });
      await recordActivity(tx, {
        workspaceId: service.workspaceId,
        actorId: callerId,
        action: "CREATED",
        entityType: "SERVICE",
        entityId: service.id,
        entityName: service.name,
      });
      return toPublicService(service);
    });
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A service with this name already exists in this workspace");
    }
    throw err;
  }
}

export async function listServices(
  callerId: number,
  workspaceId: number,
): Promise<{ mine: PublicService[]; others: PublicService[] }> {
  const services = await prisma.service.findMany({
    where: { workspaceId },
    include: { domain: { select: { leadUserId: true } } },
  });

  // "mine" mirrors domains' mine/others split: services under domains THIS
  // caller leads, not services they merely created (nothing in the schema
  // tracks a service's creator independently of its domain).
  const mine = services.filter((s) => s.domain.leadUserId === callerId).map(toPublicService);
  const others = services.filter((s) => s.domain.leadUserId !== callerId).map(toPublicService);
  return { mine, others };
}

export async function updateService(callerId: number, serviceId: number, input: UpdateServiceInput): Promise<PublicService> {
  const service = await prisma.service.findUnique({ where: { id: serviceId } });
  if (!service) {
    throw new NotFoundError();
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.service.update({
        where: { id: serviceId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.tier !== undefined ? { tier: input.tier } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.onCallContact !== undefined ? { onCallContact: input.onCallContact } : {}),
          ...(input.repoUrl !== undefined ? { repoUrl: input.repoUrl } : {}),
        },
      });
      await recordActivity(tx, {
        workspaceId: updated.workspaceId,
        actorId: callerId,
        action: "UPDATED",
        entityType: "SERVICE",
        entityId: updated.id,
        entityName: updated.name,
      });
      return toPublicService(updated);
    });
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A service with this name already exists in this workspace");
    }
    throw err;
  }
}

export async function deleteService(callerId: number, serviceId: number): Promise<{ message: string }> {
  const service = await prisma.service.findUnique({ where: { id: serviceId } });
  if (!service) {
    throw new NotFoundError();
  }

  const dependencyCount = await prisma.dependency.count({
    where: { OR: [{ sourceId: serviceId }, { targetId: serviceId }] },
  });
  if (dependencyCount > 0) {
    throw new ConflictError("Remove this service's dependencies before deleting it");
  }

  try {
    await prisma.$transaction(async (tx) => {
      await tx.service.delete({ where: { id: serviceId } });
      await recordActivity(tx, {
        workspaceId: service.workspaceId,
        actorId: callerId,
        action: "DELETED",
        entityType: "SERVICE",
        entityId: service.id,
        entityName: service.name,
      });
    });
  } catch (err) {
    // Defense in depth against the race the count check above can't fully
    // close: a dependency created between the count and this delete would
    // otherwise surface as an unmapped P2003 -> 500.
    if (isForeignKeyConstraintViolation(err)) {
      throw new ConflictError("Remove this service's dependencies before deleting it");
    }
    throw err;
  }
  return { message: "Service deleted" };
}
