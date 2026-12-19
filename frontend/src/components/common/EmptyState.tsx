import type { ReactNode } from "react";

interface EmptyStateProps {
  message: string;
  action?: ReactNode;
}

// One consistent, deliberately plain empty state (CLAUDE.md §9: "carefully
// designed empty states," §20.F: avoid unnecessary decoration) used anywhere
// a list can legitimately be empty -- never a bare blank area.
export function EmptyState({ message, action }: EmptyStateProps) {
  return (
    <div className="rounded-control border border-dashed border-rule px-4 py-6 text-center">
      <p className="text-sm text-slate-500">{message}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
