import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Settings, Users } from "lucide-react";
import { listMyWorkspaces } from "../api/workspaces";
import { clearToken } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import { Button } from "../components/common/Button";
import { EmptyState } from "../components/common/EmptyState";
import { CreateWorkspaceModal } from "../components/workspace/CreateWorkspaceModal";
import { SearchJoinWorkspaceModal } from "../components/workspace/SearchJoinWorkspaceModal";
import type { WorkspaceSummary } from "../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; personal: WorkspaceSummary[]; team: WorkspaceSummary[] };

type PageModal = { kind: "none" } | { kind: "create" } | { kind: "join" };

function WorkspaceList({ title, workspaces }: { title: string; workspaces: WorkspaceSummary[] }) {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold text-slate-900">{title}</h2>
      {workspaces.length === 0 ? (
        <EmptyState message="No workspaces here yet." />
      ) : (
        <ul className="space-y-2">
          {workspaces.map((workspace) => (
            <li key={workspace.id}>
              <Link
                to={`/workspaces/${workspace.id}`}
                className="block rounded border border-slate-200 px-4 py-3 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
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
  const [modal, setModal] = useState<PageModal>({ kind: "none" });

  // No synchronous setState here -- the initial useState above already
  // covers "loading," and this only ever runs once, on mount.
  function load() {
    listMyWorkspaces()
      .then((result) => setState({ status: "loaded", personal: result.personal, team: result.team }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load your workspaces") }));
  }

  useEffect(load, []);

  function handleLogout() {
    clearToken();
    navigate("/login");
  }

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">Your workspaces</h1>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => setModal({ kind: "join" })}>
              <Users className="h-4 w-4" aria-hidden="true" />
              Join a workspace
            </Button>
            <Button variant="primary" onClick={() => setModal({ kind: "create" })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create workspace
            </Button>
            <Link to="/account">
              <Button variant="ghost">
                <Settings className="h-4 w-4" aria-hidden="true" />
                Account
              </Button>
            </Link>
            <Button variant="ghost" onClick={handleLogout}>
              Log out
            </Button>
          </div>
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

      {modal.kind === "create" && (
        <CreateWorkspaceModal
          onClose={() => setModal({ kind: "none" })}
          onCreated={(workspaceId) => navigate(`/workspaces/${workspaceId}`)}
        />
      )}

      {modal.kind === "join" && (
        <SearchJoinWorkspaceModal
          onClose={() => setModal({ kind: "none" })}
          onJoined={(workspaceId) => navigate(`/workspaces/${workspaceId}`)}
        />
      )}
    </main>
  );
}
