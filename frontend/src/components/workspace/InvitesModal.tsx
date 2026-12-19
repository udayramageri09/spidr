import { useEffect, useState } from "react";
import { Copy } from "lucide-react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { EmptyState } from "../common/EmptyState";
import { getWorkspaceInvites } from "../../api/invites";
import { getApiErrorMessage } from "../../lib/apiError";
import type { WorkspaceInvitesView } from "../../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; view: WorkspaceInvitesView };

function CodeRow({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-control border border-rule p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <p className="font-mono text-sm text-slate-900">{code}</p>
        <Button variant="ghost" onClick={handleCopy} aria-label={`Copy ${label}`}>
          <Copy className="h-4 w-4" aria-hidden="true" />
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

interface InvitesModalProps {
  workspaceId: number;
  onClose: () => void;
}

// The caller only ever sees codes they're actually entitled to use (an OWNER
// sees the lead code; a LEAD sees developer codes only for domains they lead)
// -- the view this renders is exactly what the backend's own scoping already
// decided, not re-filtered on the client.
export function InvitesModal({ workspaceId, onClose }: InvitesModalProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let isMounted = true;
    getWorkspaceInvites(workspaceId)
      .then((view) => isMounted && setState({ status: "loaded", view }))
      .catch((err: unknown) => isMounted && setState({ status: "error", message: getApiErrorMessage(err, "Could not load invite codes") }));
    return () => {
      isMounted = false;
    };
  }, [workspaceId]);

  return (
    <Modal title="Invite codes" onClose={onClose}>
      {state.status === "loading" && <p className="text-sm text-slate-500">Loading...</p>}
      {state.status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      )}
      {state.status === "loaded" && (
        <div className="space-y-3">
          {state.view.leadInviteCode && (
            <CodeRow label="Lead invite code — shares the whole workspace" code={state.view.leadInviteCode} />
          )}
          {state.view.developerInviteCodes.map((entry) => (
            <CodeRow key={entry.domainId} label={`Developer code — ${entry.domainName}`} code={entry.code} />
          ))}
          {!state.view.leadInviteCode && state.view.developerInviteCodes.length === 0 && (
            <EmptyState message="No invite codes are visible to you here — only a workspace owner or a domain's lead can see its codes." />
          )}
        </div>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>
    </Modal>
  );
}
