import { MarkerType, Position, type Edge, type Node } from "reactflow";
import { layoutGraph } from "../../utils/graphLayout";
import { colorForDomain } from "../../utils/domainColors";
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
  // When true and no impact/multiImpact/cycle/path highlight applies to a
  // given node, tint its neutral background by its domain instead of plain
  // white -- the "domain colours" requirement. Impact/cycle/path highlights
  // always take precedence over a domain tint, never the reverse.
  domainTint?: boolean;
}

// Darkest (closest/most urgent) first -- hop 1 is the most severe shade,
// each additional hop fades one step further toward the background.
const HOP_DEPTH_COLORS = ["#ea580c", "#f97316", "#fb923c", "#fdba74", "#fed7aa"];

function colorForHopDepth(hopDepth: number): string {
  const index = Math.min(hopDepth - 1, HOP_DEPTH_COLORS.length - 1);
  return HOP_DEPTH_COLORS[index];
}

interface NodeAppearance {
  background: string;
  color: string;
  borderColor: string;
  borderStyle?: "solid" | "dashed";
  className?: string;
}

const NEUTRAL: NodeAppearance = { background: "#ffffff", color: "#0f172a", borderColor: "#cbd5e1" };
const DIMMED: NodeAppearance = { background: "#f1f5f9", color: "#94a3b8", borderColor: "#e2e8f0" };

function domainAppearance(domainId: number): NodeAppearance {
  const { background, border } = colorForDomain(domainId);
  return { background, color: "#0f172a", borderColor: border };
}

// The single priority chain every node's look is decided by: an active
// incident/blast-radius highlight always wins (it's the thing the user is
// actively investigating), then a structural cycle flag, then a path-finder
// result, then a plain domain tint, and finally the neutral default. Focus
// mode's dimming is applied by the caller afterward (appearanceFor doesn't
// know about it) so it can mute *any* of the above uniformly.
function appearanceFor(nodeId: number, domainId: number, options: BuildFlowGraphOptions): NodeAppearance {
  const { impact, multiImpact, cycleMemberIds, pathIds, domainTint } = options;

  if (impact) {
    if (nodeId === impact.rootServiceId) {
      return { background: "#dc2626", color: "#ffffff", borderColor: "#991b1b", className: "animate-pulse motion-reduce:animate-none" };
    }
    const affected = impact.affected.find((a) => a.id === nodeId);
    if (affected) {
      return { background: colorForHopDepth(affected.hopDepth), color: "#ffffff", borderColor: "#c2410c" };
    }
    return DIMMED;
  }

  if (multiImpact) {
    if (multiImpact.rootIds.includes(nodeId)) {
      return { background: "#dc2626", color: "#ffffff", borderColor: "#991b1b", className: "animate-pulse motion-reduce:animate-none" };
    }
    const affected = multiImpact.affected.find((a) => a.id === nodeId);
    if (affected) {
      const revealed = multiImpact.revealedHopDepth === undefined || affected.hopDepth <= multiImpact.revealedHopDepth;
      if (!revealed) {
        return domainTint ? domainAppearance(domainId) : NEUTRAL;
      }
      return { background: colorForHopDepth(affected.hopDepth), color: "#ffffff", borderColor: "#c2410c" };
    }
    return domainTint ? domainAppearance(domainId) : DIMMED;
  }

  if (cycleMemberIds?.has(nodeId)) {
    const base = domainTint ? domainAppearance(domainId) : NEUTRAL;
    return { ...base, borderColor: "#dc2626", borderStyle: "dashed" };
  }

  if (pathIds && pathIds.length > 0) {
    const index = pathIds.indexOf(nodeId);
    if (index !== -1) {
      return { background: "#4f46e5", color: "#ffffff", borderColor: "#3730a3" };
    }
    return domainTint ? domainAppearance(domainId) : DIMMED;
  }

  if (domainTint) {
    return domainAppearance(domainId);
  }

  return NEUTRAL;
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
  const focusedIds = options.focusedIds;

  const flowNodes: Node[] = nodes.map((node) => {
    const pos = positionById.get(String(node.id));
    const isFocusedOut = focusedIds !== undefined && !focusedIds.has(node.id);
    const appearance = isFocusedOut ? DIMMED : appearanceFor(node.id, node.domainId, options);
    return {
      id: String(node.id),
      position: { x: pos?.x ?? 0, y: pos?.y ?? 0 },
      data: { label: node.name },
      className: isFocusedOut ? undefined : appearance.className,
      style: {
        width: pos?.width ?? 172,
        background: appearance.background,
        color: appearance.color,
        border: `${appearance.borderStyle === "dashed" ? "2px dashed" : "1px solid"} ${appearance.borderColor}`,
        transition: "background-color 300ms ease, border-color 300ms ease, color 300ms ease, opacity 300ms ease",
      },
      // layoutGraph lays out left-to-right (rankdir: "LR"), but React Flow's
      // default node type defaults its handles to top/bottom -- without
      // this, an edge between two LR-adjacent boxes has to loop around from
      // a bottom handle to a top one instead of running straight across.
      // Setting these two props is sufficient on their own: React Flow's
      // built-in default node reads sourcePosition/targetPosition directly
      // off the node object (see DefaultNode's own prop defaults), so no
      // custom node component is needed here.
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
    };
  });

  // An edge is "on" the active highlight when both endpoints are: for
  // impact/multiImpact, both revealed and part of the same blast radius; for
  // a cycle, both members of the same component; for a path, adjacent in the
  // path sequence. Revealed-but-not-yet-reached edges fall back to the plain
  // style so the ripple's staging is visible on edges too, not just nodes.
  function edgeIsActive(sourceId: number, targetId: number): boolean {
    const { multiImpact, cycleMemberIds, pathIds } = options;
    if (multiImpact) {
      const sourceRevealed = isRevealed(sourceId, multiImpact);
      const targetRevealed = isRevealed(targetId, multiImpact);
      return sourceRevealed && targetRevealed;
    }
    if (cycleMemberIds) {
      return cycleMemberIds.has(sourceId) && cycleMemberIds.has(targetId);
    }
    if (pathIds && pathIds.length > 0) {
      for (let i = 0; i < pathIds.length - 1; i += 1) {
        if (pathIds[i] === sourceId && pathIds[i + 1] === targetId) return true;
      }
    }
    return false;
  }

  function isRevealed(nodeId: number, multiImpact: MultiImpactHighlight): boolean {
    if (multiImpact.rootIds.includes(nodeId)) return true;
    const affected = multiImpact.affected.find((a) => a.id === nodeId);
    if (!affected) return false;
    return multiImpact.revealedHopDepth === undefined || affected.hopDepth <= multiImpact.revealedHopDepth;
  }

  // Edges flow source -> target: an arrowhead at the target end makes the
  // dependency direction ("source depends on target") visible at a glance.
  const flowEdges: Edge[] = edges.map((edge) => {
    const isFocusedOut =
      focusedIds !== undefined && (!focusedIds.has(edge.sourceId) || !focusedIds.has(edge.targetId));
    const active = !isFocusedOut && edgeIsActive(edge.sourceId, edge.targetId);
    return {
      id: String(edge.id),
      source: String(edge.sourceId),
      target: String(edge.targetId),
      markerEnd: { type: MarkerType.ArrowClosed },
      className: active ? "spidr-edge-flow" : undefined,
      style: isFocusedOut ? { opacity: 0.25 } : undefined,
    };
  });

  return { flowNodes, flowEdges };
}
