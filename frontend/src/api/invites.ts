import client from "./client";
import type { WorkspaceInvitesView } from "../types/api";

export async function getWorkspaceInvites(workspaceId: number): Promise<WorkspaceInvitesView> {
  const res = await client.get<{ data: WorkspaceInvitesView }>(`/workspaces/${workspaceId}/invites`);
  return res.data.data;
}
