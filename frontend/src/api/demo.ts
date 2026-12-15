import client from "./client";
import type { DemoSessionResponse } from "../types/api";

// No Authorization header needed -- client.ts's interceptor only adds one if
// a token already exists in localStorage, which is fine here: a visitor
// hitting "Try the demo" has none yet (same shape as register/login).
export async function createDemoSession(template?: "ecommerce" | "ridehailing"): Promise<DemoSessionResponse> {
  const res = await client.post<{ data: DemoSessionResponse }>("/demo/session", template ? { template } : {});
  return res.data.data;
}
