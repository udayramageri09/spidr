import client from "./client";
import type { ImportApplyResult, ImportPreviewResult } from "../types/api";

export interface ImportRequestInput {
  format: "spidr-yaml" | "docker-compose";
  content: string;
  targetDomainName?: string;
}

export async function previewImport(workspaceId: number, input: ImportRequestInput): Promise<ImportPreviewResult> {
  const res = await client.post<{ data: ImportPreviewResult }>(`/workspaces/${workspaceId}/import/preview`, input);
  return res.data.data;
}

export async function applyImport(workspaceId: number, input: ImportRequestInput): Promise<ImportApplyResult> {
  const res = await client.post<{ data: ImportApplyResult }>(`/workspaces/${workspaceId}/import/apply`, input);
  return res.data.data;
}

export async function exportWorkspaceYaml(workspaceId: number): Promise<string> {
  const res = await client.get<{ data: { yaml: string } }>(`/workspaces/${workspaceId}/export`);
  return res.data.data.yaml;
}
