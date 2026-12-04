import prisma from "../config/prisma";
import type { WorkspaceRole } from "./types";

// The single query that determines what a user can do in a workspace
// (docs/architecture/02-system-architecture.md §4) -- every workspace-scoped
// route derives its access decision from this function's result, never from
// an independent re-derivation.
//
// All three checks run unconditionally, even if the workspace doesn't exist.
// That's deliberate: every one of them is scoped by `workspaceId`, and the
// foreign keys on Domain.workspaceId / WorkspaceMember.workspaceId make a
// nonexistent workspace naturally yield zero rows -- so "workspace doesn't
// exist" and "caller isn't a member" both collapse to the same empty array
// for free, which is exactly the indistinguishable-404 rule decision A1
// requires. There is no `if (!workspace) return []` special case anywhere.
export async function getWorkspaceRoles(userId: number, workspaceId: number): Promise<WorkspaceRole[]> {
  const [workspace, ledDomainCount, membershipCount] = await Promise.all([
    prisma.workspace.findUnique({ where: { id: workspaceId }, select: { ownerId: true } }),
    // LEAD is derived from Domain.leadUserId, scoped to the whole workspace --
    // never a specific domainId (decision B1).
    prisma.domain.count({ where: { workspaceId, leadUserId: userId } }),
    // DEVELOPER is derived from membership existing at all in this workspace;
    // `role` is intentionally not filtered on (decision B1: it's never LEAD in
    // practice -- LEAD never gets a WorkspaceMember row).
    prisma.workspaceMember.count({ where: { workspaceId, userId } }),
  ]);

  const roles: WorkspaceRole[] = [];
  if (workspace?.ownerId === userId) {
    roles.push("OWNER");
  }
  if (ledDomainCount > 0) {
    roles.push("LEAD");
  }
  if (membershipCount > 0) {
    roles.push("DEVELOPER");
  }
  return roles;
}
