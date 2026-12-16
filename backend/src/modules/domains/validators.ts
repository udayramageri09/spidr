import { z } from "zod";

export const createDomainSchema = z.object({
  workspaceId: z.number().int().positive(),
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
  inviteCode: z.string().trim().min(1).max(32).optional(),
});
export type CreateDomainInput = z.infer<typeof createDomainSchema>;

export const renameDomainSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
});
export type RenameDomainInput = z.infer<typeof renameDomainSchema>;

export const listDomainsQuerySchema = z.object({
  workspaceId: z.coerce.number().int().positive(),
});
export type ListDomainsQuery = z.infer<typeof listDomainsQuerySchema>;

export const changeDomainLeadSchema = z.object({
  userId: z.number().int().positive(),
});
export type ChangeDomainLeadInput = z.infer<typeof changeDomainLeadSchema>;
