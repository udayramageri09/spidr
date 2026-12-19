import { useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { createDomain } from "../../api/domains";
import { getApiErrorMessage } from "../../lib/apiError";
import type { CreateDomainResponse } from "../../types/api";

interface CreateDomainModalProps {
  workspaceId: number;
  /** Whether the caller already holds OWNER/LEAD on this workspace -- when
   * they don't, the invite-code field is the only way createDomain succeeds
   * (backend/src/modules/domains/service.ts), so it's shown as required UI,
   * not just an optional extra. */
  requiresInviteCode: boolean;
  onClose: () => void;
  onCreated: () => void;
}

export function CreateDomainModal({ workspaceId, requiresInviteCode, onClose, onCreated }: CreateDomainModalProps) {
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [created, setCreated] = useState<CreateDomainResponse | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    if (requiresInviteCode && !inviteCode.trim()) {
      setError("A lead invite code is required to create a domain here");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await createDomain({
        workspaceId,
        name: name.trim(),
        inviteCode: inviteCode.trim() || undefined,
      });
      setCreated(result);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create domain"));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (created) {
    return (
      <Modal title="Domain created" onClose={onCreated}>
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">{created.name}</span> is ready. You're its lead.
        </p>
        {created.developerInviteCode && (
          <div className="mt-3 rounded-control bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Developer invite code</p>
            <p data-testid="developer-invite-code" className="mt-1 font-mono text-sm text-slate-900">
              {created.developerInviteCode}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              Share this with anyone who should join this domain as a developer. You can view it again later from
              "Invite codes."
            </p>
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={onCreated}>
            Done
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Create domain" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Name" error={error ?? undefined}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="rounded-control border border-rule px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
              autoFocus
            />
          )}
        </FormField>

        <FormField label={requiresInviteCode ? "Lead invite code" : "Lead invite code (optional)"}>
          {(fieldProps) => (
            <input
              {...fieldProps}
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value)}
              placeholder={requiresInviteCode ? "Required to create a domain here" : "Not needed — you already lead this workspace"}
              className="rounded-control border border-rule px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            />
          )}
        </FormField>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" isLoading={isSubmitting}>
            Create
          </Button>
        </div>
      </form>
    </Modal>
  );
}
