import { useState, type FormEvent } from "react";
import { Modal } from "../common/Modal";
import { Button } from "../common/Button";
import { FormField } from "../common/FormField";
import { EmptyState } from "../common/EmptyState";
import { searchWorkspaces } from "../../api/workspaces";
import { joinWorkspace } from "../../api/membership";
import { getApiErrorMessage } from "../../lib/apiError";
import type { WorkspaceSearchResult } from "../../types/api";

type Stage =
  | { step: "search"; query: string; results: WorkspaceSearchResult[] | null; isSearching: boolean; error: string | null }
  | { step: "join"; workspace: WorkspaceSearchResult };

interface SearchJoinWorkspaceModalProps {
  onClose: () => void;
  onJoined: (workspaceId: number) => void;
}

// This covers only the developer-code join (POST /workspaces/:id/join).
// Joining as a lead uses a different credential -- it's an invite code
// entered on the "Create domain" modal instead, since joining-as-lead means
// creating (and leading) a domain, not becoming a workspace member.
export function SearchJoinWorkspaceModal({ onClose, onJoined }: SearchJoinWorkspaceModalProps) {
  const [stage, setStage] = useState<Stage>({ step: "search", query: "", results: null, isSearching: false, error: null });
  const [inviteCode, setInviteCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    if (stage.step !== "search" || !stage.query.trim()) {
      return;
    }
    setStage({ ...stage, isSearching: true, error: null });
    try {
      const results = await searchWorkspaces(stage.query.trim());
      setStage((current) => (current.step === "search" ? { ...current, results, isSearching: false } : current));
    } catch (err) {
      setStage((current) =>
        current.step === "search"
          ? { ...current, isSearching: false, error: getApiErrorMessage(err, "Search failed") }
          : current,
      );
    }
  }

  async function handleJoin(event: FormEvent) {
    event.preventDefault();
    if (stage.step !== "join" || !inviteCode.trim()) {
      setJoinError("Invite code is required");
      return;
    }
    setJoinError(null);
    setIsJoining(true);
    try {
      await joinWorkspace(stage.workspace.id, inviteCode.trim());
      onJoined(stage.workspace.id);
    } catch (err) {
      setJoinError(getApiErrorMessage(err, "Could not join this workspace"));
      setIsJoining(false);
    }
  }

  if (stage.step === "join") {
    return (
      <Modal title={`Join "${stage.workspace.name}"`} onClose={onClose}>
        <form onSubmit={handleJoin} className="space-y-4">
          <FormField label="Developer invite code" error={joinError ?? undefined}>
            {(fieldProps) => (
              <input
                {...fieldProps}
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value)}
                className="rounded-control border border-rule px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                autoFocus
              />
            )}
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={onClose} disabled={isJoining}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isJoining}>
              Join
            </Button>
          </div>
        </form>
      </Modal>
    );
  }

  return (
    <Modal title="Join a workspace" onClose={onClose}>
      <form onSubmit={handleSearch} className="flex items-end gap-2">
        <div className="flex-1">
          <FormField label="Workspace name">
            {(fieldProps) => (
              <input
                {...fieldProps}
                value={stage.query}
                onChange={(event) => setStage({ ...stage, query: event.target.value })}
                className="w-full rounded-control border border-rule px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
                autoFocus
              />
            )}
          </FormField>
        </div>
        <Button type="submit" variant="primary" isLoading={stage.isSearching}>
          Search
        </Button>
      </form>

      {stage.error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {stage.error}
        </p>
      )}

      {stage.results !== null && (
        <div className="mt-4">
          {stage.results.length === 0 ? (
            <EmptyState message="No team workspaces match that name." />
          ) : (
            <ul className="space-y-2">
              {stage.results.map((workspace) => (
                <li key={workspace.id} className="flex items-center justify-between rounded-control border border-rule px-3 py-2 text-sm">
                  <span className="text-slate-700">{workspace.name}</span>
                  <Button variant="secondary" onClick={() => setStage({ step: "join", workspace })}>
                    Join
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
