import client from "./client";
import type { DependencySummary } from "../types/api";

export interface CreateDependencyInput {
  workspaceId: number;
  sourceServiceId: number;
  targetServiceId: number;
}

export async function createDependency(input: CreateDependencyInput): Promise<DependencySummary> {
  const res = await client.post<{ data: DependencySummary }>("/dependencies", input);
  return res.data.data;
}

export async function deleteDependency(dependencyId: number): Promise<{ message: string }> {
  const res = await client.delete<{ data: { message: string } }>(`/dependencies/${dependencyId}`);
  return res.data.data;
}
