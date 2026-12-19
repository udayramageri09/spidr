import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { getHealth } from "../api/analysis";
import { getApiErrorMessage } from "../lib/apiError";
import { countWord } from "../utils/pluralize";
import type { HealthReportResult } from "../types/api";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; health: HealthReportResult };

// Same browser-print-based PDF approach as IncidentPrintView -- a dedicated,
// print-optimised layout that re-fetches its own data and triggers
// window.print() once rendered.
export function HealthPrintView() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    getHealth(workspaceId)
      .then((health) => setState({ status: "loaded", health }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load the health report") }));
  }, [workspaceId]);

  useEffect(() => {
    if (state.status === "loaded") {
      const timer = setTimeout(() => window.print(), 300);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [state]);

  if (state.status === "loading") return <p className="p-6 text-sm text-slate-500">Loading report...</p>;
  if (state.status === "error") return <p className="p-6 text-sm text-red-600">{state.message}</p>;

  const { health } = state;

  return (
    <main className="mx-auto max-w-3xl p-8 text-slate-900 print:p-0">
      <h1 className="text-2xl font-semibold">Workspace Health Report</h1>
      <p className="mt-1 text-sm text-slate-500">{new Date().toLocaleString()}</p>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Summary</h2>
        <p className="mt-1 text-sm">
          {countWord(health.totalServices, "service")}, {countWord(health.totalDependencies, "dependency edge", "dependency edges")},{" "}
          {countWord(health.cycles.length, "cycle")} detected.
        </p>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Cycles</h2>
        {health.cycles.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {health.cycles.map((cycle, index) => (
              <li key={index}>
                {cycle.members.map((m) => m.name).join(" -> ")}
                {cycle.hasCriticalMember ? " (includes a CRITICAL-tier service)" : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm">No cycles detected.</p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Longest Dependency Chain</h2>
        <p className="mt-1 text-sm">
          Length: {countWord(health.longestChain.length, "component")}, {countWord(health.longestChain.totalServiceCount, "service")} total.
        </p>
        {health.longestChain.chain.length > 0 && (
          <p className="mt-1 text-sm">{health.longestChain.chain.map((c) => c.map((s) => s.name).join("/")).join(" -> ")}</p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Top Criticality Ranking</h2>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {health.criticalityRanking.map((c) => (
            <li key={c.serviceId}>
              {c.serviceName}: blast radius {c.blastRadiusSize}
            </li>
          ))}
          {health.criticalityRanking.length === 0 && <li>No services in this workspace.</li>}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Top Risk Ranking</h2>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {health.riskRanking.map((r) => (
            <li key={r.serviceId}>
              {r.serviceName}: risk score {r.riskScore} (blast radius {r.blastRadiusSize} x tier weight {r.tierWeight})
            </li>
          ))}
          {health.riskRanking.length === 0 && <li>No services in this workspace.</li>}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Ownership Gaps</h2>
        <ul className="mt-1 list-disc pl-5 text-sm">
          {health.ownershipGaps.map((g) => (
            <li key={g.serviceId}>
              {g.serviceName} ({g.tier}): no on-call contact on file.
            </li>
          ))}
          {health.ownershipGaps.length === 0 && <li>No CRITICAL or HIGH tier services are missing an on-call contact.</li>}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Remediation Checklist</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {health.recommendations.map((rec, index) => (
            <li key={`immediate-${index}`}>[ ] (Immediate) {rec.immediateMitigation}</li>
          ))}
          {health.recommendations.map((rec, index) => (
            <li key={`permanent-${index}`}>[ ] (Permanent) {rec.permanentFix}</li>
          ))}
          {health.recommendations.map((rec, index) => (
            <li key={`verify-${index}`}>[ ] (Verify) {rec.verificationStep}</li>
          ))}
          {health.recommendations.length === 0 && <li>No findings required a recommendation.</li>}
        </ul>
      </section>
    </main>
  );
}
