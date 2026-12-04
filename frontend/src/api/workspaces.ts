import client from "./client";
import type { ImpactReport, WorkspaceGraphResponse, WorkspaceListResponse } from "../types/api";

export async function listMyWorkspaces(): Promise<WorkspaceListResponse> {
  const res = await client.get<{ data: WorkspaceListResponse }>("/workspaces");
  return res.data.data;
}

export async function getWorkspaceGraph(workspaceId: number): Promise<WorkspaceGraphResponse> {
  const res = await client.get<{ data: WorkspaceGraphResponse }>(`/workspaces/${workspaceId}/graph`);
  return res.data.data;
}

export async function generateImpactReport(workspaceId: number, rootServiceId: number): Promise<ImpactReport> {
  const res = await client.post<{ data: ImpactReport }>(`/workspaces/${workspaceId}/impact-report`, {
    rootServiceId,
  });
  return res.data.data;
}
