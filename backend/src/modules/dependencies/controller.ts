import type { Request, Response } from "express";
import * as dependencyService from "./service";
import { createDependencySchema, listDependenciesQuerySchema } from "./validators";

export async function create(req: Request, res: Response): Promise<void> {
  const input = createDependencySchema.parse(req.body);
  const dependency = await dependencyService.createDependency(req.auth!.userId, input);
  res.status(201).json({ data: dependency });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const dependencyId = Number(req.params.id);
  const result = await dependencyService.deleteDependency(req.auth!.userId, dependencyId);
  res.status(200).json({ data: result });
}

export async function list(req: Request, res: Response): Promise<void> {
  const { workspaceId } = listDependenciesQuerySchema.parse(req.query);
  const dependencies = await dependencyService.listDependencies(req.auth!.userId, workspaceId);
  res.status(200).json({ data: dependencies });
}
