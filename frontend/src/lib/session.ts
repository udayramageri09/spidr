import { AUTH_TOKEN_STORAGE_KEY } from "../api/client";

export function isAuthenticated(): boolean {
  return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) !== null;
}

export function setToken(token: string): void {
  localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
}
