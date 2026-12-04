import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { listMyWorkspaces } from "../api/workspaces";
import { clearToken } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import type { WorkspaceSummary } from "../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; personal: WorkspaceSummary[]; team: WorkspaceSummary[] };

function WorkspaceList({ title, workspaces }: { title: string; workspaces: WorkspaceSummary[] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-slate-900">{title}</h2>
      {workspaces.length === 0 ? (
        <p className="text-sm text-slate-500">No workspaces here yet.</p>
      ) : (
        <ul className="space-y-2">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                to={`/workspaces/${workspace.id}`}
                className="block rounded border border-slate-200 px-4 py-3 hover:bg-slate-50"
              >
                {workspace.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const [state, setState] = useState<LoadState>({ status: "loading" });

  useEffect(() => {
    let isMounted = true;
    listMyWorkspaces()
      .then((result) => {
        if (isMounted) {
          setState({ status: "loaded", personal: result.personal, team: result.team });
        }
      })
      .catch((err: unknown) => {
        if (isMounted) {
          setState({ status: "error", message: getApiErrorMessage(err, "Could not load your workspaces") });
        }
      });
    return () => {
      isMounted = false;
    };
  }, []);

  function handleLogout() {
    clearToken();
    navigate("/login");
  }

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-slate-900">Your workspaces</h1>
          <button type="button" onClick={handleLogout} className="rounded border border-slate-300 px-3 py-1.5 text-sm">
            Log out
          </button>
        </div>

        {state.status === "loading" && <p className="text-sm text-slate-500">Loading...</p>}

        {state.status === "error" && (
          <p role="alert" className="text-sm text-red-600">
            {state.message}
          </p>
        )}

        {state.status === "loaded" && (
          <div className="space-y-8">
            <WorkspaceList title="Personal" workspaces={state.personal} />
            <WorkspaceList title="Team" workspaces={state.team} />
          </div>
        )}
      </div>
    </main>
  );
}
