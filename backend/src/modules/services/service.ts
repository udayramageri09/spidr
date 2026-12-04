import prisma from "../../config/prisma";
import { ConflictError, NotFoundError } from "../../errors/AppError";
import { isForeignKeyConstraintViolation, isUniqueConstraintViolation } from "../../utils/prismaErrors";
import type { CreateServiceInput, UpdateServiceInput } from "./validators";

interface PublicService {
  id: number;
  name: string;
  status: "ACTIVE" | "INACTIVE";
}

export async function createService(input: CreateServiceInput): Promise<PublicService> {
  const domain = await prisma.domain.findUnique({ where: { id: input.domainId } });
  if (!domain) {
    // Defensive -- requireDomainLead already confirmed this domain exists
    // before the request ever reached here.
    throw new NotFoundError();
  }

  try {
    const service = await prisma.service.create({
      data: { workspaceId: domain.workspaceId, domainId: input.domainId, name: input.name },
    });
    return { id: service.id, name: service.name, status: service.status };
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

  const toPublic = (s: { id: number; name: string; status: "ACTIVE" | "INACTIVE" }): PublicService => ({
    id: s.id,
    name: s.name,
    status: s.status,
  });

  // "mine" mirrors domains' mine/others split: services under domains THIS
  // caller leads, not services they merely created (nothing in the schema
  // tracks a service's creator independently of its domain).
  const mine = services.filter((s) => s.domain.leadUserId === callerId).map(toPublic);
  const others = services.filter((s) => s.domain.leadUserId !== callerId).map(toPublic);
  return { mine, others };
}

export async function updateService(serviceId: number, input: UpdateServiceInput): Promise<PublicService> {
  const service = await prisma.service.findUnique({ where: { id: serviceId } });
  if (!service) {
    throw new NotFoundError();
  }

  try {
    const updated = await prisma.service.update({
      where: { id: serviceId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
    return { id: updated.id, name: updated.name, status: updated.status };
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A service with this name already exists in this workspace");
    }
    throw err;
  }
}

export async function deleteService(serviceId: number): Promise<{ message: string }> {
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
    await prisma.service.delete({ where: { id: serviceId } });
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
