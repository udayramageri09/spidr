import { z } from "zod";

export const createServiceSchema = z.object({
  domainId: z.number().int().positive(),
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  })
  .refine((data) => data.name !== undefined || data.status !== undefined, {
    message: "At least one of name or status is required",
  });
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = z.object({
  workspaceId: z.coerce.number().int().positive(),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
