import { z } from "zod";

export const createDependencySchema = z.object({
  workspaceId: z.number().int().positive(),
  sourceServiceId: z.number().int().positive(),
  targetServiceId: z.number().int().positive(),
});
export type CreateDependencyInput = z.infer<typeof createDependencySchema>;

export const listDependenciesQuerySchema = z.object({
  workspaceId: z.coerce.number().int().positive(),
});
export type ListDependenciesQuery = z.infer<typeof listDependenciesQuerySchema>;
