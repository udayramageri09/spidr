import type { Request, Response } from "express";
import * as membershipService from "./service";
import { joinWorkspaceSchema, listMembersQuerySchema } from "./validators";

export async function join(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const { inviteCode } = joinWorkspaceSchema.parse(req.body);
  const result = await membershipService.joinWorkspace(req.auth!.userId, workspaceId, inviteCode);
  res.status(201).json({ data: result });
}

export async function list(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const { domainId } = listMembersQuerySchema.parse(req.query);
  const members = await membershipService.listMembers(req.auth!.userId, workspaceId, domainId);
  res.status(200).json({ data: members });
}

export async function remove(req: Request, res: Response): Promise<void> {
  const membershipId = Number(req.params.id);
  const result = await membershipService.removeMember(membershipId);
  res.status(200).json({ data: result });
}

export async function leave(req: Request, res: Response): Promise<void> {
  const workspaceId = Number(req.params.id);
  const result = await membershipService.leaveWorkspace(req.auth!.userId, workspaceId);
  res.status(200).json({ data: result });
}
