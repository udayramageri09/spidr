import type { Request, Response } from "express";
import * as demoService from "./service";
import { createDemoSessionSchema } from "./validators";

export async function createSession(req: Request, res: Response): Promise<void> {
  const input = createDemoSessionSchema.parse(req.body);
  const result = await demoService.createDemoSession(input.template);
  res.status(201).json({ data: result });
}
