import { useEffect, useRef, useState } from "react";
import { Copy, KeyRound, MoreVertical, Pencil, Trash2 } from "lucide-react";
import { Button } from "../common/Button";
import type { WorkspaceRole } from "../../types/api";

interface WorkspaceActionBarProps {
  roles: WorkspaceRole[];
  onRename: () => void;
  onDelete: () => void;
  onClone: () => void;
  onInvites: () => void;
}

interface MenuAction {
  key: string;
  label: string;
  icon: typeof Pencil;
  onSelect: () => void;
  destructive?: boolean;
}

// Button visibility here is a UX convenience only, never a security boundary
// (CLAUDE.md §8/§9) -- every one of these actions is re-checked by the
// backend's requireWorkspaceRole regardless of what this component renders.
// Hiding "Delete" from a non-owner just avoids a guaranteed-403 round trip.
//
// A single overflow menu, not four separate buttons -- Delete sits last and
// is only styled destructive inside the menu (the trigger itself gives no
// hint that a destructive action is available), per the second-pass request
// #7.
export function WorkspaceActionBar({ roles, onRename, onDelete, onClone, onInvites }: WorkspaceActionBarProps) {
  const isOwner = roles.includes("OWNER");
  const isOwnerOrLead = isOwner || roles.includes("LEAD");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const actions: MenuAction[] = [
    ...(isOwner ? [{ key: "rename", label: "Rename", icon: Pencil, onSelect: onRename }] : []),
    { key: "clone", label: "Clone to personal", icon: Copy, onSelect: onClone },
    ...(isOwnerOrLead ? [{ key: "invites", label: "Invite codes", icon: KeyRound, onSelect: onInvites }] : []),
    ...(isOwner ? [{ key: "delete", label: "Delete", icon: Trash2, onSelect: onDelete, destructive: true }] : []),
  ];

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setIsOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = itemRefs.current.filter((el): el is HTMLButtonElement => el != null);
        const currentIndex = items.findIndex((el) => el === document.activeElement);
        const delta = event.key === "ArrowDown" ? 1 : -1;
        const nextIndex = (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    itemRefs.current[0]?.focus();
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={triggerRef}
        variant="secondary"
        onClick={() => setIsOpen((open) => !open)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="Workspace actions"
        title="Workspace actions"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </Button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Workspace actions"
          className="absolute right-0 z-20 mt-1 w-44 rounded-panel border border-rule bg-surface p-1 shadow-lg"
        >
          {actions.map((action, index) => (
            <button
              key={action.key}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              role="menuitem"
              type="button"
              onClick={() => {
                setIsOpen(false);
                action.onSelect();
              }}
              className={`flex w-full items-center gap-2 rounded-control px-3 py-1.5 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${
                action.destructive ? "text-alert hover:bg-alert/10" : "text-ink hover:bg-ink/5"
              }`}
            >
              <action.icon className="h-4 w-4" aria-hidden="true" />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
