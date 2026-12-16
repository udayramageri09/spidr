import type { Request, Response } from "express";
import * as domainService from "./service";
import { changeDomainLeadSchema, createDomainSchema, listDomainsQuerySchema, renameDomainSchema } from "./validators";

export async function create(req: Request, res: Response): Promise<void> {
  const input = createDomainSchema.parse(req.body);
  const domain = await domainService.createDomain(req.auth!.userId, input);
  res.status(201).json({ data: domain });
}

export async function list(req: Request, res: Response): Promise<void> {
  const { workspaceId } = listDomainsQuerySchema.parse(req.query);
  const domains = await domainService.listDomains(req.auth!.userId, workspaceId);
  res.status(200).json({ data: domains });
}

export async function rename(req: Request, res: Response): Promise<void> {
  const domainId = Number(req.params.id);
  const input = renameDomainSchema.parse(req.body);
  const result = await domainService.renameDomain(domainId, input);
  res.status(200).json({ data: result });
}

export async function changeLead(req: Request, res: Response): Promise<void> {
  const domainId = Number(req.params.id);
  const input = changeDomainLeadSchema.parse(req.body);
  const result = await domainService.changeDomainLead(req.auth!.userId, domainId, input);
  res.status(200).json({ data: result });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const domainId = Number(req.params.id);
  const result = await domainService.deleteDomain(domainId);
  res.status(200).json({ data: result });
}
