import { useEffect, useState } from "react";
import { postChangeSafety } from "../../api/analysis";
import type { WhatIfEdit } from "../../types/api";

interface ChangeSafetyBadgeProps {
  workspaceId: number;
  edit: WhatIfEdit | null;
}

// One completed check, tagged with the exact `edit` it was computed for --
// comparing that tag against the current `edit` prop (below) is how
// "loading" is told apart from "stale, a newer edit has since been typed",
// without a separate stored status flag that an effect would need to set.
type Result = { edit: WhatIfEdit; outcome: { safe: boolean; reason: string } | "error" };

// Advisory only -- same precedent as every role-gated button in this app
// (e.g. WorkspaceActionBar): this never blocks the actual submit, and the
// backend write path this previews is completely unchanged. It just tells
// the user, before they commit to it, whether the edit they're about to
// make would introduce a new cycle or grow the workspace's largest blast
// radius (10-analysis-spec.md, M13 change #4).
export function ChangeSafetyBadge({ workspaceId, edit }: ChangeSafetyBadgeProps) {
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!edit) return undefined;
    // A small debounce: this effect re-runs on every keystroke-driven
    // selection change, and there's no reason to fire a request for a
    // selection the user is still in the middle of changing.
    const timer = setTimeout(() => {
      postChangeSafety(workspaceId, edit)
        .then((r) => setResult({ edit, outcome: { safe: r.safe, reason: r.reason } }))
        .catch(() => setResult({ edit, outcome: "error" }));
    }, 300);
    return () => clearTimeout(timer);
  }, [workspaceId, edit]);

  // Every case below is derived straight from props/the last completed
  // result -- no separate "idle"/"loading" state to keep in sync via effect.
  if (!edit) return null;
  if (!result || result.edit !== edit) {
    return <p className="text-xs text-slate-400">Checking safety...</p>;
  }
  if (result.outcome === "error") return null;

  return (
    <p className={`text-xs ${result.outcome.safe ? "text-emerald-700" : "text-amber-800"}`} role="status">
      {result.outcome.safe ? "Safe: " : "Caution: "}
      {result.outcome.reason}
    </p>
  );
}
