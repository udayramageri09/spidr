import client from "./client";
import type { ActivityPage } from "../types/api";

export interface ListActivityParams {
  limit?: number;
  before?: number;
  entityType?: "SERVICE" | "DEPENDENCY";
  entityId?: number;
}

export async function listActivity(workspaceId: number, params: ListActivityParams = {}): Promise<ActivityPage> {
  const res = await client.get<{ data: ActivityPage }>(`/workspaces/${workspaceId}/activity`, { params });
  return res.data.data;
}
