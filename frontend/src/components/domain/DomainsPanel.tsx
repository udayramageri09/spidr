import { useState } from "react";
import { Crown, Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { RenameModal } from "../common/RenameModal";
import { CreateDomainModal } from "./CreateDomainModal";
import { MembersModal } from "./MembersModal";
import { ChangeLeadModal } from "./ChangeLeadModal";
import { CreateServiceModal } from "../service/CreateServiceModal";
import { EditServiceModal } from "../service/EditServiceModal";
import { renameDomain, deleteDomain } from "../../api/domains";
import { deleteService } from "../../api/services";
import type { Domain, DomainsListResponse, GraphNode, ServiceStatus, WorkspaceRole } from "../../types/api";

type ModalState =
  | { kind: "none" }
  | { kind: "createDomain" }
  | { kind: "renameDomain"; domainId: number; name: string }
  | { kind: "changeLead"; domainId: number; name: string }
  | { kind: "deleteDomain"; domainId: number; name: string }
  | { kind: "members"; domainId: number; name: string; canRemove: boolean }
  | { kind: "createService"; domainId: number; domainName: string }
  | { kind: "editService"; serviceId: number; name: string; status: ServiceStatus }
  | { kind: "deleteService"; serviceId: number; name: string };

interface DomainsPanelProps {
  workspaceId: number;
  roles: WorkspaceRole[];
  domains: DomainsListResponse;
  nodes: GraphNode[];
  onChanged: () => void;
}

function DomainRow({
  domain,
  isMine,
  isOwner,
  canViewMembers,
  services,
  onAction,
}: {
  domain: Domain;
  isMine: boolean;
  isOwner: boolean;
  canViewMembers: boolean;
  services: GraphNode[];
  onAction: (modal: ModalState) => void;
}) {
  return (
    <div className="rounded-lg border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium text-slate-900">
          {domain.name}
          {isMine && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">You lead this</span>}
        </h3>
        {/* Button visibility is a UX convenience only -- the backend re-checks
            domain-lead/owner status on every one of these requests (CLAUDE.md §8/§9). */}
        <div className="flex items-center gap-1" role="group" aria-label={`Actions for domain ${domain.name}`}>
          {isMine && (
            <Button
              variant="ghost"
              onClick={() => onAction({ kind: "renameDomain", domainId: domain.id, name: domain.name })}
              aria-label={`Rename domain ${domain.name}`}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {isMine && (
            <Button
              variant="ghost"
              onClick={() => onAction({ kind: "changeLead", domainId: domain.id, name: domain.name })}
              aria-label={`Change lead of domain ${domain.name}`}
            >
              <Crown className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {canViewMembers && (
            <Button
              variant="ghost"
              onClick={() => onAction({ kind: "members", domainId: domain.id, name: domain.name, canRemove: isMine })}
              aria-label={`View members of domain ${domain.name}`}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {isMine && (
            <Button
              variant="ghost"
              onClick={() => onAction({ kind: "createService", domainId: domain.id, domainName: domain.name })}
              aria-label={`Add service to domain ${domain.name}`}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {(isMine || isOwner) && (
            <Button
              variant="ghost"
              onClick={() => onAction({ kind: "deleteDomain", domainId: domain.id, name: domain.name })}
              aria-label={`Delete domain ${domain.name}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {services.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">No services in this domain yet.</p>
      ) : (
        <ul className="mt-3 space-y-1">
          {services.map((service) => (
            <li key={service.id} className="flex items-center justify-between rounded px-2 py-1 text-sm hover:bg-slate-50">
              <span className="flex items-center gap-2">
                {service.name}
                <span
                  className={`rounded px-1.5 py-0.5 text-xs ${
                    service.status === "ACTIVE" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {service.status === "ACTIVE" ? "Active" : "Inactive"}
                </span>
              </span>
              {isMine && (
                <span className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    onClick={() => onAction({ kind: "editService", serviceId: service.id, name: service.name, status: service.status })}
                    aria-label={`Edit service ${service.name}`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => onAction({ kind: "deleteService", serviceId: service.id, name: service.name })}
                    aria-label={`Delete service ${service.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function DomainsPanel({ workspaceId, roles, domains, nodes, onChanged }: DomainsPanelProps) {
  const [modal, setModal] = useState<ModalState>({ kind: "none" });
  const myDomainIds = new Set(domains.mine.map((d) => d.id));
  const isOwner = roles.includes("OWNER");
  const canViewMembers = roles.includes("LEAD");
  // createDomain requires a LEAD invite code unless the caller already holds
  // OWNER or LEAD somewhere in this workspace (backend/src/modules/domains/service.ts).
  const requiresInviteCode = !isOwner && !canViewMembers;

  function servicesFor(domainId: number): GraphNode[] {
    return nodes.filter((node) => node.domainId === domainId);
  }

  function closeModal() {
    setModal({ kind: "none" });
  }

  const allDomains = [...domains.mine, ...domains.others];

  return (
    <section aria-label="Domains">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Domains</h2>
        <Button variant="secondary" onClick={() => setModal({ kind: "createDomain" })}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add domain
        </Button>
      </div>

      {allDomains.length === 0 ? (
        <EmptyState message="No domains yet. Create one to start organizing services." />
      ) : (
        <div className="space-y-3">
          {allDomains.map((domain) => (
            <DomainRow
              key={domain.id}
              domain={domain}
              isMine={myDomainIds.has(domain.id)}
              isOwner={isOwner}
              canViewMembers={canViewMembers}
              services={servicesFor(domain.id)}
              onAction={setModal}
            />
          ))}
        </div>
      )}

      {modal.kind === "createDomain" && (
        <CreateDomainModal
          workspaceId={workspaceId}
          requiresInviteCode={requiresInviteCode}
          onClose={closeModal}
          onCreated={() => {
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "renameDomain" && (
        <RenameModal
          title="Rename domain"
          label="Name"
          initialValue={modal.name}
          onClose={closeModal}
          onSubmit={async (name) => {
            await renameDomain(modal.domainId, name);
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "deleteDomain" && (
        <ConfirmDialog
          title="Delete domain"
          message={`Delete "${modal.name}"? Its services and dependencies are deleted too. This can't be undone.`}
          onClose={closeModal}
          onConfirm={async () => {
            await deleteDomain(modal.domainId);
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "changeLead" && (
        <ChangeLeadModal
          workspaceId={workspaceId}
          domainId={modal.domainId}
          domainName={modal.name}
          onClose={closeModal}
          onChanged={() => {
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "members" && (
        <MembersModal
          workspaceId={workspaceId}
          domainId={modal.domainId}
          domainName={modal.name}
          canRemove={modal.canRemove}
          onClose={closeModal}
        />
      )}

      {modal.kind === "createService" && (
        <CreateServiceModal
          domainId={modal.domainId}
          domainName={modal.domainName}
          onClose={closeModal}
          onCreated={() => {
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "editService" && (
        <EditServiceModal
          serviceId={modal.serviceId}
          initialName={modal.name}
          initialStatus={modal.status}
          onClose={closeModal}
          onSaved={() => {
            closeModal();
            onChanged();
          }}
        />
      )}

      {modal.kind === "deleteService" && (
        <ConfirmDialog
          title="Delete service"
          message={`Delete "${modal.name}"? Its dependencies are deleted too. This can't be undone.`}
          onClose={closeModal}
          onConfirm={async () => {
            await deleteService(modal.serviceId);
            closeModal();
            onChanged();
          }}
        />
      )}
    </section>
  );
}
