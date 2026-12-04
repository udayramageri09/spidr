import { z } from "zod";

export const impactReportSchema = z.object({
  rootServiceId: z.number().int().positive(),
});
export type ImpactReportInput = z.infer<typeof impactReportSchema>;
