import client from "./client";
import type {
  CreateWorkspaceResponse,
  ImpactReport,
  WorkspaceGraphResponse,
  WorkspaceListResponse,
  WorkspaceSearchResult,
  WorkspaceType,
} from "../types/api";

export interface CreateWorkspaceInput {
  name: string;
  type: WorkspaceType;
}

export async function createWorkspace(input: CreateWorkspaceInput): Promise<CreateWorkspaceResponse> {
  const res = await client.post<{ data: CreateWorkspaceResponse }>("/workspaces", input);
  return res.data.data;
}

export async function listMyWorkspaces(): Promise<WorkspaceListResponse> {
  const res = await client.get<{ data: WorkspaceListResponse }>("/workspaces");
  return res.data.data;
}

export async function searchWorkspaces(query: string): Promise<WorkspaceSearchResult[]> {
  const res = await client.get<{ data: WorkspaceSearchResult[] }>("/workspaces/search", { params: { q: query } });
  return res.data.data;
}

export async function getWorkspaceGraph(workspaceId: number): Promise<WorkspaceGraphResponse> {
  const res = await client.get<{ data: WorkspaceGraphResponse }>(`/workspaces/${workspaceId}/graph`);
  return res.data.data;
}

export async function renameWorkspace(workspaceId: number, name: string): Promise<{ id: number; name: string }> {
  const res = await client.patch<{ data: { id: number; name: string } }>(`/workspaces/${workspaceId}`, { name });
  return res.data.data;
}

export async function deleteWorkspace(workspaceId: number): Promise<{ message: string }> {
  const res = await client.delete<{ data: { message: string } }>(`/workspaces/${workspaceId}`);
  return res.data.data;
}

export async function cloneWorkspace(workspaceId: number): Promise<{ id: number }> {
  const res = await client.post<{ data: { id: number } }>(`/workspaces/${workspaceId}/clone`);
  return res.data.data;
}

export async function generateImpactReport(workspaceId: number, rootServiceId: number): Promise<ImpactReport> {
  const res = await client.post<{ data: ImpactReport }>(`/workspaces/${workspaceId}/impact-report`, {
    rootServiceId,
  });
  return res.data.data;
}
