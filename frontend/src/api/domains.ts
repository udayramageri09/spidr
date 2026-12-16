import client from "./client";
import type { ChangeDomainLeadResponse, CreateDomainResponse, DomainsListResponse } from "../types/api";

export interface CreateDomainInput {
  workspaceId: number;
  name: string;
  inviteCode?: string;
}

export async function createDomain(input: CreateDomainInput): Promise<CreateDomainResponse> {
  const res = await client.post<{ data: CreateDomainResponse }>("/domains", input);
  return res.data.data;
}

export async function listDomains(workspaceId: number): Promise<DomainsListResponse> {
  const res = await client.get<{ data: DomainsListResponse }>("/domains", { params: { workspaceId } });
  return res.data.data;
}

export async function renameDomain(domainId: number, name: string): Promise<{ id: number; name: string }> {
  const res = await client.patch<{ data: { id: number; name: string } }>(`/domains/${domainId}`, { name });
  return res.data.data;
}

export async function deleteDomain(domainId: number): Promise<{ message: string }> {
  const res = await client.delete<{ data: { message: string } }>(`/domains/${domainId}`);
  return res.data.data;
}

export async function changeDomainLead(domainId: number, userId: number): Promise<ChangeDomainLeadResponse> {
  const res = await client.patch<{ data: ChangeDomainLeadResponse }>(`/domains/${domainId}/lead`, { userId });
  return res.data.data;
}
