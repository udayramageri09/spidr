import { z } from "zod";

export const createDemoSessionSchema = z.object({
  template: z.enum(["ecommerce", "ridehailing"]).optional(),
});
export type CreateDemoSessionInput = z.infer<typeof createDemoSessionSchema>;
