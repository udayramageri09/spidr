import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, FileCog, LogOut, Radar, HeartPulse } from "lucide-react";
import {
  cloneWorkspace,
  deleteWorkspace,
  generateImpactReport,
  getWorkspaceGraph,
  renameWorkspace,
} from "../api/workspaces";
import { listDomains } from "../api/domains";
import { leaveWorkspace } from "../api/membership";
import { getApiErrorMessage } from "../lib/apiError";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import { GraphToolsPanel } from "../components/graph/GraphToolsPanel";
import { ImpactPanel, type ReportState } from "../components/graph/ImpactPanel";
import { WorkspaceActionBar } from "../components/workspace/WorkspaceActionBar";
import { InvitesModal } from "../components/workspace/InvitesModal";
import { ImportExportModal } from "../components/workspace/ImportExportModal";
import { DomainsPanel } from "../components/domain/DomainsPanel";
import { DependenciesPanel } from "../components/dependency/DependenciesPanel";
import { CreateDependencyModal } from "../components/dependency/CreateDependencyModal";
import { ServiceDetailDrawer } from "../components/service/ServiceDetailDrawer";
import { RenameModal } from "../components/common/RenameModal";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { Button } from "../components/common/Button";
import type { DomainsListResponse, GraphNode, WorkspaceGraphResponse } from "../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; graph: WorkspaceGraphResponse; domains: DomainsListResponse };

type PageModal =
  | { kind: "none" }
  | { kind: "rename" }
  | { kind: "delete" }
  | { kind: "invites" }
  | { kind: "createDependency" }
  | { kind: "importExport" }
  | { kind: "leaveWorkspace" };

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const navigate = useNavigate();

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reportState, setReportState] = useState<ReportState>({ status: "idle" });
  const [modal, setModal] = useState<PageModal>({ kind: "none" });
  const [isCloning, setIsCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);
  const [focusedIds, setFocusedIds] = useState<Set<number> | undefined>(undefined);
  const [pathIds, setPathIds] = useState<number[] | undefined>(undefined);
  const [selectedService, setSelectedService] = useState<GraphNode | null>(null);

  // No synchronous setState here -- the initial useState above already
  // covers "loading"/"idle", and this only ever runs once per mount (the
  // :id-keyed route in App.tsx remounts WorkspacePage on navigation between
  // workspaces, so there's no same-instance id change to react to).
  function fetchData() {
    return Promise.all([getWorkspaceGraph(workspaceId), listDomains(workspaceId)])
      .then(([graph, domains]) => setState({ status: "loaded", graph, domains }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load this workspace") }));
  }

  // Used after a mutation (rename, delete, create dependency, ...) to
  // refresh an already-mounted page -- resets to "loading" first since this
  // runs from an event handler, not an effect.
  function reload() {
    setState({ status: "loading" });
    setReportState({ status: "idle" });
    fetchData();
  }

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleGenerateReport(rootServiceId: number) {
    setReportState({ status: "loading" });
    generateImpactReport(workspaceId, rootServiceId)
      .then((report) => setReportState({ status: "loaded", report }))
      .catch((err: unknown) =>
        setReportState({ status: "error", message: getApiErrorMessage(err, "Could not generate the impact report") }),
      );
  }

  async function handleClone() {
    setCloneError(null);
    setIsCloning(true);
    try {
      const cloned = await cloneWorkspace(workspaceId);
      navigate(`/workspaces/${cloned.id}`);
    } catch (err) {
      setCloneError(getApiErrorMessage(err, "Could not clone this workspace"));
      setIsCloning(false);
    }
  }

  if (state.status === "loading") {
    return (
      <main className="min-h-screen bg-white p-6">
        <p className="text-sm text-slate-500">Loading...</p>
      </main>
    );
  }

  if (state.status === "error") {
    return (
      <main className="min-h-screen bg-white p-6">
        <Link to="/dashboard" className="text-sm text-slate-600 underline">
          Back to dashboard
        </Link>
        <p role="alert" className="mt-4 text-sm text-red-600">
          {state.message}
        </p>
      </main>
    );
  }

  const { graph, domains } = state;
  const myDomainIds = new Set(domains.mine.map((d) => d.id));
  // UX convenience only -- leaveWorkspace itself enforces the real rules
  // (owner must delete instead, a domain lead must hand off first, a
  // personal workspace can't be left at all; B6/B28). A member who also
  // leads a domain still sees the button and gets that informative 409 if
  // they try, rather than silently having no path to find out why.
  const canLeaveWorkspace = graph.type === "TEAM" && graph.roles.includes("DEVELOPER") && !graph.roles.includes("OWNER");

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <Link to="/dashboard" className="text-sm text-slate-600 underline">
          Back to dashboard
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-slate-900">{graph.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/workspaces/${workspaceId}/incident`}>
              <Button variant="secondary">
                <Radar className="h-4 w-4" aria-hidden="true" />
                Incident mode
              </Button>
            </Link>
            <Link to={`/workspaces/${workspaceId}/health`}>
              <Button variant="secondary">
                <HeartPulse className="h-4 w-4" aria-hidden="true" />
                Health dashboard
              </Button>
            </Link>
            <Button variant="secondary" onClick={() => setModal({ kind: "importExport" })}>
              <FileCog className="h-4 w-4" aria-hidden="true" />
              Import / export
            </Button>
            {canLeaveWorkspace && (
              <Button variant="secondary" onClick={() => setModal({ kind: "leaveWorkspace" })}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Leave workspace
              </Button>
            )}
            <WorkspaceActionBar
              roles={graph.roles}
              onRename={() => setModal({ kind: "rename" })}
              onDelete={() => setModal({ kind: "delete" })}
              onClone={handleClone}
              onInvites={() => setModal({ kind: "invites" })}
            />
          </div>
        </div>

        {isCloning && <p className="text-sm text-slate-500">Cloning workspace...</p>}
        {cloneError && (
          <p role="alert" className="text-sm text-red-600">
            {cloneError}
          </p>
        )}

        <DomainsPanel workspaceId={workspaceId} roles={graph.roles} domains={domains} nodes={graph.nodes} onChanged={reload} />

        <section aria-label="Dependencies">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Dependencies</h2>
            {myDomainIds.size > 0 && (
              <Button variant="secondary" onClick={() => setModal({ kind: "createDependency" })} disabled={graph.nodes.length < 2}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add dependency
              </Button>
            )}
          </div>
          <DependenciesPanel edges={graph.edges} nodes={graph.nodes} myDomainIds={myDomainIds} onChanged={reload} />
        </section>

        {graph.nodes.length === 0 ? (
          <p className="text-sm text-slate-500">Add a domain and a service to see the dependency graph.</p>
        ) : (
          <>
            <GraphToolsPanel
              workspaceId={workspaceId}
              nodes={graph.nodes}
              onFocusChange={setFocusedIds}
              onPathChange={setPathIds}
            />
            <div className="flex flex-col gap-4 lg:flex-row">
              <div className="flex-1">
                <GraphCanvas
                  nodes={graph.nodes}
                  edges={graph.edges}
                  domains={[...domains.mine, ...domains.others]}
                  domainTint
                  focusedIds={focusedIds}
                  pathIds={pathIds}
                  onNodeClick={(serviceId) => setSelectedService(graph.nodes.find((n) => n.id === serviceId) ?? null)}
                  impact={
                    reportState.status === "loaded"
                      ? { rootServiceId: reportState.report.rootService.id, affected: reportState.report.affectedServices }
                      : undefined
                  }
                />
              </div>
              <ImpactPanel
                workspaceId={graph.id}
                nodes={graph.nodes}
                reportState={reportState}
                onGenerate={handleGenerateReport}
                onClear={() => setReportState({ status: "idle" })}
              />
            </div>
          </>
        )}
      </div>

      {modal.kind === "rename" && (
        <RenameModal
          title="Rename workspace"
          label="Name"
          initialValue={graph.name}
          onClose={() => setModal({ kind: "none" })}
          onSubmit={async (name) => {
            await renameWorkspace(workspaceId, name);
            setModal({ kind: "none" });
            reload();
          }}
        />
      )}

      {modal.kind === "delete" && (
        <ConfirmDialog
          title="Delete workspace"
          message={`Delete "${graph.name}"? All its domains, services and dependencies are deleted too. This can't be undone.`}
          onClose={() => setModal({ kind: "none" })}
          onConfirm={async () => {
            await deleteWorkspace(workspaceId);
            navigate("/dashboard");
          }}
        />
      )}

      {modal.kind === "leaveWorkspace" && (
        <ConfirmDialog
          title="Leave workspace"
          message={`Leave "${graph.name}"? You'll lose access until someone invites you back.`}
          confirmLabel="Leave"
          onClose={() => setModal({ kind: "none" })}
          onConfirm={async () => {
            await leaveWorkspace(workspaceId);
            navigate("/dashboard");
          }}
        />
      )}

      {modal.kind === "invites" && <InvitesModal workspaceId={workspaceId} onClose={() => setModal({ kind: "none" })} />}

      {modal.kind === "createDependency" && (
        <CreateDependencyModal
          workspaceId={workspaceId}
          nodes={graph.nodes}
          onClose={() => setModal({ kind: "none" })}
          onCreated={() => {
            setModal({ kind: "none" });
            reload();
          }}
        />
      )}

      {modal.kind === "importExport" && (
        <ImportExportModal
          workspaceId={workspaceId}
          onClose={() => setModal({ kind: "none" })}
          onImported={() => {
            setModal({ kind: "none" });
            reload();
          }}
        />
      )}

      {selectedService && (
        <ServiceDetailDrawer
          key={selectedService.id}
          workspaceId={workspaceId}
          service={selectedService}
          onClose={() => setSelectedService(null)}
        />
      )}
    </main>
  );
}
