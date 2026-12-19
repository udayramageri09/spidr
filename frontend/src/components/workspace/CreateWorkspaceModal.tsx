import { useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { createWorkspace } from "../../api/workspaces";
import { getApiErrorMessage } from "../../lib/apiError";
import type { CreateWorkspaceResponse, WorkspaceType } from "../../types/api";

interface CreateWorkspaceModalProps {
  onClose: () => void;
  onCreated: (workspaceId: number) => void;
}

export function CreateWorkspaceModal({ onClose, onCreated }: CreateWorkspaceModalProps) {
  const [name, setName] = useState("");
  const [type, setType] = useState<WorkspaceType>("TEAM");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [created, setCreated] = useState<CreateWorkspaceResponse | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      const result = await createWorkspace({ name: name.trim(), type });
      setCreated(result);
    } catch (err) {
      setError(getApiErrorMessage(err, "Could not create workspace"));
    } finally {
      setIsSubmitting(false);
    }
  }

  if (created) {
    return (
      <Modal title="Workspace created" onClose={() => onCreated(created.id)}>
        <p className="text-sm text-slate-600">
          <span className="font-medium text-slate-900">{created.name}</span> is ready.
        </p>
        {created.leadInviteCode && (
          <div className="mt-3 rounded-control bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Lead invite code</p>
            <p className="mt-1 font-mono text-sm text-slate-900">{created.leadInviteCode}</p>
            <p className="mt-2 text-xs text-slate-500">
              Share this with anyone who should create and lead a domain here. You can view it again later from
              "Invite codes."
            </p>
          </div>
        )}
        <div className="mt-5 flex justify-end">
          <Button variant="primary" onClick={() => onCreated(created.id)}>
            Go to workspace
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Create workspace" onClose={onClose}>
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

        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Type</legend>
          <div className="mt-2 flex gap-4">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="radio" name="workspace-type" value="TEAM" checked={type === "TEAM"} onChange={() => setType("TEAM")} />
              Team
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="radio"
                name="workspace-type"
                value="PERSONAL"
                checked={type === "PERSONAL"}
                onChange={() => setType("PERSONAL")}
              />
              Personal
            </label>
          </div>
        </fieldset>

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
