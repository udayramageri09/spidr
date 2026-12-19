import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import { ClipboardCopy } from "lucide-react";
import { exportIncident, postIncident } from "../api/analysis";
import { getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { downloadFile } from "../utils/downloadFile";
import { usePrefersReducedMotion, STAGE_DELAY_MS, LIST_STAGGER_S, fadeInUp } from "../lib/motionConfig";
import { countWord } from "../utils/pluralize";
import { AppShell } from "../components/layout/AppShell";
import { DisruptionNoticeBar } from "../components/layout/DisruptionNoticeBar";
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
  const [searchParams] = useSearchParams();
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

  // A deep link ("Run the demo incident," the command palette's
  // "Fail <service>") can preselect and immediately run an analysis instead
  // of landing on an empty picker. Guarded by a ref, not an empty effect
  // dependency array, so it still fires exactly once even though graphState
  // only becomes "loaded" asynchronously after this component's first render.
  const didAutoRun = useRef(false);
  useEffect(() => {
    if (didAutoRun.current || graphState.status !== "loaded") return;
    const failId = Number(searchParams.get("fail"));
    if (!failId || !graphState.graph.nodes.some((node) => node.id === failId)) return;
    didAutoRun.current = true;
    setSelected(new Set([failId]));
    setResultState({ status: "loading" });
    postIncident(workspaceId, [failId])
      .then((result) => setResultState({ status: "loaded", result }))
      .catch((err: unknown) => setResultState({ status: "error", message: getApiErrorMessage(err, "Could not run incident analysis") }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graphState, searchParams]);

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
      `Impact: ${countWord(result.impact.affectedServiceCount, "additional service")} affected.`,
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
      <main className="min-h-screen bg-paper p-6">
        <p className="text-sm text-slate">Loading...</p>
      </main>
    );
  }

  if (graphState.status === "error") {
    return (
      <main className="min-h-screen bg-paper p-6">
        <Link to={`/workspaces/${workspaceId}`} className="text-sm text-slate underline">
          Back to workspace
        </Link>
        <p role="alert" className="mt-4 text-sm text-alert">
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

  const notice =
    resultState.status === "loaded" ? (
      <DisruptionNoticeBar
        message={`${graph.nodes.filter((n) => selected.has(n.id)).map((n) => n.name).join(", ")} ${selected.size === 1 ? "is" : "are"} down. ${countWord(resultState.result.impact.affectedServiceCount, "service")} affected.`}
      />
    ) : undefined;

  return (
    <AppShell workspaceId={workspaceId} notice={notice}>
      <div className="space-y-6 p-4 sm:p-6">
        <h1 className="text-2xl font-semibold text-ink">Incident mode</h1>

        <section aria-label="Select failing services" className="rounded-panel border border-rule bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-ink">Which services are failing right now?</h2>
            <Button variant="primary" onClick={handleRunAnalysis} isLoading={resultState.status === "loading"} disabled={selected.size === 0}>
              Run incident analysis
            </Button>
          </div>

          {resultState.status !== "loaded" && (
            <p className="mt-2 text-sm text-slate">
              {selected.size === 0
                ? "Click a station on the map, or check a service below, to mark it as failing."
                : `Running the analysis will trace what ${selected.size === 1 ? "this service" : "these services"} would take down, and suggest a likely root cause.`}
            </p>
          )}

          <div className="mt-3">
            <GraphCanvas
              nodes={graph.nodes}
              edges={graph.edges}
              selectedIds={resultState.status === "loaded" ? undefined : selected}
              onStationActivate={resultState.status === "loaded" ? undefined : toggleSelected}
              multiImpact={
                resultState.status === "loaded"
                  ? { rootIds: [...selected], affected: resultState.result.impact.affectedServices, revealedHopDepth }
                  : undefined
              }
            />
          </div>

          {/* A compact, accessible alternative to clicking stations on the
              map -- same selection state, checkbox semantics instead of a
              custom control (second-pass request #2). */}
          <div className="mt-3">
            <span className="text-sm text-slate">Or pick from a list:</span>
            <div className="mt-2 flex flex-wrap gap-2">
              {graph.nodes.map((node) => (
                <label
                  key={node.id}
                  className="flex items-center gap-1.5 rounded-control border border-rule px-2.5 py-1.5 text-sm has-checked:border-disruption has-checked:bg-disruption/10"
                >
                  <input type="checkbox" checked={selected.has(node.id)} onChange={() => toggleSelected(node.id)} />
                  {node.name}
                </label>
              ))}
            </div>
          </div>

          {resultState.status === "error" && (
            <p role="alert" className="mt-3 text-sm text-alert">
              {resultState.message}
            </p>
          )}
        </section>

        {resultState.status === "loaded" && (
          <div className="flex flex-col gap-4">
            <aside className="w-full space-y-5 rounded-panel border border-rule bg-surface p-4" aria-label="Incident analysis">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-ink">Impact</h2>
                <Button variant="ghost" onClick={handleCopySummary}>
                  <ClipboardCopy className="h-4 w-4" aria-hidden="true" />
                  {copyFeedback ?? "Copy summary"}
                </Button>
              </div>
              <p className="text-sm text-slate">{countWord(resultState.result.impact.affectedServiceCount, "additional service")} affected.</p>

              <div>
                <h3 className="text-sm font-semibold text-ink">Likely root cause</h3>
                {showCaveat && (
                  <p className="mt-1 rounded-control bg-amber-50 p-2 text-xs text-amber-800">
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
                      className="rounded-control border border-rule p-2.5 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-ink">{cause.serviceName}</span>
                        <span className="rounded-pill bg-paper px-1.5 py-0.5 text-xs text-slate">{cause.confidence}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate">{cause.evidence}</p>
                      {cause.recentActivity.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-xs text-slate">
                          {cause.recentActivity.map((entry) => (
                            <li key={entry}>{entry}</li>
                          ))}
                        </ul>
                      )}
                    </motion.li>
                  ))}
                  {resultState.result.rootCauses.length === 0 && (
                    <p className="text-sm text-slate">No root cause candidates could be inferred.</p>
                  )}
                </ul>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-ink">Teams / on-call to notify</h3>
                {resultState.result.teamsToNotify.length > 0 ? (
                  <ul className="mt-1 space-y-1 text-sm text-ink">
                    {resultState.result.teamsToNotify.map((team) => (
                      <li key={team.domainId}>
                        {team.domainName} <span className="text-slate">(lead: {team.leadName})</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-slate">No teams identified.</p>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-ink">Recommendations</h3>
                <ul className="mt-2 space-y-2">
                  {resultState.result.recommendations.map((rec, index) => (
                    <RecommendationCard key={`${rec.priority}-${index}`} recommendation={rec} />
                  ))}
                  {resultState.result.recommendations.length === 0 && (
                    <p className="text-sm text-slate">No recommendations for this incident.</p>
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
    </AppShell>
  );
}
