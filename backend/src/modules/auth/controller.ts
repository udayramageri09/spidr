import type { Request, Response } from "express";
import * as authService from "./service";
import { changePasswordSchema, loginSchema, registerSchema } from "./validators";

// No asyncHandler wrapper needed: Express 5 forwards a rejected handler
// promise to error-handling middleware on its own (decision log B15).

export async function register(req: Request, res: Response): Promise<void> {
  const input = registerSchema.parse(req.body);
  const user = await authService.register(input);
  res.status(201).json({ data: user });
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const result = await authService.login(input);
  res.status(200).json({ data: result });
}

export async function changePassword(req: Request, res: Response): Promise<void> {
  const input = changePasswordSchema.parse(req.body);
  const result = await authService.changePassword(req.auth!.userId, input);
  res.status(200).json({ data: result });
}

export async function deleteMe(req: Request, res: Response): Promise<void> {
  // Safe: `authenticate` is mounted before this handler on this route and
  // guarantees req.auth is set, or the request never reaches here.
  const result = await authService.deleteAccount(req.auth!.userId);
  res.status(200).json({ data: result });
}
