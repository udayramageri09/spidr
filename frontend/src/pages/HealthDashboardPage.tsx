import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { exportHealth, getHealth } from "../api/analysis";
import { getWorkspaceGraph } from "../api/workspaces";
import { getApiErrorMessage } from "../lib/apiError";
import { downloadFile } from "../utils/downloadFile";
import { countWord } from "../utils/pluralize";
import { AppShell } from "../components/layout/AppShell";
import { GraphCanvas } from "../components/graph/GraphCanvas";
import { RecommendationCard } from "../components/analysis/RecommendationCard";
import { DownloadMenu } from "../components/analysis/DownloadMenu";
import { WhatIfPanel, type SimulatedFix } from "../components/analysis/WhatIfPanel";
import type { ExportFormat, HealthReportResult, WorkspaceGraphResponse } from "../types/api";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; health: HealthReportResult; graph: WorkspaceGraphResponse };

const EXPORT_FILE: Record<ExportFormat, { extension: string; mime: string }> = {
  markdown: { extension: "md", mime: "text/markdown" },
  json: { extension: "json", mime: "application/json" },
  csv: { extension: "csv", mime: "text/csv" },
};

export function HealthDashboardPage() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const [state, setState] = useState<State>({ status: "loading" });
  const [downloadingFormat, setDownloadingFormat] = useState<ExportFormat | null>(null);

  useEffect(() => {
    Promise.all([getHealth(workspaceId), getWorkspaceGraph(workspaceId)])
      .then(([health, graph]) => setState({ status: "loaded", health, graph }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load the health report") }));
  }, [workspaceId]);

  const cycleMemberIds = useMemo(() => {
    if (state.status !== "loaded") return undefined;
    const ids = new Set<number>();
    for (const cycle of state.health.cycles) {
      for (const member of cycle.members) ids.add(member.id);
    }
    return ids;
  }, [state]);

  const fixes: SimulatedFix[] = useMemo(() => {
    if (state.status !== "loaded") return [];
    const result: SimulatedFix[] = [];
    for (const c of state.health.criticalityRanking.slice(0, 3)) {
      if (c.blastRadiusSize === 0) continue;
      result.push({ key: `spof-${c.serviceId}`, label: `add a replica of ${c.serviceName}`, edit: { type: "ADD_REPLICA", serviceId: c.serviceId } });
    }
    for (const cycle of state.health.cycles) {
      const memberIds = new Set(cycle.members.map((m) => m.id));
      const breakingEdge = state.graph.edges.find((e) => memberIds.has(e.sourceId) && memberIds.has(e.targetId));
      if (breakingEdge) {
        const sourceName = cycle.members.find((m) => m.id === breakingEdge.sourceId)?.name ?? "?";
        const targetName = cycle.members.find((m) => m.id === breakingEdge.targetId)?.name ?? "?";
        result.push({
          key: `cycle-${breakingEdge.id}`,
          label: `remove ${sourceName} -> ${targetName}`,
          edit: { type: "REMOVE_EDGE", sourceId: breakingEdge.sourceId, targetId: breakingEdge.targetId },
        });
      }
    }
    return result;
  }, [state]);

  function handleDownload(format: ExportFormat) {
    setDownloadingFormat(format);
    exportHealth(workspaceId, format)
      .then((content) => {
        const { extension, mime } = EXPORT_FILE[format];
        downloadFile(`health-report.${extension}`, content, mime);
      })
      .catch(() => undefined)
      .finally(() => setDownloadingFormat(null));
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
        <Link to={`/workspaces/${workspaceId}`} className="text-sm text-slate underline">
          Back to workspace
        </Link>
        <p role="alert" className="mt-4 text-sm text-alert">
          {state.message}
        </p>
      </main>
    );
  }

  const { health, graph } = state;

  return (
    <AppShell workspaceId={workspaceId}>
      <div className="space-y-6 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-ink">Health dashboard</h1>
          <DownloadMenu onDownload={handleDownload} downloadingFormat={downloadingFormat} printHref={`/workspaces/${workspaceId}/health/print`} />
        </div>

        <p className="text-sm text-slate">
          {countWord(health.totalServices, "service")}, {countWord(health.totalDependencies, "dependency edge", "dependency edges")},{" "}
          {countWord(health.cycles.length, "cycle")} detected.
        </p>

        {/* Findings first (design-brief.md §1.1 "Clarity"): top risks / single
            points of failure, cycles, longest chain and recommendations all
            land above the fold; the map itself is a supporting view below. */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section aria-label="Single points of failure">
            <h2 className="text-lg font-semibold text-slate-900">Single points of failure (by blast radius)</h2>
            {health.criticalityRanking.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {health.criticalityRanking.map((c) => (
                  <li key={c.serviceId} className="flex items-center justify-between rounded-control border border-rule px-2.5 py-1.5">
                    <span>{c.serviceName}</span>
                    <span className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{c.blastRadiusSize} affected</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No services in this workspace.</p>
            )}
          </section>

          <section aria-label="Top risks">
            <h2 className="text-lg font-semibold text-slate-900">Top risks</h2>
            {health.riskRanking.length > 0 ? (
              <ul className="mt-2 space-y-1 text-sm">
                {health.riskRanking.map((r) => (
                  <li key={r.serviceId} className="flex items-center justify-between rounded-control border border-rule px-2.5 py-1.5">
                    <span>{r.serviceName}</span>
                    <span className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">risk {r.riskScore}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-500">No services in this workspace.</p>
            )}
          </section>
        </div>

        <section aria-label="Cycles">
          <h2 className="text-lg font-semibold text-slate-900">Cycles</h2>
          {health.cycles.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm">
              {health.cycles.map((cycle, index) => (
                <li key={index} className="rounded-control border border-rule px-2.5 py-1.5 text-slate-700">
                  {/* A cycle is only a cycle because it closes -- repeat the
                      first member's name at the end (A -> B -> A) so the
                      chain actually reads as one, instead of looking like an
                      ordinary, open chain (second-pass follow-up #3). */}
                  {[...cycle.members.map((m) => m.name), cycle.members[0].name].join(" → ")}
                  {cycle.hasCriticalMember && <span className="ml-2 text-xs text-alert">includes a critical service</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No cycles detected.</p>
          )}
        </section>

        <section aria-label="Longest dependency chain">
          <h2 className="text-lg font-semibold text-slate-900">Longest dependency chain</h2>
          {health.longestChain.chain.length > 0 ? (
            <p className="mt-2 text-sm text-slate-700">
              {health.longestChain.chain.map((component) => component.map((s) => s.name).join("/")).join(" → ")}
              <span className="ml-2 text-xs text-slate-500">
                ({countWord(health.longestChain.length, "step")}, {countWord(health.longestChain.totalServiceCount, "service")} total)
              </span>
            </p>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No dependency chain in this workspace.</p>
          )}
        </section>

        <section aria-label="Ownership gaps">
          <h2 className="text-lg font-semibold text-slate-900">Ownership gaps</h2>
          {health.ownershipGaps.length > 0 ? (
            <ul className="mt-2 space-y-1 text-sm">
              {health.ownershipGaps.map((gap) => (
                <li key={gap.serviceId} className="flex items-center justify-between rounded-control border border-amber-200 bg-amber-50 px-2.5 py-1.5">
                  <span>{gap.serviceName}</span>
                  <span className="text-xs text-amber-800">{gap.tier} tier — no on-call contact</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No CRITICAL or HIGH tier services are missing an on-call contact.</p>
          )}
        </section>

        <section aria-label="Recommendations">
          <h2 className="text-lg font-semibold text-slate-900">Recommendations</h2>
          <ul className="mt-2 space-y-2">
            {health.recommendations.map((rec, index) => (
              <RecommendationCard key={`${rec.priority}-${index}`} recommendation={rec} />
            ))}
            {health.recommendations.length === 0 && <p className="text-sm text-slate-500">No findings required a recommendation.</p>}
          </ul>
        </section>

        <section aria-label="What-if simulation">
          <h2 className="text-lg font-semibold text-slate-900">What-if simulation</h2>
          <p className="mt-1 text-sm text-slate-500">Apply a suggested fix in simulation — nothing here writes to the workspace.</p>
          <div className="mt-2">
            <WhatIfPanel workspaceId={workspaceId} fixes={fixes} />
          </div>
        </section>

        <section aria-label="Map">
          <h2 className="text-lg font-semibold text-slate-900">Map</h2>
          {graph.nodes.length > 0 ? (
            <div className="mt-2">
              <GraphCanvas nodes={graph.nodes} edges={graph.edges} cycleMemberIds={cycleMemberIds} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No services in this workspace yet.</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}
