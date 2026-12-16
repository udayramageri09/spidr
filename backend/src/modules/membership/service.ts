import prisma from "../../config/prisma";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from "../../errors/AppError";
import { findValidInvite } from "../invites/service";
import { recordActivity } from "../activity/service";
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

// B6: self-service -- the caller leaves, no membership id in the request.
// The route gates with requireWorkspaceRole(["OWNER","LEAD","DEVELOPER"]), so
// a non-member never reaches this function at all (decision A1's
// indistinguishable 404 is already enforced before this runs); every check
// below is a business rule about a confirmed member's *current* role, not an
// existence check.
export async function leaveWorkspace(callerId: number, workspaceId: number): Promise<{ message: string }> {
  const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } });
  if (!workspace) {
    // Defensive -- requireWorkspaceRole already confirmed this workspace exists.
    throw new NotFoundError();
  }

  // A PERSONAL workspace has exactly one owner and no WorkspaceMember rows at
  // all (decision B2) -- "leaving" it isn't a different operation from
  // deleting it, so this is rejected before even checking who the caller is.
  if (workspace.type === "PERSONAL") {
    throw new ConflictError("Personal workspaces cannot be left");
  }

  if (workspace.ownerId === callerId) {
    throw new ConflictError("The workspace owner cannot leave. Delete the workspace instead.");
  }

  // LEAD is derived from Domain.leadUserId, not a WorkspaceMember row
  // (decision B1) -- a lead who has no membership row at all could otherwise
  // slip through the deleteMany below having never actually left anything.
  const ledDomains = await prisma.domain.findMany({
    where: { workspaceId, leadUserId: callerId },
    select: { name: true },
  });
  if (ledDomains.length > 0) {
    const names = ledDomains.map((domain) => domain.name).join(", ");
    const noun = ledDomains.length === 1 ? "that domain" : "those domains";
    throw new ConflictError(`You lead ${names}. Hand off the lead role for ${noun} before leaving this workspace.`);
  }

  return prisma.$transaction(async (tx) => {
    const caller = await tx.user.findUnique({ where: { id: callerId }, select: { name: true } });
    // A TEAM member can hold one WorkspaceMember row per domain they've
    // joined (joinWorkspace, above) -- leaving the workspace removes all of
    // them in one action, not just one.
    await tx.workspaceMember.deleteMany({ where: { workspaceId, userId: callerId } });
    await recordActivity(tx, {
      workspaceId,
      actorId: callerId,
      action: "DELETED",
      entityType: "WORKSPACE_MEMBER",
      entityId: callerId,
      entityName: caller?.name ?? "Unknown",
    });
    return { message: "You have left the workspace" };
  });
}
