import { useEffect, useState } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { listMembers } from "../../api/membership";
import { changeDomainLead } from "../../api/domains";
import { getApiErrorMessage } from "../../lib/apiError";
import type { WorkspaceMember } from "../../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; members: WorkspaceMember[] };

interface ChangeLeadModalProps {
  workspaceId: number;
  domainId: number;
  domainName: string;
  onClose: () => void;
  onChanged: () => void;
}

// Picker candidates are this domain's own developer members, fetched the
// same authorized way MembersModal already does (listMembers scoped to
// domainId) -- the backend itself also allows handing the role to the
// workspace OWNER or another domain's lead (decision B5/B28), but this
// entry point only ever renders for the domain's current lead (isMine in
// DomainsPanel), who can already see and reach every member in their own
// domain this way with no new backend call.
export function ChangeLeadModal({ workspaceId, domainId, domainName, onClose, onChanged }: ChangeLeadModalProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    listMembers(workspaceId, domainId)
      .then((members) => setState({ status: "loaded", members }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load members") }));
  }, [workspaceId, domainId]);

  async function handleConfirm() {
    if (selectedUserId === null) {
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await changeDomainLead(domainId, selectedUserId);
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not change the lead"));
      setIsSubmitting(false);
    }
  }

  return (
    <Modal title={`Change lead — ${domainName}`} onClose={onClose}>
      {state.status === "loading" && <p className="text-sm text-slate-500">Loading...</p>}
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      {state.status === "loaded" && (
        <>
          {state.members.length === 0 ? (
            <EmptyState message="No developers have joined this domain yet, so there's no one to hand the lead role to." />
          ) : (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">New lead</legend>
              <ul className="space-y-2">
                {state.members.map((member) => (
                  <li key={member.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
                      <input
                        type="radio"
                        name="new-lead"
                        checked={selectedUserId === member.userId}
                        onChange={() => setSelectedUserId(member.userId)}
                      />
                      User #{member.userId}
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button variant="primary" onClick={handleConfirm} isLoading={isSubmitting} disabled={selectedUserId === null}>
          Change lead
        </Button>
      </div>
    </Modal>
  );
}
