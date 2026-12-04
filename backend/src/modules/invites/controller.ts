import type { Request, Response } from "express";
import * as invitesService from "./service";

export async function list(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await invitesService.getWorkspaceInvites(req.auth!.userId, workspaceId);
  res.status(200).json({ data: result });
}
