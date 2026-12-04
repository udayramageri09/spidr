import { z } from "zod";

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
  type: z.enum(["TEAM", "PERSONAL"]),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

export const renameWorkspaceSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
});
export type RenameWorkspaceInput = z.infer<typeof renameWorkspaceSchema>;

export const searchWorkspacesSchema = z.object({
  q: z.string().trim().min(1, "Search query is required").max(150, "Search query is too long"),
});
export type SearchWorkspacesInput = z.infer<typeof searchWorkspacesSchema>;
