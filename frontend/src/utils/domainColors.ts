// Stable domainId -> color, for the graph's neutral-state node tint and the
// legend (GraphLegend) that explains it. A small, deliberately restrained
// palette (CLAUDE.md §9: "restrained color palette," not one swatch per
// possible domain) -- domains beyond the palette's length wrap around, which
// is an acceptable trade-off since the point is "domains are visually
// grouped," not "every domain has a unique color forever."
const PALETTE: Array<{ background: string; border: string; label: string }> = [
  { background: "#eff6ff", border: "#93c5fd", label: "Blue" },
  { background: "#f0fdf4", border: "#86efac", label: "Green" },
  { background: "#fdf4ff", border: "#e9a3f5", label: "Purple" },
  { background: "#fff7ed", border: "#fdba74", label: "Amber" },
  { background: "#f0fdfa", border: "#5eead4", label: "Teal" },
  { background: "#fef2f2", border: "#fca5a5", label: "Rose" },
];

export interface DomainColor {
  background: string;
  border: string;
}

export function colorForDomain(domainId: number): DomainColor {
  const index = domainId % PALETTE.length;
  return PALETTE[index]!;
}

// For the legend: only the domains actually present in this workspace, each
// with the exact same color buildFlowGraph/appearanceFor will use for it.
export function buildDomainLegend(domains: Array<{ id: number; name: string }>): Array<{ id: number; name: string; color: DomainColor }> {
  return domains.map((domain) => ({ id: domain.id, name: domain.name, color: colorForDomain(domain.id) }));
}
