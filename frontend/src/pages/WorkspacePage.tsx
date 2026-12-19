import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Plus, LogOut } from "lucide-react";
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
import { useRegisterCommands, type Command } from "../lib/commandRegistry";
import { AppShell } from "../components/layout/AppShell";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import { GraphToolsPanel } from "../components/graph/GraphToolsPanel";
import { ImpactPanel, type ReportState } from "../components/graph/ImpactPanel";
import { WorkspaceActionBar } from "../components/workspace/WorkspaceActionBar";
import { InvitesModal } from "../components/workspace/InvitesModal";
import { DomainsPanel } from "../components/domain/DomainsPanel";
import { DependenciesPanel } from "../components/dependency/DependenciesPanel";
import { CreateDependencyModal } from "../components/dependency/CreateDependencyModal";
import { ServiceDetailDrawer } from "../components/service/ServiceDetailDrawer";
import { RenameModal } from "../components/common/RenameModal";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { Modal } from "../components/common/Modal";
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
  | { kind: "leaveWorkspace" }
  | { kind: "services" };

// Module-level, not `[]` inline below -- a literal `[]` is a *new* array
// every render, which breaks the `commands` useMemo's referential equality
// on every render the graph isn't loaded yet, which breaks
// useRegisterCommands's effect dependency, which re-registers on every
// render, which (via CommandRegistryProvider's context value changing)
// re-renders this component again -- a real infinite effect loop, caught by
// wiring a real CommandRegistryProvider into WorkspacePage.test.tsx
// (renderWithProviders, second-pass request #9) for the first time.
const EMPTY_NODES: GraphNode[] = [];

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

  // Must run before any early return below (Rules of Hooks) -- falls back
  // to an empty command list until the graph has actually loaded.
  const nodes = state.status === "loaded" ? state.graph.nodes : EMPTY_NODES;
  const commands = useMemo<Command[]>(
    () => [
      ...nodes.map((node) => ({
        id: `fail-${node.id}`,
        label: `Fail ${node.name}`,
        group: "Incident",
        run: () => navigate(`/workspaces/${workspaceId}/incident?fail=${node.id}`),
      })),
      { id: "open-health", label: "Open health report", group: "Navigate", run: () => navigate(`/workspaces/${workspaceId}/health`) },
      { id: "open-import", label: "Import services", group: "Navigate", run: () => navigate(`/workspaces/${workspaceId}/import`) },
    ],
    [nodes, navigate, workspaceId],
  );
  useRegisterCommands(commands);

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

  const { graph, domains } = state;
  const myDomainIds = new Set(domains.mine.map((d) => d.id));
  // UX convenience only -- leaveWorkspace itself enforces the real rules
  // (owner must delete instead, a domain lead must hand off first, a
  // personal workspace can't be left at all; B6/B28). A member who also
  // leads a domain still sees the button and gets that informative 409 if
  // they try, rather than silently having no path to find out why.
  const canLeaveWorkspace = graph.type === "TEAM" && graph.roles.includes("DEVELOPER") && !graph.roles.includes("OWNER");

  return (
    <AppShell workspaceId={workspaceId}>
      <div className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-ink">{graph.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setModal({ kind: "services" })}>
              Services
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

        {isCloning && <p className="text-sm text-slate">Cloning workspace...</p>}
        {cloneError && (
          <p role="alert" className="text-sm text-alert">
            {cloneError}
          </p>
        )}

        {/* The Map tab's main content is the map itself (second-pass request
            #1) -- domain/service management lives in the "Services" side
            panel above, not inline on this page. */}
        {graph.nodes.length === 0 ? (
          <p className="text-sm text-slate">
            No services yet.{" "}
            <button type="button" className="underline" onClick={() => setModal({ kind: "services" })}>
              Add a domain and a service
            </button>{" "}
            to see the map.
          </p>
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
                  focusedIds={focusedIds}
                  pathIds={pathIds}
                  onStationActivate={(serviceId) => setSelectedService(graph.nodes.find((n) => n.id === serviceId) ?? null)}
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

      {modal.kind === "services" && (
        <Modal title="Services" onClose={() => setModal({ kind: "none" })} variant="drawer">
          <div className="space-y-6">
            <DomainsPanel workspaceId={workspaceId} roles={graph.roles} domains={domains} nodes={graph.nodes} onChanged={reload} />

            <section aria-label="Dependencies">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-lg font-semibold text-ink">Dependencies</h2>
                {myDomainIds.size > 0 && (
                  <Button variant="secondary" onClick={() => setModal({ kind: "createDependency" })} disabled={graph.nodes.length < 2}>
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Add dependency
                  </Button>
                )}
              </div>
              <DependenciesPanel edges={graph.edges} nodes={graph.nodes} myDomainIds={myDomainIds} onChanged={reload} />
            </section>
          </div>
        </Modal>
      )}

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

      {selectedService && (
        <ServiceDetailDrawer
          key={selectedService.id}
          workspaceId={workspaceId}
          service={selectedService}
          onClose={() => setSelectedService(null)}
        />
      )}
    </AppShell>
  );
}
