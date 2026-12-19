import { useState, type FormEvent } from "react";
import { Button } from "../common/Button";
import type { GraphNode, ImpactReport } from "../../types/api";

export type ReportState =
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

interface ImpactPanelProps {
  workspaceId: number;
  nodes: GraphNode[];
  reportState: ReportState;
  onGenerate: (rootServiceId: number) => void;
  onClear: () => void;
}

// A dedicated side panel (rather than the inline strip this replaces) so a
// blast-radius result can show everything the backend computes -- severity,
// metrics, the affected services with hop depth, the affected domains, and
// the dependency paths that explain *why* each service is affected -- without
// crowding the graph canvas itself.
export function ImpactPanel({ workspaceId, nodes, reportState, onGenerate, onClear }: ImpactPanelProps) {
  const [selectedServiceId, setSelectedServiceId] = useState<string>(nodes[0] ? String(nodes[0].id) : "");
  const nodesById = new Map(nodes.map((node) => [node.id, node]));

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedServiceId) {
      return;
    }
    onGenerate(Number(selectedServiceId));
  }

  return (
    <aside
      className="w-full shrink-0 rounded-panel border border-rule p-4 lg:w-80"
      aria-label={`Impact analysis for workspace ${workspaceId}`}
    >
      <h2 className="text-base font-semibold text-slate-900">Blast-radius analysis</h2>
      <form onSubmit={handleSubmit} className="mt-3 flex flex-col gap-2">
        <label htmlFor="impact-root-service" className="text-sm font-medium text-slate-700">
          If this service fails...
        </label>
        <select
          id="impact-root-service"
          value={selectedServiceId}
          onChange={(event) => setSelectedServiceId(event.target.value)}
          className="rounded-control border border-rule px-2 py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
        >
          {nodes.map((node) => (
            <option key={node.id} value={node.id}>
              {node.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <Button type="submit" variant="primary" isLoading={reportState.status === "loading"} disabled={!selectedServiceId}>
            Generate report
          </Button>
          {reportState.status === "loaded" && (
            <Button variant="ghost" onClick={onClear}>
              Clear
            </Button>
          )}
        </div>
      </form>

      {reportState.status === "error" && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {reportState.message}
        </p>
      )}

      {reportState.status === "loaded" && (
        <div className="mt-4 space-y-4 text-sm">
          <div className="flex items-center gap-2">
            <span className={`rounded px-2 py-0.5 font-medium ${SEVERITY_BADGE_CLASS[reportState.report.metrics.severity]}`}>
              {reportState.report.metrics.severity}
            </span>
            <span className="text-slate-600">severity</span>
          </div>

          <dl className="grid grid-cols-2 gap-2 text-slate-700">
            <div>
              <dt className="text-xs text-slate-500">Services affected</dt>
              <dd>
                {reportState.report.metrics.affectedServiceCount} ({reportState.report.metrics.serviceImpactPercentage.toFixed(1)}%)
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Domains affected</dt>
              <dd>
                {reportState.report.metrics.affectedDomainCount} ({reportState.report.metrics.domainImpactPercentage.toFixed(1)}%)
              </dd>
            </div>
          </dl>

          {reportState.report.affectedServices.length === 0 ? (
            <p className="text-slate-500">No other services depend on this one, directly or transitively.</p>
          ) : (
            <>
              <div>
                <h3 className="font-medium text-slate-900">Affected services</h3>
                <ul className="mt-1 space-y-1">
                  {reportState.report.affectedServices.map((service) => (
                    <li key={service.id} className="flex items-center justify-between">
                      <span>{service.name}</span>
                      <span className="rounded-control bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">
                        {service.hopDepth === 1 ? "direct" : `${service.hopDepth} hops`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="font-medium text-slate-900">Affected domains</h3>
                <ul className="mt-1 list-disc pl-4">
                  {reportState.report.affectedDomains.map((domain) => (
                    <li key={domain.id}>{domain.name}</li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="font-medium text-slate-900">Dependency paths</h3>
                <ul className="mt-1 space-y-1">
                  {reportState.report.paths.map((path) => (
                    <li key={path.serviceId} className="text-slate-600">
                      {path.path.map((serviceId) => nodesById.get(serviceId)?.name ?? `#${serviceId}`).join(" → ")}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
