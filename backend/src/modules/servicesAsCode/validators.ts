import { z } from "zod";
import { MAX_IMPORT_CONTENT_LENGTH } from "./limits";

export const importRequestSchema = z.object({
  format: z.enum(["spidr-yaml", "docker-compose"]),
  content: z.string().min(1, "content is required").max(MAX_IMPORT_CONTENT_LENGTH, "content is too large"),
  // Only meaningful for format: "docker-compose" -- ignored otherwise.
  // Defaults to "Imported" if omitted (servicesAsCode/service.ts).
  targetDomainName: z.string().trim().min(1).max(150).optional(),
});
export type ImportRequestInput = z.infer<typeof importRequestSchema>;
