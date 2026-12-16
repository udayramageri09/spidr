import client from "./client";
import type { JoinWorkspaceResponse, WorkspaceMember } from "../types/api";

export async function joinWorkspace(workspaceId: number, inviteCode: string): Promise<JoinWorkspaceResponse> {
  const res = await client.post<{ data: JoinWorkspaceResponse }>(`/workspaces/${workspaceId}/join`, { inviteCode });
  return res.data.data;
}

export async function listMembers(workspaceId: number, domainId?: number): Promise<WorkspaceMember[]> {
  const res = await client.get<{ data: WorkspaceMember[] }>(`/workspaces/${workspaceId}/members`, {
    params: domainId === undefined ? undefined : { domainId },
  });
  return res.data.data;
}

export async function removeMember(membershipId: number): Promise<{ message: string }> {
  const res = await client.delete<{ data: { message: string } }>(`/workspace-members/${membershipId}`);
  return res.data.data;
}

export async function leaveWorkspace(workspaceId: number): Promise<{ message: string }> {
  const res = await client.post<{ data: { message: string } }>(`/workspaces/${workspaceId}/leave`);
  return res.data.data;
}
