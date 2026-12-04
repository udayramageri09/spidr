import type { MemberRole, PrismaClient, WorkspaceInvite } from "@prisma/client";
import prisma from "../../config/prisma";
import { generateInviteCode, inviteExpiresAt } from "../../utils/inviteCode";
import { rolesSatisfy } from "../../authz/requireRole";
import { getWorkspaceRoles } from "../../authz/getWorkspaceRoles";

type TxClient = Pick<PrismaClient, "workspaceInvite">;

interface CreateInviteInput {
  workspaceId: number;
  domainId: number | null;
  role: MemberRole;
}

// Shared by workspace creation (a workspace-scoped LEAD invite, domainId null)
// and domain creation (a domain-scoped DEVELOPER invite) -- one place that
// knows how an invite row is built, instead of duplicating code generation
// and expiry logic at every call site.
export async function createInvite(tx: TxClient, input: CreateInviteInput): Promise<WorkspaceInvite> {
  return tx.workspaceInvite.create({
    data: {
      workspaceId: input.workspaceId,
      domainId: input.domainId,
      role: input.role,
      code: generateInviteCode(),
      expiresAt: inviteExpiresAt(),
    },
  });
}

interface FindValidInviteInput {
  workspaceId: number;
  code: string;
  role: MemberRole;
}

// The one place that decides whether a presented code is currently usable.
// Wrong code, right code but wrong role, expired, and revoked all fail this
// check identically -- the caller maps that to the same generic error
// regardless of which specific reason it was (docs/architecture/
// 06-security-architecture.md §3: "no distinction, to avoid confirming a
// code once existed").
export async function findValidInvite(input: FindValidInviteInput): Promise<WorkspaceInvite | null> {
  return prisma.workspaceInvite.findFirst({
    where: {
      workspaceId: input.workspaceId,
      code: input.code,
      role: input.role,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
  });
}

function isActive(invite: { revokedAt: Date | null; expiresAt: Date | null }): boolean {
  return invite.revokedAt === null && (invite.expiresAt === null || invite.expiresAt > new Date());
}

export interface WorkspaceInvitesView {
  leadInviteCode?: string;
  developerInviteCodes: Array<{ domainId: number; domainName: string; code: string }>;
}

// GET /api/workspaces/:id/invites (docs/architecture/04-api-contracts.md §7):
// an OWNER sees the workspace's lead invite code; a LEAD sees developer codes
// only for the domains THEY lead -- a lead of domain A never sees domain B's
// code, by construction (the query is scoped to their own led domains, not
// filtered after the fact).
export async function getWorkspaceInvites(callerId: number, workspaceId: number): Promise<WorkspaceInvitesView> {
  const roles = await getWorkspaceRoles(callerId, workspaceId);

  let leadInviteCode: string | undefined;
  if (rolesSatisfy(roles, ["OWNER"])) {
    const invites = await prisma.workspaceInvite.findMany({
      where: { workspaceId, domainId: null, role: "LEAD" },
    });
    leadInviteCode = invites.find(isActive)?.code;
  }

  const ledDomains = await prisma.domain.findMany({
    where: { workspaceId, leadUserId: callerId },
    select: { id: true, name: true },
  });
  const ledDomainIds = ledDomains.map((d) => d.id);

  const developerInvites =
    ledDomainIds.length === 0
      ? []
      : await prisma.workspaceInvite.findMany({
          where: { workspaceId, domainId: { in: ledDomainIds }, role: "DEVELOPER" },
        });

  const developerInviteCodes = developerInvites.filter(isActive).map((invite) => {
    const domain = ledDomains.find((d) => d.id === invite.domainId);
    return { domainId: invite.domainId as number, domainName: domain?.name ?? "", code: invite.code };
  });

  return { leadInviteCode, developerInviteCodes };
}
