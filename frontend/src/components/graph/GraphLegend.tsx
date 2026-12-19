import { buildDomainLegend } from "../../utils/domainColors";
import type { Domain } from "../../types/api";

interface GraphLegendProps {
  domains: Domain[];
}

// Shown alongside the graph's own search panel -- explains the domain color
// tint buildFlowGraph applies when no impact/cycle/path highlight is active.
export function GraphLegend({ domains }: GraphLegendProps) {
  const entries = buildDomainLegend(domains);

  return (
    <div
      aria-label="Domain color legend"
      className="absolute bottom-3 left-3 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded-panel border border-rule bg-surface/90 p-2 text-xs text-slate shadow-sm backdrop-blur-sm"
    >
      {entries.map((entry) => (
        <span key={entry.id} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded-pill" style={{ backgroundColor: entry.color.line }} />
          {entry.name}
        </span>
      ))}
    </div>
  );
}
