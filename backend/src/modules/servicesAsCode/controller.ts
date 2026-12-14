import type { Request, Response } from "express";
import * as service from "./service";
import { importRequestSchema } from "./validators";

export async function preview(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = importRequestSchema.parse(req.body);
  const result = await service.previewImport(workspaceId, input);
  res.status(200).json({ data: result });
}

export async function apply(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = importRequestSchema.parse(req.body);
  const result = await service.applyImport(req.auth!.userId, workspaceId, input);
  res.status(201).json({ data: result });
}

export async function exportYaml(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await service.exportWorkspace(workspaceId);
  res.status(200).json({ data: result });
}
