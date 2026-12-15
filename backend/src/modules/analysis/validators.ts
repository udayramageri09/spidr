import { z } from "zod";

export const incidentAnalysisSchema = z.object({
  failedServiceIds: z
    .array(z.number().int().positive())
    .min(1, "At least one failed service is required")
    .max(50)
    // A repeated id must not change the analysis (it would inflate the
    // coverage denominator in inferRootCauses) -- deduplicate once here so
    // every downstream consumer of this input sees a clean set.
    .transform((ids) => [...new Set(ids)]),
});
export type IncidentAnalysisInput = z.infer<typeof incidentAnalysisSchema>;

const whatIfEditSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("REMOVE_SERVICE"), serviceId: z.number().int().positive() }),
  z.object({ type: z.literal("REMOVE_EDGE"), sourceId: z.number().int().positive(), targetId: z.number().int().positive() }),
  z.object({ type: z.literal("ADD_EDGE"), sourceId: z.number().int().positive(), targetId: z.number().int().positive() }),
  z.object({ type: z.literal("ADD_REPLICA"), serviceId: z.number().int().positive() }),
]);

export const whatIfSchema = z.object({
  edits: z.array(whatIfEditSchema).min(1, "At least one edit is required").max(20),
});
export type WhatIfInput = z.infer<typeof whatIfSchema>;

export const changeSafetySchema = z.object({ edit: whatIfEditSchema });
export type ChangeSafetyInput = z.infer<typeof changeSafetySchema>;

export const pathFinderQuerySchema = z.object({
  fromServiceId: z.coerce.number().int().positive(),
  toServiceId: z.coerce.number().int().positive(),
});
export type PathFinderQuery = z.infer<typeof pathFinderQuerySchema>;

export const focusSubgraphQuerySchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  hops: z.coerce.number().int().min(0).max(10).default(1),
});
export type FocusSubgraphQuery = z.infer<typeof focusSubgraphQuerySchema>;

export const exportFormatQuerySchema = z.object({
  format: z.enum(["json", "markdown", "csv"]).default("json"),
});
export type ExportFormatQuery = z.infer<typeof exportFormatQuerySchema>;
