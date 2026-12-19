import { useEffect, useState } from "react";
import { usePrefersReducedMotion } from "../../lib/motionConfig";
import { countWord } from "../../utils/pluralize";

// A hand-placed, fixed six-station layout -- deliberately NOT built on
// GraphCanvas/reactflow/dagre. The landing page must not load either
// (design-brief.md §4's performance requirement: the first-time-visitor
// bundle stays small), and this hero needs no real layout engine anyway --
// it always tells the exact same six-station story.
interface Station {
  id: string;
  name: string;
  x: number;
  y: number;
  stage: "root" | "hop1" | "hop2" | "calm";
}

const STATIONS: Station[] = [
  { id: "payments-db", name: "PaymentsDB", x: 120, y: 130, stage: "root" },
  { id: "checkout", name: "Checkout", x: 260, y: 64, stage: "hop1" },
  { id: "orders", name: "Orders", x: 260, y: 196, stage: "hop1" },
  { id: "inventory", name: "Inventory", x: 420, y: 64, stage: "hop2" },
  { id: "shipping", name: "Shipping", x: 420, y: 196, stage: "hop2" },
  { id: "notifications", name: "Notifications", x: 540, y: 130, stage: "calm" },
];

// [from, to, "a" | "b"] -- two domain lines, same convention buildFlowGraph
// uses for a real workspace, just hard-coded for this one fixture story.
const LINES: Array<[string, string, "a" | "b"]> = [
  ["payments-db", "checkout", "a"],
  ["payments-db", "orders", "a"],
  ["checkout", "inventory", "b"],
  ["orders", "shipping", "b"],
  ["inventory", "notifications", "b"],
  ["shipping", "notifications", "b"],
];

const LINE_COLOR = { a: "var(--color-domain-1)", b: "var(--color-domain-3)" };

type Phase = "calm" | "root" | "hop1" | "hop2" | "notice";

const PHASE_ORDER: Phase[] = ["calm", "root", "hop1", "hop2", "notice"];
const PHASE_DELAY_MS = [0, 600, 850, 1100, 1500]; // design-brief.md §5: settle -> root pulse -> hop stagger (250ms) -> notice

function stationColor(stage: Station["stage"], phase: Phase): string {
  const reached: Record<Phase, Station["stage"][]> = {
    calm: [],
    root: ["root"],
    hop1: ["root", "hop1"],
    hop2: ["root", "hop1", "hop2"],
    notice: ["root", "hop1", "hop2"],
  };
  if (stage === "root" && reached[phase].includes("root")) return "var(--color-disruption)";
  if (stage === "hop1" && reached[phase].includes("hop1")) return "var(--color-impact)";
  if (stage === "hop2" && reached[phase].includes("hop2")) return "var(--color-impact-soft)";
  return "var(--color-surface)";
}

export function LandingHeroMap() {
  const prefersReducedMotion = usePrefersReducedMotion();
  const [phase, setPhase] = useState<Phase>(prefersReducedMotion ? "notice" : "calm");
  const [playCount, setPlayCount] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setPhase("notice");
      return undefined;
    }
    setPhase("calm");
    const timers = PHASE_ORDER.map((p, index) => setTimeout(() => setPhase(p), PHASE_DELAY_MS[index]));
    return () => timers.forEach(clearTimeout);
    // playCount is a pure replay trigger, bumped only by the Replay button.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playCount, prefersReducedMotion]);

  const byId = new Map(STATIONS.map((s) => [s.id, s]));
  const showNotice = phase === "notice";
  const affectedCount = STATIONS.filter((s) => s.stage === "hop1" || s.stage === "hop2").length;

  return (
    <div className="rounded-panel border border-rule bg-surface p-4 shadow-sm">
      <svg viewBox="0 0 620 230" role="img" aria-label="Animated demo: PaymentsDB fails and the disruption spreads to four dependent services" className="w-full">
        {LINES.map(([from, to, line]) => {
          const a = byId.get(from)!;
          const b = byId.get(to)!;
          return <line key={`${from}-${to}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={LINE_COLOR[line]} strokeWidth={3} strokeLinecap="round" opacity={phase === "calm" ? 1 : 0.35} style={{ transition: "opacity 300ms ease" }} />;
        })}
        {STATIONS.map((station) => (
          <g key={station.id} style={{ transition: "transform 150ms ease" }}>
            <circle
              cx={station.x}
              cy={station.y}
              r={station.stage === "root" && phase !== "calm" ? 14 : 10}
              fill={stationColor(station.stage, phase)}
              stroke="var(--color-ink)"
              strokeWidth={station.stage === "calm" ? 1 : 2}
              style={{ transition: "fill 250ms cubic-bezier(0.2,0.8,0.2,1), r 250ms cubic-bezier(0.2,0.8,0.2,1)" }}
              className={station.stage === "root" && phase !== "calm" ? "spidr-live-pulse" : undefined}
            />
            <text x={station.x} y={station.y + 26} textAnchor="middle" fontSize="11" fill="var(--color-slate)">
              {station.name}
            </text>
          </g>
        ))}
      </svg>

      <div className="mt-2 flex min-h-8 items-center justify-between gap-3">
        <p className={`text-sm font-medium text-ink transition-opacity duration-200 ${showNotice ? "opacity-100" : "opacity-0"}`} role={showNotice ? "status" : undefined}>
          {showNotice ? `${countWord(affectedCount, "service")} affected. Notify the Payments and Checkout teams.` : " "}
        </p>
        <button
          type="button"
          onClick={() => setPlayCount((n) => n + 1)}
          className="shrink-0 text-sm font-medium text-slate underline-offset-4 hover:text-ink hover:underline"
        >
          Replay
        </button>
      </div>
    </div>
  );
}
