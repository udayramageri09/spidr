import { Copy, KeyRound, Pencil, Trash2 } from "lucide-react";
import { Button } from "../common/Button";
import type { WorkspaceRole } from "../../types/api";

interface WorkspaceActionBarProps {
  roles: WorkspaceRole[];
  onRename: () => void;
  onDelete: () => void;
  onClone: () => void;
  onInvites: () => void;
}

// Button visibility here is a UX convenience only, never a security boundary
// (CLAUDE.md §8/§9) -- every one of these actions is re-checked by the
// backend's requireWorkspaceRole regardless of what this component renders.
// Hiding "Delete" from a non-owner just avoids a guaranteed-403 round trip.
export function WorkspaceActionBar({ roles, onRename, onDelete, onClone, onInvites }: WorkspaceActionBarProps) {
  const isOwner = roles.includes("OWNER");
  const isOwnerOrLead = isOwner || roles.includes("LEAD");

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Workspace actions">
      {isOwner && (
        <Button variant="secondary" onClick={onRename}>
          <Pencil className="h-4 w-4" aria-hidden="true" />
          Rename
        </Button>
      )}
      <Button variant="secondary" onClick={onClone}>
        <Copy className="h-4 w-4" aria-hidden="true" />
        Clone to personal
      </Button>
      {isOwnerOrLead && (
        <Button variant="secondary" onClick={onInvites}>
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          Invite codes
        </Button>
      )}
      {isOwner && (
        <Button variant="danger" onClick={onDelete}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete
        </Button>
      )}
    </div>
  );
}
