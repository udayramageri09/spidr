import client from "./client";
import type { AuthUser, ChangePasswordResponse, LoginResponse } from "../types/api";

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

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export async function changePassword(input: ChangePasswordInput): Promise<ChangePasswordResponse> {
  const res = await client.patch<{ data: ChangePasswordResponse }>("/auth/password", input);
  return res.data.data;
}
