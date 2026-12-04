import client from "./client";
import type { AuthUser, LoginResponse } from "../types/api";

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export async function register(input: RegisterInput): Promise<AuthUser> {
  const res = await client.post<{ data: AuthUser }>("/auth/register", input);
  return res.data.data;
}

export interface LoginInput {
  email: string;
  password: string;
}

export async function login(input: LoginInput): Promise<LoginResponse> {
  const res = await client.post<{ data: LoginResponse }>("/auth/login", input);
  return res.data.data;
}
