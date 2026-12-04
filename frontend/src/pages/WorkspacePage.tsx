import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import type { WorkspaceGraphResponse } from "../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; graph: WorkspaceGraphResponse };

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    if (!id) {
      return;
    }
    let isMounted = true;
    setState({ status: "loading" });
    getWorkspaceGraph(Number(id))
      .then((graph) => {
        if (isMounted) {
          setState({ status: "loaded", graph });
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setState({ status: "error", message: getApiErrorMessage(err, "Could not load this workspace") });
        }
      });
    return () => {
      isMounted = false;
    };
  }, [id]);

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <Link to="/dashboard" className="text-sm text-slate-600 underline">
          Back to dashboard
        </Link>

        {state.status === "loading" && <p className="text-sm text-slate-500">Loading...</p>}

        {state.status === "error" && (
          <p role="alert" className="text-sm text-red-600">
            {state.message}
          </p>
        )}

        {state.status === "loaded" && (
          <>
            <h1 className="text-2xl font-semibold text-slate-900">{state.graph.name}</h1>
            {state.graph.nodes.length === 0 ? (
              <p className="text-sm text-slate-500">No services yet in this workspace.</p>
            ) : (
              <GraphCanvas nodes={state.graph.nodes} edges={state.graph.edges} />
            )}
          </>
        )}
      </div>
    </main>
  );
}
