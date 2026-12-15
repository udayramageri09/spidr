import client from "./client";
import type {
  ChangeSafetyResult,
  ExportFormat,
  FocusSubgraphResult,
  GraphMetrics,
  HealthReportResult,
  IncidentAnalysisResult,
  PathFinderResult,
  WhatIfEdit,
  WhatIfResult,
} from "../types/api";

export async function postIncident(workspaceId: number, failedServiceIds: number[]): Promise<IncidentAnalysisResult> {
  const res = await client.post<{ data: IncidentAnalysisResult }>(`/workspaces/${workspaceId}/analysis/incident`, {
    failedServiceIds,
  });
  return res.data.data;
}

// Markdown/CSV come back as raw text (not the usual `{ data }` envelope --
// see backend/src/modules/analysis/controller.ts's sendExport), so this
// returns the exact response body for any format, letting the caller decide
// what to do with it (download as-is, or JSON.parse it themselves for "json").
export async function exportIncident(workspaceId: number, failedServiceIds: number[], format: ExportFormat): Promise<string> {
  const res = await client.post<string>(
    `/workspaces/${workspaceId}/analysis/incident/export`,
    { failedServiceIds },
    { params: { format }, responseType: "text", transformResponse: (data: string) => data },
  );
  return res.data;
}

export async function getHealth(workspaceId: number): Promise<HealthReportResult> {
  const res = await client.get<{ data: HealthReportResult }>(`/workspaces/${workspaceId}/analysis/health`);
  return res.data.data;
}

export async function exportHealth(workspaceId: number, format: ExportFormat): Promise<string> {
  const res = await client.get<string>(`/workspaces/${workspaceId}/analysis/health/export`, {
    params: { format },
    responseType: "text",
    transformResponse: (data: string) => data,
  });
  return res.data;
}

export async function postWhatIf(workspaceId: number, edits: WhatIfEdit[]): Promise<WhatIfResult> {
  const res = await client.post<{ data: WhatIfResult }>(`/workspaces/${workspaceId}/analysis/what-if`, { edits });
  return res.data.data;
}

export async function postChangeSafety(workspaceId: number, edit: WhatIfEdit): Promise<ChangeSafetyResult> {
  const res = await client.post<{ data: ChangeSafetyResult }>(`/workspaces/${workspaceId}/analysis/change-safety`, { edit });
  return res.data.data;
}

export async function getPath(workspaceId: number, fromServiceId: number, toServiceId: number): Promise<PathFinderResult> {
  const res = await client.get<{ data: PathFinderResult }>(`/workspaces/${workspaceId}/analysis/path`, {
    params: { fromServiceId, toServiceId },
  });
  return res.data.data;
}

export async function getFocus(workspaceId: number, serviceId: number, hops: number): Promise<FocusSubgraphResult> {
  const res = await client.get<{ data: FocusSubgraphResult }>(`/workspaces/${workspaceId}/analysis/focus`, {
    params: { serviceId, hops },
  });
  return res.data.data;
}

export type { GraphMetrics };
