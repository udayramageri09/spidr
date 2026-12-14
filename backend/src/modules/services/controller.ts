import type { Request, Response } from "express";
import * as serviceService from "./service";
import { createServiceSchema, listServicesQuerySchema, updateServiceSchema } from "./validators";

export async function create(req: Request, res: Response): Promise<void> {
  const input = createServiceSchema.parse(req.body);
  const service = await serviceService.createService(req.auth!.userId, input);
  res.status(201).json({ data: service });
}

export async function list(req: Request, res: Response): Promise<void> {
  const { workspaceId } = listServicesQuerySchema.parse(req.query);
  const services = await serviceService.listServices(req.auth!.userId, workspaceId);
  res.status(200).json({ data: services });
}

export async function update(req: Request, res: Response): Promise<void> {
  const serviceId = Number(req.params.id);
  const input = updateServiceSchema.parse(req.body);
  const result = await serviceService.updateService(req.auth!.userId, serviceId, input);
  res.status(200).json({ data: result });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const serviceId = Number(req.params.id);
  const result = await serviceService.deleteService(req.auth!.userId, serviceId);
  res.status(200).json({ data: result });
}
