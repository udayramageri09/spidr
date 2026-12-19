import { memo } from "react";
import { Handle, Position, type NodeProps } from "reactflow";

// The transit-map visual language (design-brief.md §2): every service is a
// circular "station," white fill / ink stroke at rest. Only an active
// incident changes the fill -- red for the failing origin, orange for an
// affected station (lighter orange past hop 1), grey/desaturated for a
// station the incident hasn't touched. Domain colour lives entirely on the
// connecting "lines" (buildFlowGraph's edge styling), never on the station
// itself. "selected" is a pre-incident state (Incident mode's picker, before
// Run is pressed) -- a ring, not a fill, so it stays visually distinct from
// an already-confirmed "root" failure -- see second-pass requests #1 and #2.
export type StationStatus = "neutral" | "selected" | "root" | "hop1" | "hop2plus" | "dimmed" | "cycle" | "path";

export interface StationNodeData {
  label: string;
  status: StationStatus;
  pulse?: boolean;
  // Lets a station be a real, natively keyboard-accessible control (a
  // <button>, not a div relying on React Flow's own node-click wiring) --
  // Enter/Space activate it exactly like a click, with no extra code at the
  // call site (design-brief.md second-pass request #2's "keyboard
  // accessible" station picker).
  onActivate?: () => void;
  selected?: boolean;
}

const DIAMETER = 40;
const RADIUS = DIAMETER / 2;
const CIRCLE_TOP = 4;
export const STATION_CENTER_Y = CIRCLE_TOP + RADIUS;
export const STATION_BOX_WIDTH = 120;
export const STATION_CIRCLE_LEFT = (STATION_BOX_WIDTH - DIAMETER) / 2;
export const STATION_CIRCLE_RIGHT = STATION_CIRCLE_LEFT + DIAMETER;

const APPEARANCE: Record<
  StationStatus,
  { fill: string; stroke: string; strokeWidth: number; dashed?: boolean; labelClass: string }
> = {
  neutral: { fill: "var(--color-surface)", stroke: "var(--color-ink)", strokeWidth: 2, labelClass: "text-slate" },
  selected: { fill: "var(--color-surface)", stroke: "var(--color-disruption)", strokeWidth: 3, labelClass: "text-ink" },
  root: {
    fill: "var(--color-disruption)",
    stroke: "color-mix(in srgb, var(--color-disruption) 80%, black)",
    strokeWidth: 2,
    labelClass: "text-ink",
  },
  hop1: { fill: "var(--color-impact)", stroke: "var(--color-disruption)", strokeWidth: 2, labelClass: "text-ink" },
  hop2plus: { fill: "var(--color-impact-soft)", stroke: "var(--color-disruption)", strokeWidth: 2, labelClass: "text-ink" },
  dimmed: { fill: "var(--color-paper)", stroke: "var(--color-rule)", strokeWidth: 1, labelClass: "text-slate" },
  cycle: { fill: "var(--color-surface)", stroke: "var(--color-disruption)", strokeWidth: 2, dashed: true, labelClass: "text-ink" },
  path: { fill: "var(--color-ink)", stroke: "var(--color-ink)", strokeWidth: 2, labelClass: "text-ink" },
};

function StationNodeComponent({ data }: NodeProps<StationNodeData>) {
  const appearance = APPEARANCE[data.status];
  const circle = (
    <div
      aria-hidden="true"
      className={data.pulse ? "spidr-live-pulse" : undefined}
      style={{
        width: DIAMETER,
        height: DIAMETER,
        marginTop: CIRCLE_TOP,
        borderRadius: "9999px",
        boxSizing: "border-box",
        background: appearance.fill,
        border: `${appearance.strokeWidth}px ${appearance.dashed ? "dashed" : "solid"} ${appearance.stroke}`,
        transition: "background-color 300ms ease, border-color 300ms ease",
      }}
    />
  );

  return (
    <div style={{ width: STATION_BOX_WIDTH }} className="relative flex flex-col items-center">
      <Handle
        type="target"
        position={Position.Left}
        style={{ top: STATION_CENTER_Y, left: STATION_CIRCLE_LEFT, background: "transparent", border: "none" }}
      />
      {data.onActivate ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            data.onActivate?.();
          }}
          aria-pressed={data.selected ?? false}
          aria-label={data.selected ? `${data.label} (selected)` : data.label}
          title={data.label}
          className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {circle}
        </button>
      ) : (
        <div title={data.label}>{circle}</div>
      )}
      <div
        className={`mt-0.5 max-w-full truncate text-center leading-tight ${appearance.labelClass}`}
        // 12px floor, boosted by GraphCanvas's LabelScaleSync whenever the
        // current zoom (starting with the initial fitView) would otherwise
        // render it smaller on screen -- see that component's comment.
        style={{ fontSize: "calc(12px * var(--spidr-label-scale, 1))" }}
      >
        {data.label}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        style={{ top: STATION_CENTER_Y, left: STATION_CIRCLE_RIGHT, background: "transparent", border: "none" }}
      />
    </div>
  );
}

export const StationNode = memo(StationNodeComponent);
