import client from "./client";
import type { WorkspaceGraphResponse, WorkspaceListResponse } from "../types/api";

export async function listMyWorkspaces(): Promise<WorkspaceListResponse> {
  const res = await client.get<{ data: WorkspaceListResponse }>("/workspaces");
  return res.data.data;
}

export async function getWorkspaceGraph(workspaceId: number): Promise<WorkspaceGraphResponse> {
  const res = await client.get<{ data: WorkspaceGraphResponse }>(`/workspaces/${workspaceId}/graph`);
  return res.data.data;
}
