import { z } from "zod";

// Decision B17 -- all five are optional on both create and update; none has a
// default, so a caller that never sends them sees exactly the pre-M12
// behavior. Shared between create/update rather than duplicated.
const serviceTypeSchema = z.enum(["API", "DATABASE", "CACHE", "QUEUE", "WORKER", "EXTERNAL", "FRONTEND"]);
const serviceTierSchema = z.enum(["CRITICAL", "HIGH", "MEDIUM", "LOW"]);
const metadataFields = {
  type: serviceTypeSchema.optional(),
  tier: serviceTierSchema.optional(),
  description: z.string().trim().max(500, "Description must be at most 500 characters").optional(),
  onCallContact: z.string().trim().max(255, "On-call contact must be at most 255 characters").optional(),
  repoUrl: z.url("Must be a valid URL").max(500).optional(),
};

export const createServiceSchema = z.object({
  domainId: z.number().int().positive(),
  name: z.string().trim().min(1, "Name is required").max(150, "Name must be at most 150 characters"),
  ...metadataFields,
});
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z
  .object({
    name: z.string().trim().min(1).max(150).optional(),
    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
    ...metadataFields,
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field is required",
  });
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;

export const listServicesQuerySchema = z.object({
  workspaceId: z.coerce.number().int().positive(),
});
export type ListServicesQuery = z.infer<typeof listServicesQuerySchema>;
