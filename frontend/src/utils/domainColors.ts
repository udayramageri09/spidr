// Stable domainId -> color, for the graph's neutral-state node tint and the
// legend (GraphLegend) that explains it. design-brief.md §3's six domain
// "line" colours, exposed as CSS custom-property references (so a Surface
// tint can `color-mix()` against the current theme's Surface value) -- not
// literal hex, since buildFlowGraph writes these straight into inline
// `style` objects where the browser resolves `var(...)` live. Domains beyond
// the palette's length wrap around: the point is "domains are visually
// grouped," not "every domain has a unique colour forever."
const PALETTE: Array<{ line: string; label: string }> = [
  { line: "var(--color-domain-1)", label: "Blue" },
  { line: "var(--color-domain-2)", label: "Amber" },
  { line: "var(--color-domain-3)", label: "Green" },
  { line: "var(--color-domain-4)", label: "Purple" },
  { line: "var(--color-domain-5)", label: "Teal" },
  { line: "var(--color-domain-6)", label: "Rose" },
];

export interface DomainColor {
  line: string;
  label: string;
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
