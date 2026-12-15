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
      className="absolute bottom-3 left-3 z-10 flex flex-wrap gap-x-3 gap-y-1 rounded bg-white/90 p-2 text-xs text-slate-600 shadow"
    >
      {entries.map((entry) => (
        <span key={entry.id} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="h-2.5 w-2.5 rounded-full border"
            style={{ backgroundColor: entry.color.background, borderColor: entry.color.border }}
          />
          {entry.name}
        </span>
      ))}
    </div>
  );
}
