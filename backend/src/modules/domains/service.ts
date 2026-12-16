import prisma from "../../config/prisma";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "../../errors/AppError";
import { getWorkspaceRoles } from "../../authz/getWorkspaceRoles";
import { rolesSatisfy } from "../../authz/requireRole";
import { createInvite, findValidInvite } from "../invites/service";
import { recordActivity } from "../activity/service";
import { isForeignKeyConstraintViolation, isUniqueConstraintViolation } from "../../utils/prismaErrors";
import type { ChangeDomainLeadInput, CreateDomainInput, RenameDomainInput } from "./validators";

export async function createDomain(
  callerId: number,
  input: CreateDomainInput,
): Promise<{ id: number; name: string; developerInviteCode?: string }> {
  const roles = await getWorkspaceRoles(callerId, input.workspaceId);

  // Decision B3's "join-as-lead" flow: an existing OWNER/LEAD may create a
  // domain directly; anyone else needs a valid, unexpired, unrevoked lead
  // invite code for this exact workspace -- the code is a credential that
  // works regardless of the caller's current role (even a DEVELOPER can
  // become the lead of a brand-new domain this way).
  if (!rolesSatisfy(roles, ["OWNER", "LEAD"])) {
    if (input.inviteCode) {
      const invite = await findValidInvite({ workspaceId: input.workspaceId, code: input.inviteCode, role: "LEAD" });
      if (!invite) {
        // Deliberately the same generic error regardless of *why* the code
        // didn't work (wrong, expired, revoked) -- 06-security-architecture.md
        // §3: "no distinction, to avoid confirming a code once existed."
        throw new UnauthorizedError("Invalid or expired invite code");
      }
      // Valid code -- fall through and create the domain as its lead.
    } else if (roles.length === 0) {
      throw new NotFoundError();
    } else {
      throw new ForbiddenError();
    }
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.domain.findFirst({ where: { workspaceId: input.workspaceId, name: input.name } });
      if (existing) {
        throw new ConflictError("A domain with this name already exists in this workspace");
      }

      const domain = await tx.domain.create({
        data: { workspaceId: input.workspaceId, name: input.name, leadUserId: callerId },
      });

      // Every domain needs a way for developers to join it -- generated in
      // the same transaction as the domain itself, same reasoning as a TEAM
      // workspace's lead invite code.
      const invite = await createInvite(tx, {
        workspaceId: input.workspaceId,
        domainId: domain.id,
        role: "DEVELOPER",
      });

      return { id: domain.id, name: domain.name, developerInviteCode: invite.code };
    });
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A domain with this name already exists in this workspace");
    }
    throw err;
  }
}

export async function listDomains(
  callerId: number,
  workspaceId: number,
): Promise<{ mine: Array<{ id: number; name: string; leadUserId: number }>; others: Array<{ id: number; name: string; leadUserId: number }> }> {
  const domains = await prisma.domain.findMany({
    where: { workspaceId },
    select: { id: true, name: true, leadUserId: true },
  });
  const mine = domains.filter((d) => d.leadUserId === callerId);
  const others = domains.filter((d) => d.leadUserId !== callerId);
  return { mine, others };
}

export async function renameDomain(domainId: number, input: RenameDomainInput): Promise<{ id: number; name: string }> {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) {
    throw new NotFoundError();
  }

  const existing = await prisma.domain.findFirst({
    where: { workspaceId: domain.workspaceId, name: input.name, id: { not: domainId } },
  });
  if (existing) {
    throw new ConflictError("A domain with this name already exists in this workspace");
  }

  try {
    const updated = await prisma.domain.update({ where: { id: domainId }, data: { name: input.name } });
    return { id: updated.id, name: updated.name };
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("A domain with this name already exists in this workspace");
    }
    throw err;
  }
}

// B5, widened from the decision log's original "OWNER only" to "the current
// lead or the OWNER" -- the route's `requireDomainLead(resolver, ["OWNER"])`
// gate already enforces that pairing (the same one DELETE /domains/:id
// uses for decision B4), so changing *who* may hand off the lead role is a
// one-line route change, not new authorization logic. Recorded as a
// deviation in the decision log, not silently done.
export async function changeDomainLead(
  callerId: number,
  domainId: number,
  input: ChangeDomainLeadInput,
): Promise<{ id: number; name: string; leadUserId: number }> {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) {
    // Defensive -- requireDomainLead already confirmed this domain exists.
    throw new NotFoundError();
  }

  if (input.userId === domain.leadUserId) {
    // Same instinct as the self-dependency/duplicate-dependency rejections in
    // dependencies/service.ts: the requested end state already holds, which
    // is a conflict with the current state, not a malformed request.
    throw new ConflictError("This user is already the lead of this domain");
  }

  // "Current workspace member" reuses getWorkspaceRoles rather than checking
  // WorkspaceMember directly -- the OWNER and any other domain's LEAD are
  // just as much "a member of this workspace" as a WorkspaceMember row
  // holder (decision B1: LEAD never gets one), and all three are legitimate
  // targets to hand a domain's lead role to.
  const newLeadRoles = await getWorkspaceRoles(input.userId, domain.workspaceId);
  if (newLeadRoles.length === 0) {
    throw new ValidationError("The new lead must be a current member of this workspace");
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.domain.update({ where: { id: domainId }, data: { leadUserId: input.userId } });
    await recordActivity(tx, {
      workspaceId: domain.workspaceId,
      actorId: callerId,
      action: "UPDATED",
      entityType: "DOMAIN",
      entityId: domain.id,
      entityName: domain.name,
    });
    return { id: updated.id, name: updated.name, leadUserId: updated.leadUserId };
  });
}

export async function deleteDomain(domainId: number): Promise<{ message: string }> {
  const domain = await prisma.domain.findUnique({ where: { id: domainId } });
  if (!domain) {
    throw new NotFoundError();
  }

  const serviceCount = await prisma.service.count({ where: { domainId } });
  if (serviceCount > 0) {
    throw new ConflictError("Delete or move this domain's services before deleting it");
  }

  try {
    await prisma.domain.delete({ where: { id: domainId } });
  } catch (err) {
    // Defense in depth against the race the count check above can't fully
    // close: a service created between the count and this delete would
    // otherwise surface as an unmapped P2003 -> 500.
    if (isForeignKeyConstraintViolation(err)) {
      throw new ConflictError("Delete or move this domain's services before deleting it");
    }
    throw err;
  }
  return { message: "Domain deleted" };
}
