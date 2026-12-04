import { z } from "zod";

export const joinWorkspaceSchema = z.object({
  inviteCode: z.string().trim().min(1, "Invite code is required").max(32),
});
export type JoinWorkspaceInput = z.infer<typeof joinWorkspaceSchema>;

export const listMembersQuerySchema = z.object({
  domainId: z.coerce.number().int().positive().optional(),
});
export type ListMembersQuery = z.infer<typeof listMembersQuerySchema>;
