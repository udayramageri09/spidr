import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { postIncident } from "../api/analysis";
import { getApiErrorMessage } from "../lib/apiError";
import { countWord } from "../utils/pluralize";
import type { IncidentAnalysisResult } from "../types/api";

type State = { status: "loading" } | { status: "error"; message: string } | { status: "loaded"; result: IncidentAnalysisResult };

// Decision: PDF export is "browser print view," not a server-generated PDF --
// this route renders a print-optimised layout and re-fetches the analysis
// itself (from `failedServiceIds` in the URL) rather than taking a large
// result payload through router state, so opening it in a new tab (what
// DownloadMenu does) and refreshing it both work the same way.
export function IncidentPrintView() {
  const { id } = useParams<{ id: string }>();
  const workspaceId = Number(id);
  const [searchParams] = useSearchParams();
  // Memoized on the raw param string (a stable primitive), not recomputed as
  // a fresh array identity every render -- that's what lets the fetch effect
  // below depend on it directly, with nothing to omit from its deps array.
  const failedServiceIdsParam = searchParams.get("failedServiceIds") ?? "";
  const failedServiceIds = useMemo(
    () =>
      failedServiceIdsParam
        .split(",")
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0),
    [failedServiceIdsParam],
  );
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    if (failedServiceIds.length === 0) return undefined;
    postIncident(workspaceId, failedServiceIds)
      .then((result) => setState({ status: "loaded", result }))
      .catch((err: unknown) => setState({ status: "error", message: getApiErrorMessage(err, "Could not load this incident report") }));
    return undefined;
  }, [workspaceId, failedServiceIds]);

  useEffect(() => {
    if (state.status === "loaded") {
      // A short delay lets the layout paint before the print dialog opens --
      // window.print() called synchronously on data arrival can print a
      // blank/half-rendered page in some browsers.
      const timer = setTimeout(() => window.print(), 300);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [state]);

  // Derived directly from the URL, not routed through `state` at all -- an
  // empty id list is knowable before any fetch is attempted.
  if (failedServiceIds.length === 0) {
    return <p className="p-6 text-sm text-red-600">No failed services were given to print.</p>;
  }
  if (state.status === "loading") return <p className="p-6 text-sm text-slate-500">Loading report...</p>;
  if (state.status === "error") return <p className="p-6 text-sm text-red-600">{state.message}</p>;

  const { result } = state;
  const byHop = new Map<number, string[]>();
  for (const service of result.impact.affectedServices) {
    if (!byHop.has(service.hopDepth)) byHop.set(service.hopDepth, []);
    byHop.get(service.hopDepth)!.push(service.name);
  }

  return (
    <main className="mx-auto max-w-3xl p-8 text-slate-900 print:p-0">
      <h1 className="text-2xl font-semibold">Incident Report</h1>
      <p className="mt-1 text-sm text-slate-500">{new Date().toLocaleString()}</p>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Summary</h2>
        <p className="mt-1 text-sm">
          {countWord(result.failedServices.length, "service")} reported failing: {result.failedServices.map((s) => s.name).join(", ") || "none"}.{" "}
          {countWord(result.impact.affectedServiceCount, "additional service is", "additional services are")} affected.
        </p>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Likely Root Cause</h2>
        {result.rootCauses.length > 0 ? (
          <div className="mt-1 text-sm">
            <p className="font-medium">
              {result.rootCauses[0]!.serviceName} — confidence: {result.rootCauses[0]!.confidence}
            </p>
            <p>{result.rootCauses[0]!.evidence}</p>
          </div>
        ) : (
          <p className="mt-1 text-sm">No root cause candidates could be inferred.</p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Impact by Hop</h2>
        {byHop.size === 0 ? (
          <p className="mt-1 text-sm">No downstream services affected.</p>
        ) : (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {[...byHop.keys()].sort((a, b) => a - b).map((hop) => (
              <li key={hop}>
                Hop {hop}: {byHop.get(hop)!.join(", ")}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Teams / On-Call to Notify</h2>
        {result.teamsToNotify.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {result.teamsToNotify.map((team) => (
              <li key={team.domainId}>
                {team.domainName} (lead: {team.leadName})
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm">No teams identified.</p>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Remediation Checklist</h2>
        <ul className="mt-1 space-y-1 text-sm">
          {result.recommendations.map((rec, index) => (
            <li key={`immediate-${index}`}>[ ] (Immediate) {rec.immediateMitigation}</li>
          ))}
          {result.recommendations.map((rec, index) => (
            <li key={`permanent-${index}`}>[ ] (Permanent) {rec.permanentFix}</li>
          ))}
          {result.recommendations.map((rec, index) => (
            <li key={`verify-${index}`}>[ ] (Verify) {rec.verificationStep}</li>
          ))}
          {result.recommendations.length === 0 && <li>[ ] No recommendations were generated for this incident.</li>}
        </ul>
      </section>

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Post-Mortem Timeline</h2>
        <p className="mt-1 text-sm text-slate-500">(to be filled in)</p>
      </section>
    </main>
  );
}
