import type { Request, Response } from "express";
import * as workspaceService from "./service";
import { createWorkspaceSchema, renameWorkspaceSchema, searchWorkspacesSchema } from "./validators";

export async function create(req: Request, res: Response): Promise<void> {
  const input = createWorkspaceSchema.parse(req.body);
  const workspace = await workspaceService.createWorkspace(req.auth!.userId, input);
  res.status(201).json({ data: workspace });
}

export async function listMine(req: Request, res: Response): Promise<void> {
  const workspaces = await workspaceService.listMyWorkspaces(req.auth!.userId);
  res.status(200).json({ data: workspaces });
}

export async function search(req: Request, res: Response): Promise<void> {
  const { q } = searchWorkspacesSchema.parse(req.query);
  const results = await workspaceService.searchWorkspaces(q);
  res.status(200).json({ data: results });
}

export async function graph(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await workspaceService.getWorkspaceGraph(req.auth!.userId, workspaceId);
  res.status(200).json({ data: result });
}

export async function rename(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const input = renameWorkspaceSchema.parse(req.body);
  const result = await workspaceService.renameWorkspace(workspaceId, input);
  res.status(200).json({ data: result });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await workspaceService.deleteWorkspace(workspaceId);
  res.status(200).json({ data: result });
}

export async function clone(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await workspaceService.cloneWorkspace(workspaceId, req.auth!.userId);
  res.status(201).json({ data: result });
}
