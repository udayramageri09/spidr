import { isAxiosError } from "axios";
import type { ApiErrorBody } from "../types/api";

// Every backend error response follows one envelope shape
// (backend/docs/architecture/04-api-contracts.md): { error: { code, message } }.
// This is the one place that unwraps it for display, so pages never guess at
// axios's error shape individually.
export function getApiErrorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (isAxiosError<ApiErrorBody>(err) && err.response?.data.error.message) {
    return err.response.data.error.message;
  }
  return fallback;
}
