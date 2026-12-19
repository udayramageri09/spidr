import { MarkerType, Position, type Edge, type Node } from "reactflow";
import { layoutGraph, NODE_WIDTH, NODE_HEIGHT } from "../../utils/graphLayout";
import { colorForDomain } from "../../utils/domainColors";
import type { StationNodeData, StationStatus } from "./StationNode";
import type { GraphEdge, GraphNode } from "../../types/api";

export interface ImpactHighlight {
  rootServiceId: number;
  affected: Array<{ id: number; hopDepth: number }>;
}

// Incident mode's multi-source ripple (10-analysis-spec.md §2). `revealedHopDepth`
// drives the staged reveal: a service affected at a hop greater than this
// value is rendered in its plain, unrevealed state, even though the full
// result already arrived -- the "ripple" is a presentation-layer illusion
// over data we already have, not a sequence of separate network calls.
// Leaving it `undefined` reveals every hop immediately (used when
// prefers-reduced-motion is set, or for a static/printed view).
export interface MultiImpactHighlight {
  rootIds: number[];
  affected: Array<{ id: number; hopDepth: number }>;
  revealedHopDepth?: number;
}

export interface BuildFlowGraphOptions {
  impact?: ImpactHighlight;
  multiImpact?: MultiImpactHighlight;
  // A distinct treatment from impact/multiImpact -- cycles are a standing
  // structural fact about the graph, not tied to any particular incident.
  cycleMemberIds?: Set<number>;
  // An ordered chain of service ids from the path finder (10-analysis-spec.md
  // §8's forward direction) -- highlighted as a single, distinct chain.
  pathIds?: number[];
  // Focus mode (bounded neighborhood): every node/edge NOT in this set is
  // dimmed, regardless of any other highlight above. `undefined` means focus
  // mode is off and nothing is dimmed.
  focusedIds?: Set<number>;
  // Incident mode's picker, before Run is pressed (second-pass request #2):
  // a station the caller has marked as about to fail, drawn as a ring
  // rather than a fill so it reads as "selected," not "already failing."
  // Only applies when no impact/multiImpact/cycle/path highlight is active.
  selectedIds?: Set<number>;
  // Lets every station render as a real, keyboard-accessible control (a
  // <button>) instead of a plain div -- omit to make stations inert, same as
  // before this option existed. Not included in GraphCanvas's memoization
  // dependencies: the handlers this app passes only ever use React's
  // functional setState form, so an older closure is still correct even if
  // this exact function reference goes stale between renders.
  onStationActivate?: (serviceId: number) => void;
}

// The transit-map visual language (design-brief.md §2, second-pass request
// #1): a station is always white-fill/ink-stroke at rest -- domain colour
// lives on the connecting "lines" (edges) below, never on the station
// itself. Only an active incident changes a station's fill, and only to one
// of a few fixed states (root/hop1/hop2plus/dimmed); everything else
// (cycle/path/neutral) keeps the white fill with a distinct stroke instead.
function isRevealed(nodeId: number, multiImpact: MultiImpactHighlight): boolean {
  if (multiImpact.rootIds.includes(nodeId)) return true;
  const affected = multiImpact.affected.find((a) => a.id === nodeId);
  if (!affected) return false;
  return multiImpact.revealedHopDepth === undefined || affected.hopDepth <= multiImpact.revealedHopDepth;
}

function stationStatusFor(nodeId: number, options: BuildFlowGraphOptions): { status: StationStatus; pulse?: boolean } {
  const { impact, multiImpact, cycleMemberIds, pathIds } = options;

  if (impact) {
    if (nodeId === impact.rootServiceId) return { status: "root", pulse: true };
    const affected = impact.affected.find((a) => a.id === nodeId);
    if (affected) return { status: affected.hopDepth <= 1 ? "hop1" : "hop2plus" };
    return { status: "dimmed" };
  }

  if (multiImpact) {
    if (multiImpact.rootIds.includes(nodeId)) return { status: "root", pulse: true };
    const affected = multiImpact.affected.find((a) => a.id === nodeId);
    if (affected) {
      if (!isRevealed(nodeId, multiImpact)) return { status: "dimmed" };
      return { status: affected.hopDepth <= 1 ? "hop1" : "hop2plus" };
    }
    return { status: "dimmed" };
  }

  if (cycleMemberIds?.has(nodeId)) return { status: "cycle" };

  if (pathIds && pathIds.length > 0) {
    return { status: pathIds.includes(nodeId) ? "path" : "dimmed" };
  }

  if (options.selectedIds?.has(nodeId)) return { status: "selected" };

  return { status: "neutral" };
}

// The real proof that the API's nodes/edges became correctly-wired React
// Flow data doesn't need a browser-grade layout engine, only this pure
// mapping (see GraphCanvas.test.tsx) -- jsdom's measurement/visibility
// pipeline, which real edge *rendering* depends on, is a separate, much less
// reliable thing to assert against directly. Kept in its own file (not
// GraphCanvas.tsx) so that file exports only the component, per Vite's fast-
// refresh convention.
export function buildFlowGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: BuildFlowGraphOptions = {},
): { flowNodes: Node[]; flowEdges: Edge[] } {
  const layoutInputNodes = nodes.map((node) => ({ id: String(node.id) }));
  const layoutInputEdges = edges.map((edge) => ({
    id: String(edge.id),
    source: String(edge.sourceId),
    target: String(edge.targetId),
  }));
  const positioned = layoutGraph(layoutInputNodes, layoutInputEdges);
  const positionById = new Map(positioned.map((p) => [p.id, p]));
  const domainById = new Map(nodes.map((n) => [n.id, n.domainId]));
  const focusedIds = options.focusedIds;

  const flowNodes: Node[] = nodes.map((node) => {
    const pos = positionById.get(String(node.id));
    const isFocusedOut = focusedIds !== undefined && !focusedIds.has(node.id);
    const { status, pulse } = isFocusedOut ? { status: "dimmed" as StationStatus, pulse: undefined } : stationStatusFor(node.id, options);
    const data: StationNodeData = {
      label: node.name,
      status,
      pulse,
      selected: options.selectedIds?.has(node.id),
      onActivate: options.onStationActivate ? () => options.onStationActivate!(node.id) : undefined,
    };
    return {
      id: String(node.id),
      type: "station",
      position: { x: pos?.x ?? 0, y: pos?.y ?? 0 },
      // Matches the size layoutGraph already assumed for this node's spacing
      // -- gives the very first fitView (run before React Flow's own
      // ResizeObserver measures the rendered DOM) an accurate bound right
      // away, so it never clips the lowest station on first load.
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      data,
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
    };
  });

  // A node (or edge endpoint) is "involved" in an impact/multiImpact
  // highlight once it's the root or a (revealed) affected service -- used to
  // decide whether an edge sits on the active blast-radius path, the same
  // concept `stationStatusFor` above uses per-node.
  function isInvolved(nodeId: number): boolean {
    const { impact, multiImpact } = options;
    if (impact) return nodeId === impact.rootServiceId || impact.affected.some((a) => a.id === nodeId);
    if (multiImpact) return isRevealed(nodeId, multiImpact);
    return false;
  }

  // Edges flow source -> target: an arrowhead at the target end makes the
  // dependency direction ("source depends on target") visible at a glance.
  // Base state is always a thick line coloured by the source service's
  // domain (design-brief.md §2's "line") -- an active incident, a cycle or a
  // path-finder result override that with their own distinct treatment, in
  // that priority order, the same way station fills are decided above.
  const flowEdges: Edge[] = edges.map((edge) => {
    const { sourceId, targetId } = edge;
    const isFocusedOut = focusedIds !== undefined && (!focusedIds.has(sourceId) || !focusedIds.has(targetId));
    // An active incident doesn't just light up the involved edges -- every
    // *other* edge has to read as "not part of this," the same way an
    // uninvolved station turns "dimmed" (design-brief.md §2's "all other
    // stations desaturate"). Without this, a non-involved edge kept its full-
    // opacity, domain-coloured "line" treatment regardless of the incident.
    const isDimmedByIncident =
      (options.impact !== undefined || options.multiImpact !== undefined) &&
      !(isInvolved(sourceId) && isInvolved(targetId));

    let stroke: string;
    let strokeWidth = 3;
    let dashed = false;
    let animated = false;

    if ((options.impact || options.multiImpact) && isInvolved(sourceId) && isInvolved(targetId)) {
      stroke = "var(--color-disruption)";
      strokeWidth = 4;
      animated = true;
    } else if (options.cycleMemberIds?.has(sourceId) && options.cycleMemberIds?.has(targetId)) {
      stroke = "var(--color-disruption)";
      strokeWidth = 3;
      dashed = true;
    } else if (options.pathIds && options.pathIds.some((id, i) => id === sourceId && options.pathIds![i + 1] === targetId)) {
      stroke = "var(--color-ink)";
      strokeWidth = 4;
      animated = true;
    } else if (isDimmedByIncident) {
      // Same muted stroke token a "dimmed" station uses for its border
      // (StationNode.tsx's APPEARANCE.dimmed) instead of the domain-coloured
      // line -- only the active blast radius should read as lit up.
      stroke = "var(--color-rule)";
    } else {
      stroke = colorForDomain(domainById.get(sourceId) ?? 0).line;
    }

    return {
      id: String(edge.id),
      source: String(sourceId),
      target: String(targetId),
      markerEnd: { type: MarkerType.ArrowClosed, color: isFocusedOut ? undefined : stroke },
      className: animated && !isFocusedOut ? "spidr-edge-flow" : undefined,
      style: {
        stroke,
        strokeWidth,
        strokeDasharray: dashed ? "6 4" : undefined,
        opacity: isFocusedOut ? 0.25 : isDimmedByIncident ? 0.35 : 1,
        transition: "stroke 300ms ease, opacity 300ms ease",
      },
    };
  });

  return { flowNodes, flowEdges };
}
