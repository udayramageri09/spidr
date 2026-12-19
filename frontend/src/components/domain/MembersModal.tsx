import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { listMembers, removeMember } from "../../api/membership";
import { getApiErrorMessage } from "../../lib/apiError";
import type { WorkspaceMember } from "../../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; members: WorkspaceMember[] };

interface MembersModalProps {
  workspaceId: number;
  domainId: number;
  domainName: string;
  /** True only when the caller leads THIS domain -- removal is enforced
   * server-side per-membership (requireDomainLead resolving the domain from
   * the membership id), so hiding the button elsewhere just skips a 403. */
  canRemove: boolean;
  onClose: () => void;
}

export function MembersModal({ workspaceId, domainId, domainName, canRemove, onClose }: MembersModalProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [removingId, setRemovingId] = useState<number | null>(null);

  // No synchronous setState here -- the initial useState above already
  // covers "loading," and a new MembersModal instance mounts fresh per
  // domain (DomainsPanel renders it only while modal.kind === "members"),
  // so there's no same-instance domainId change to react to.
  function fetchMembers() {
    listMembers(workspaceId, domainId)
      .then((members) => setState({ status: "loaded", members }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load members") }));
  }

  useEffect(fetchMembers, [workspaceId, domainId]);

  async function handleRemove(membershipId: number) {
    setRemovingId(membershipId);
    try {
      await removeMember(membershipId);
      setState({ status: "loading" });
      fetchMembers();
    } catch (err) {
      setState({ status: "error", message: getApiErrorMessage(err, "Could not remove member") });
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <Modal title={`Members — ${domainName}`} onClose={onClose}>
      {state.status === "loading" && <p className="text-sm text-slate-500">Loading...</p>}
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      {state.status === "loaded" && (
        <>
          {state.members.length === 0 ? (
            <EmptyState message="No developers have joined this domain yet." />
          ) : (
            <ul className="space-y-2">
              {state.members.map((member) => (
                <li
                  key={member.id}
                  className="flex items-center justify-between rounded-control border border-rule px-3 py-2 text-sm"
                >
                  <span className="text-slate-700">User #{member.userId}</span>
                  {canRemove && (
                    <Button
                      variant="ghost"
                      onClick={() => handleRemove(member.id)}
                      isLoading={removingId === member.id}
                      aria-label={`Remove user ${member.userId} from ${domainName}`}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Remove
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
