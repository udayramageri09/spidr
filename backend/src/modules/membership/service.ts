import prisma from "../../config/prisma";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../../errors/AppError";
import { findValidInvite } from "../invites/service";
import { isUniqueConstraintViolation } from "../../utils/prismaErrors";

export async function joinWorkspace(
  callerId: number,
  workspaceId: number,
  inviteCode: string,
): Promise<{ role: "DEVELOPER"; domainId: number }> {
  const invite = await findValidInvite({ workspaceId, code: inviteCode, role: "DEVELOPER" });
  if (!invite || invite.domainId === null) {
    // Same generic error as domain creation's lead-invite check -- wrong,
    // expired, and revoked codes are all indistinguishable to the caller
    // (06-security-architecture.md §3).
    throw new UnauthorizedError("Invalid or expired invite code");
  }

  try {
    await prisma.workspaceMember.create({
      data: { workspaceId, domainId: invite.domainId, userId: callerId, role: "DEVELOPER" },
    });
  } catch (err) {
    if (isUniqueConstraintViolation(err)) {
      throw new ConflictError("You are already a member of this domain");
    }
    throw err;
  }

  return { role: "DEVELOPER", domainId: invite.domainId };
}

interface PublicMember {
  id: number;
  userId: number;
  domainId: number;
  role: "LEAD" | "DEVELOPER";
  joinedAt: Date;
}

// Scoped to domains the caller leads (docs/architecture/04-api-contracts.md §7)
// -- the direct fix for the original's canInviteDevelopers, which checked
// role: "LEAD" with no workspace or domain scoping at all (Audit §6).
export async function listMembers(callerId: number, workspaceId: number, domainId?: number): Promise<PublicMember[]> {
  if (domainId !== undefined) {
    const domain = await prisma.domain.findUnique({ where: { id: domainId } });
    if (!domain || domain.workspaceId !== workspaceId) {
      throw new NotFoundError();
    }
    if (domain.leadUserId !== callerId) {
      throw new ForbiddenError();
    }
    return prisma.workspaceMember.findMany({ where: { domainId } });
  }

  const ledDomainIds = (
    await prisma.domain.findMany({ where: { workspaceId, leadUserId: callerId }, select: { id: true } })
  ).map((d) => d.id);
  if (ledDomainIds.length === 0) {
    return [];
  }
  return prisma.workspaceMember.findMany({ where: { domainId: { in: ledDomainIds } } });
}

// The direct fix for the original's `removeDeveloper` bug (Audit §6): the
// surrogate `id` is the only identifier this ever needs -- no workspace or
// domain id to separately get right or conflate.
export async function removeMember(membershipId: number): Promise<{ message: string }> {
  const membership = await prisma.workspaceMember.findUnique({ where: { id: membershipId } });
  if (!membership) {
    throw new NotFoundError();
  }
  await prisma.workspaceMember.delete({ where: { id: membershipId } });
  return { message: "Member removed" };
}
