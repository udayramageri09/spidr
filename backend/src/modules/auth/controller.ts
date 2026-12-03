import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler";
import * as authService from "./service";
import { loginSchema, registerSchema } from "./validators";

export const register = asyncHandler(async (req: Request, res: Response) => {
  const input = registerSchema.parse(req.body);
  const user = await authService.register(input);
  res.status(201).json({ data: user });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const input = loginSchema.parse(req.body);
  const result = await authService.login(input);
  res.status(200).json({ data: result });
});

export const deleteMe = asyncHandler(async (req: Request, res: Response) => {
  // Safe: `authenticate` is mounted before this handler on this route and
  // guarantees req.auth is set, or the request never reaches here.
  const result = await authService.deleteAccount(req.auth!.userId);
  res.status(200).json({ data: result });
});
