import type { Request, Response } from "express";
import * as changeSafetyService from "./changeSafety";
import * as focusSubgraphService from "./focusSubgraph";
import * as healthReportService from "./healthReport";
import * as incidentAnalysisService from "./incidentAnalysis";
import * as pathFinderService from "./pathFinder";
import * as reportExport from "./reportExport";
import {
  changeSafetySchema,
  exportFormatQuerySchema,
  focusSubgraphQuerySchema,
  incidentAnalysisSchema,
  pathFinderQuerySchema,
  whatIfSchema,
} from "./validators";
import * as whatIfService from "./whatIf";

function sendExport<T>(
  res: Response,
  format: "json" | "markdown" | "csv",
  result: T,
  toMarkdown: (result: T) => string,
  toCsv: (result: T) => string,
): void {
  if (format === "markdown") {
    res.status(200).type("text/markdown").send(toMarkdown(result));
    return;
  }
  if (format === "csv") {
    res.status(200).type("text/csv").send(toCsv(result));
    return;
  }
  res.status(200).json({ data: result });
}

export async function incident(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = incidentAnalysisSchema.parse(req.body);
  const result = await incidentAnalysisService.analyzeIncident(workspaceId, input.failedServiceIds);
  res.status(200).json({ data: result });
}

export async function incidentExport(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = incidentAnalysisSchema.parse(req.body);
  const { format } = exportFormatQuerySchema.parse(req.query);
  const result = await incidentAnalysisService.analyzeIncident(workspaceId, input.failedServiceIds);
  sendExport(res, format, result, reportExport.incidentReportToMarkdown, reportExport.incidentReportToCsv);
}

export async function health(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await healthReportService.generateHealthReport(workspaceId);
  res.status(200).json({ data: result });
}

export async function healthExport(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const { format } = exportFormatQuerySchema.parse(req.query);
  const result = await healthReportService.generateHealthReport(workspaceId);
  sendExport(res, format, result, reportExport.healthReportToMarkdown, reportExport.healthReportToCsv);
}

export async function whatIf(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = whatIfSchema.parse(req.body);
  const result = await whatIfService.simulateWhatIf(workspaceId, input.edits);
  res.status(200).json({ data: result });
}

export async function changeSafety(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = changeSafetySchema.parse(req.body);
  const result = await changeSafetyService.checkChangeSafety(workspaceId, input.edit);
  res.status(200).json({ data: result });
}

export async function path(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const query = pathFinderQuerySchema.parse(req.query);
  const result = await pathFinderService.findPathBetween(workspaceId, query.fromServiceId, query.toServiceId);
  res.status(200).json({ data: result });
}

export async function focus(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const query = focusSubgraphQuerySchema.parse(req.query);
  const result = await focusSubgraphService.getFocusSubgraph(workspaceId, query.serviceId, query.hops);
  res.status(200).json({ data: result });
}
