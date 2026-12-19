// A small decorative "mini-map preview" for a dashboard workspace card
// (design-brief.md §5.1's "Dashboard workspace cards showing a mini map of
// that workspace" row). `WorkspaceSummary` (the dashboard list endpoint)
// carries no node/edge data -- adding that is a backend change this
// frontend-only milestone doesn't make -- so this is a stable, id-seeded
// decorative pattern, not a real preview of that workspace's topology.
function seededLayout(seed: number) {
  const points = [] as Array<{ x: number; y: number }>;
  let n = seed || 1;
  for (let i = 0; i < 5; i += 1) {
    n = (n * 9301 + 49297) % 233280;
    const x = 10 + (n / 233280) * 80;
    n = (n * 9301 + 49297) % 233280;
    const y = 10 + (n / 233280) * 40;
    points.push({ x, y });
  }
  return points;
}

const LINES = ["var(--color-domain-1)", "var(--color-domain-3)"];

export function WorkspaceMiniMap({ seed }: { seed: number }) {
  const points = seededLayout(seed);
  return (
    <svg viewBox="0 0 100 60" aria-hidden="true" className="h-14 w-full opacity-70 transition-opacity duration-200 group-hover:opacity-100">
      {points.slice(0, -1).map((point, index) => (
        <line
          key={index}
          x1={point.x}
          y1={point.y}
          x2={points[index + 1]!.x}
          y2={points[index + 1]!.y}
          stroke={LINES[index % LINES.length]}
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      ))}
      {points.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={3} fill="var(--color-surface)" stroke="var(--color-ink)" strokeWidth={1} />
      ))}
    </svg>
  );
}
