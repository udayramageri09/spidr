import { z } from "zod";

// workspaceId comes from the route's :id param (mounted at /api/workspaces),
// same convention as invites/members/impact-report -- never from the query,
// so there is only one place a workspace id can be read from on this route.
export const listActivityQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(100).default(25),
  before: z.coerce.number().int().positive().optional(),
  // M14: both optional, both omitted by every pre-existing caller -- lets
  // the service detail drawer ask for one entity's own history.
  entityType: z.enum(["SERVICE", "DEPENDENCY"]).optional(),
  entityId: z.coerce.number().int().positive().optional(),
});
export type ListActivityQuery = z.infer<typeof listActivityQuerySchema>;
