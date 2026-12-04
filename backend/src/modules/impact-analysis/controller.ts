import type { Request, Response } from "express";
import * as impactAnalysisService from "./service";
import { impactReportSchema } from "./validators";

export async function generateImpactReport(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = impactReportSchema.parse(req.body);
  const report = await impactAnalysisService.generateImpactReport(workspaceId, input.rootServiceId);
  // Decision B9: 200 OK, not 04-api-contracts.md §6's literal 201 -- this is
  // a stateless computation, nothing is created.
  res.status(200).json({ data: report });
}
