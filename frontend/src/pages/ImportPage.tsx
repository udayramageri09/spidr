import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { AppShell } from "../components/layout/AppShell";
import { ImportExportPanel } from "../components/workspace/ImportExportPanel";
import type { WorkspaceGraphResponse } from "../types/api";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; graph: WorkspaceGraphResponse };

// The fourth rail destination (design-brief.md §4) -- previously a modal
// opened from the map view (decision B29).
export function ImportPage() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const navigate = useNavigate();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    getWorkspaceGraph(workspaceId)
      .then((graph) => setState({ status: "loaded", graph }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load this workspace") }));
  }, [workspaceId]);

  if (state.status === "loading") {
    return (
      <main className="min-h-screen bg-paper p-6">
        <p className="text-sm text-slate">Loading...</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="min-h-screen bg-paper p-6">
        <Link to="/dashboard" className="text-sm text-slate underline">
          Back to dashboard
        </Link>
        <p role="alert" className="mt-4 text-sm text-alert">
          {state.message}
        </p>
      </main>
    );
  }

  return (
    <AppShell workspaceId={workspaceId}>
      <div className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold text-ink">Import / export</h1>
        <ImportExportPanel workspaceId={workspaceId} onImported={() => navigate(`/workspaces/${workspaceId}`)} />
      </div>
    </AppShell>
  );
}
