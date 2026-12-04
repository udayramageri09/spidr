import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { generateImpactReport, getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import type { ImpactReport, WorkspaceGraphResponse } from "../types/api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; graph: WorkspaceGraphResponse };

type ReportState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; report: ImpactReport };

const SEVERITY_BADGE_CLASS: Record<ImpactReport["metrics"]["severity"], string> = {
  LOW: "bg-slate-100 text-slate-700",
  MEDIUM: "bg-amber-100 text-amber-800",
  HIGH: "bg-orange-100 text-orange-800",
  CRITICAL: "bg-red-100 text-red-700",
};

function ImpactAnalysisPanel({
  workspaceId,
  nodes,
  reportState,
  onGenerate,
  onClear,
}: {
  workspaceId: number;
  nodes: WorkspaceGraphResponse["nodes"];
  reportState: ReportState;
  onGenerate: (rootServiceId: number) => void;
  onClear: () => void;
}) {
  const [selectedServiceId, setSelectedServiceId] = useState<string>(nodes[0] ? String(nodes[0].id) : "");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedServiceId) {
      return;
    }
    onGenerate(Number(selectedServiceId));
  }

  return (
    <section className="rounded-lg border border-slate-200 p-4" aria-label={`Impact analysis for workspace ${workspaceId}`}>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="impact-root-service" className="text-sm font-medium text-slate-700">
            Analyze blast radius if this service fails
          </label>
          <select
            id="impact-root-service"
            value={selectedServiceId}
            onChange={(event) => setSelectedServiceId(event.target.value)}
            className="rounded border border-slate-300 px-2 py-1.5 text-sm"
          >
            {nodes.map((node) => (
              <option key={node.id} value={node.id}>
                {node.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="submit"
          disabled={reportState.status === "loading" || !selectedServiceId}
          className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {reportState.status === "loading" ? "Analyzing..." : "Generate impact report"}
        </button>
        {reportState.status === "loaded" && (
          <button type="button" onClick={onClear} className="text-sm text-slate-600 underline">
            Clear
          </button>
        )}
      </form>

      {reportState.status === "error" && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {reportState.message}
        </p>
      )}

      {reportState.status === "loaded" && (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className={`rounded px-2 py-0.5 font-medium ${SEVERITY_BADGE_CLASS[reportState.report.metrics.severity]}`}>
            {reportState.report.metrics.severity}
          </span>
          <span className="text-slate-700">
            {reportState.report.metrics.affectedServiceCount} service(s) affected (
            {reportState.report.metrics.serviceImpactPercentage.toFixed(1)}%), across{" "}
            {reportState.report.metrics.affectedDomainCount} domain(s)
          </span>
        </div>
      )}
    </section>
  );
}

export function WorkspacePage() {
  const { id } = useParams<{ id: string }>();
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reportState, setReportState] = useState<ReportState>({ status: "idle" });

  useEffect(() => {
    if (!id) {
      return;
    }
    let isMounted = true;
    setState({ status: "loading" });
    setReportState({ status: "idle" });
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

  function handleGenerateReport(rootServiceId: number) {
    if (!id) {
      return;
    }
    setReportState({ status: "loading" });
    generateImpactReport(Number(id), rootServiceId)
      .then((report) => setReportState({ status: "loaded", report }))
      .catch((err: unknown) => {
        setReportState({ status: "error", message: getApiErrorMessage(err, "Could not generate the impact report") });
      });
  }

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
              <>
                <ImpactAnalysisPanel
                  workspaceId={state.graph.id}
                  nodes={state.graph.nodes}
                  reportState={reportState}
                  onGenerate={handleGenerateReport}
                  onClear={() => setReportState({ status: "idle" })}
                />
                <GraphCanvas
                  nodes={state.graph.nodes}
                  edges={state.graph.edges}
                  impact={
                    reportState.status === "loaded"
                      ? { rootServiceId: reportState.report.rootService.id, affected: reportState.report.affectedServices }
                      : undefined
                  }
                />
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
