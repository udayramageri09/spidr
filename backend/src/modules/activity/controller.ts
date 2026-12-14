import type { Request, Response } from "express";
import * as activityService from "./service";
import { listActivityQuerySchema } from "./validators";

export async function list(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const query = listActivityQuerySchema.parse(req.query);
  const page = await activityService.listActivity(workspaceId, query);
  res.status(200).json({ data: page });
}
