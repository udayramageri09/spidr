import client from "./client";
import type { ServiceStatus, ServiceSummary } from "../types/api";

export interface CreateServiceInput {
  domainId: number;
  name: string;
}

export async function createService(input: CreateServiceInput): Promise<ServiceSummary> {
  const res = await client.post<{ data: ServiceSummary }>("/services", input);
  return res.data.data;
}

export interface UpdateServiceInput {
  name?: string;
  status?: ServiceStatus;
}

export async function updateService(serviceId: number, input: UpdateServiceInput): Promise<ServiceSummary> {
  const res = await client.patch<{ data: ServiceSummary }>(`/services/${serviceId}`, input);
  return res.data.data;
}

export async function deleteService(serviceId: number): Promise<{ message: string }> {
  const res = await client.delete<{ data: { message: string } }>(`/services/${serviceId}`);
  return res.data.data;
}
