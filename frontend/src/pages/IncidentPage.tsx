import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { motion } from "motion/react";
import { ClipboardCopy } from "lucide-react";
import { exportIncident, postIncident } from "../api/analysis";
import { getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { downloadFile } from "../utils/downloadFile";
import { usePrefersReducedMotion, STAGE_DELAY_MS, LIST_STAGGER_S, fadeInUp } from "../lib/motionConfig";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import { RecommendationCard } from "../components/analysis/RecommendationCard";
import { DownloadMenu } from "../components/analysis/DownloadMenu";
import { Button } from "../components/common/Button";
import type { ExportFormat, IncidentAnalysisResult, WorkspaceGraphResponse } from "../types/api";

type GraphState = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; graph: WorkspaceGraphResponse };
type ResultState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; result: IncidentAnalysisResult };

const EXPORT_FILE: Record<ExportFormat, { extension: string; mime: string }> = {
  markdown: { extension: "md", mime: "text/markdown" },
  json: { extension: "json", mime: "application/json" },
  csv: { extension: "csv", mime: "text/csv" },
};

export function IncidentPage() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const prefersReducedMotion = usePrefersReducedMotion();

  const [graphState, setGraphState] = useState<GraphState>({ status: "loading" });
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [resultState, setResultState] = useState<ResultState>({ status: "idle" });
  // The timer-driven hop counter -- only meaningful while an animated
  // reveal is actually in progress (see revealedHopDepth below).
  const [animatedHopDepth, setAnimatedHopDepth] = useState(0);
  const [downloadingFormat, setDownloadingFormat] = useState<ExportFormat | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  // Resets the counter the instant a *new* result arrives, without an
  // effect: React's own documented pattern for "adjust state when an input
  // changes" (react.dev/learn/you-might-not-need-an-effect) is to compare
  // against the previously-rendered value and call setState directly during
  // render -- React discards this render and immediately re-renders with the
  // reset value before anything is painted, so there's no stale-counter
  // flash from the prior run while the first interval tick is still pending.
  const [resultStateForCounter, setResultStateForCounter] = useState(resultState);
  if (resultState !== resultStateForCounter) {
    setResultStateForCounter(resultState);
    setAnimatedHopDepth(0);
  }

  const maxHop =
    resultState.status === "loaded"
      ? resultState.result.impact.affectedServices.reduce((max, s) => Math.max(max, s.hopDepth), 0)
      : 0;
  // Derived at render time, not stored: when there's nothing to animate
  // (reduced motion, or a result with no downstream hops), the fully-revealed
  // value is already known from resultState/prefersReducedMotion alone, so
  // there's no need for an effect to "set" it -- only the staged, timer-driven
  // case below needs real state.
  const revealedHopDepth = resultState.status !== "loaded" || prefersReducedMotion || maxHop === 0 ? maxHop : animatedHopDepth;

  useEffect(() => {
    getWorkspaceGraph(workspaceId)
      .then((graph) => setGraphState({ status: "loaded", graph }))
      .catch((err: unknown) => setGraphState({ status: "error", message: getApiErrorMessage(err, "Could not load this workspace") }));
  }, [workspaceId]);

  // The ripple's staging: the full result already arrived in one response --
  // this only controls how much of it is *shown* so far, hop by hop, purely
  // as a presentation effect (buildFlowGraph.ts's MultiImpactHighlight). Only
  // runs at all when there's a real staged animation to drive (see
  // revealedHopDepth above for the no-animation cases); the counter's reset
  // to 0 happens during render (above), so this effect's only job is the
  // setInterval subscription itself.
  useEffect(() => {
    if (resultState.status !== "loaded" || prefersReducedMotion || maxHop === 0) return undefined;
    let hop = 0;
    const interval = setInterval(() => {
      hop += 1;
      setAnimatedHopDepth(hop);
      if (hop >= maxHop) clearInterval(interval);
    }, STAGE_DELAY_MS);
    return () => clearInterval(interval);
  }, [resultState, prefersReducedMotion, maxHop]);

  function toggleSelected(serviceId: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(serviceId)) next.delete(serviceId);
      else next.add(serviceId);
      return next;
    });
  }

  function handleRunAnalysis() {
    if (selected.size === 0) return;
    setResultState({ status: "loading" });
    postIncident(workspaceId, [...selected])
      .then((result) => setResultState({ status: "loaded", result }))
      .catch((err: unknown) => setResultState({ status: "error", message: getApiErrorMessage(err, "Could not run incident analysis") }));
  }

  function handleDownload(format: ExportFormat) {
    setDownloadingFormat(format);
    exportIncident(workspaceId, [...selected], format)
      .then((content) => {
        const { extension, mime } = EXPORT_FILE[format];
        downloadFile(`incident-report.${extension}`, content, mime);
      })
      .catch(() => undefined)
      .finally(() => setDownloadingFormat(null));
  }

  function handleCopySummary() {
    if (resultState.status !== "loaded") return;
    const { result } = resultState;
    const topCause = result.rootCauses[0];
    const lines = [
      `Incident: ${result.failedServices.map((s) => s.name).join(", ")} failing.`,
      `Impact: ${result.impact.affectedServiceCount} additional service(s) affected.`,
      topCause ? `Likely root cause: ${topCause.serviceName} (${topCause.confidence} confidence).` : "No root cause could be inferred.",
      result.teamsToNotify.length > 0
        ? `Notify: ${result.teamsToNotify.map((t) => `${t.domainName} (${t.leadName})`).join(", ")}.`
        : "",
    ].filter(Boolean);
    navigator.clipboard
      .writeText(lines.join("\n"))
      .then(() => setCopyFeedback("Copied"))
      .catch(() => setCopyFeedback("Could not copy"));
    setTimeout(() => setCopyFeedback(null), 2000);
  }

  if (graphState.status === "loading") {
    return (
      <main className="min-h-screen bg-white p-6">
        <p className="text-sm text-slate-500">Loading...</p>
      </main>
    );
  }

  if (graphState.status === "error") {
    return (
      <main className="min-h-screen bg-white p-6">
        <Link to={`/workspaces/${workspaceId}`} className="text-sm text-slate-600 underline">
          Back to workspace
        </Link>
        <p role="alert" className="mt-4 text-sm text-red-600">
          {graphState.message}
        </p>
      </main>
    );
  }

  const { graph } = graphState;
  const showCaveat =
    resultState.status === "loaded" &&
    resultState.result.rootCauses.length > 0 &&
    resultState.result.rootCauses[0]!.confidence !== "HIGH";

  return (
    <main className="min-h-screen bg-white p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <Link to={`/workspaces/${workspaceId}`} className="text-sm text-slate-600 underline">
          Back to workspace
        </Link>

        <h1 className="text-2xl font-semibold text-slate-900">Incident mode -- {graph.name}</h1>

        <section aria-label="Select failing services" className="rounded-lg border border-slate-200 p-4">
          <h2 className="text-base font-semibold text-slate-900">Which services are failing right now?</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {graph.nodes.map((node) => (
              <label
                key={node.id}
                className="flex items-center gap-1.5 rounded border border-slate-300 px-2.5 py-1.5 text-sm has-checked:border-red-400 has-checked:bg-red-50"
              >
                <input type="checkbox" checked={selected.has(node.id)} onChange={() => toggleSelected(node.id)} />
                {node.name}
              </label>
            ))}
          </div>
          <Button variant="primary" className="mt-4" onClick={handleRunAnalysis} isLoading={resultState.status === "loading"} disabled={selected.size === 0}>
            Run incident analysis
          </Button>
          {resultState.status === "error" && (
            <p role="alert" className="mt-3 text-sm text-red-600">
              {resultState.message}
            </p>
          )}
        </section>

        {resultState.status === "loaded" && (
          <div className="flex flex-col gap-4 lg:flex-row">
            <div className="flex-1">
              <GraphCanvas
                nodes={graph.nodes}
                edges={graph.edges}
                multiImpact={{ rootIds: [...selected], affected: resultState.result.impact.affectedServices, revealedHopDepth }}
              />
            </div>

            <aside className="w-full shrink-0 space-y-5 rounded-lg border border-slate-200 p-4 lg:w-96" aria-label="Incident analysis">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">Impact</h2>
                <Button variant="ghost" onClick={handleCopySummary}>
                  <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                  {copyFeedback ?? "Copy summary"}
                </Button>
              </div>
              <p className="text-sm text-slate-600">
                {resultState.result.impact.affectedServiceCount} additional service(s) affected.
              </p>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">Likely root cause</h3>
                {showCaveat && (
                  <p className="mt-1 rounded bg-amber-50 p-2 text-xs text-amber-800">
                    No single candidate fully explains every failing service -- this may be two or more independent
                    incidents happening at once, not one ambiguous cause.
                  </p>
                )}
                <ul className="mt-2 space-y-2">
                  {resultState.result.rootCauses.map((cause, index) => (
                    <motion.li
                      key={cause.serviceId}
                      {...fadeInUp}
                      transition={{ ...fadeInUp.transition, delay: prefersReducedMotion ? 0 : index * LIST_STAGGER_S }}
                      className="rounded border border-slate-200 p-2.5 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-slate-900">{cause.serviceName}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{cause.confidence}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">{cause.evidence}</p>
                      {cause.recentActivity.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-xs text-slate-500">
                          {cause.recentActivity.map((entry) => (
                            <li key={entry}>{entry}</li>
                          ))}
                        </ul>
                      )}
                    </motion.li>
                  ))}
                  {resultState.result.rootCauses.length === 0 && (
                    <p className="text-sm text-slate-500">No root cause candidates could be inferred.</p>
                  )}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">Teams / on-call to notify</h3>
                {resultState.result.teamsToNotify.length > 0 ? (
                  <ul className="mt-1 space-y-1 text-sm text-slate-700">
                    {resultState.result.teamsToNotify.map((team) => (
                      <li key={team.domainId}>
                        {team.domainName} <span className="text-slate-500">(lead: {team.leadName})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-slate-500">No teams identified.</p>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-slate-900">Recommendations</h3>
                <ul className="mt-2 space-y-2">
                  {resultState.result.recommendations.map((rec, index) => (
                    <RecommendationCard key={`${rec.priority}-${index}`} recommendation={rec} />
                  ))}
                  {resultState.result.recommendations.length === 0 && (
                    <p className="text-sm text-slate-500">No recommendations for this incident.</p>
                  )}
                </ul>
              </div>

              <DownloadMenu
                onDownload={handleDownload}
                downloadingFormat={downloadingFormat}
                printHref={`/workspaces/${workspaceId}/incident/print?failedServiceIds=${[...selected].join(",")}`}
              />
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}
