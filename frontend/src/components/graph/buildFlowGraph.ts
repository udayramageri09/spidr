import { MarkerType, Position, type Edge, type Node } from "reactflow";
import { layoutGraph } from "../../utils/graphLayout";
import type { GraphEdge, GraphNode } from "../../types/api";

export interface ImpactHighlight {
  rootServiceId: number;
  affected: Array<{ id: number; hopDepth: number }>;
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
}

// No report yet: every node keeps the plain, neutral look. Once a report
// exists, the root is called out distinctly, each affected node is shaded by
// how many hops away it is from the root (darker = more directly impacted),
// and everything else fades into the background to keep focus on the blast
// radius itself.
function appearanceFor(nodeId: number, impact: ImpactHighlight | undefined): NodeAppearance {
  if (!impact) {
    return { background: "#ffffff", color: "#0f172a", borderColor: "#cbd5e1" };
  }
  if (nodeId === impact.rootServiceId) {
    return { background: "#dc2626", color: "#ffffff", borderColor: "#991b1b" };
  }
  const affected = impact.affected.find((a) => a.id === nodeId);
  if (!affected) {
    return { background: "#f1f5f9", color: "#94a3b8", borderColor: "#e2e8f0" };
  }
  return { background: colorForHopDepth(affected.hopDepth), color: "#ffffff", borderColor: "#c2410c" };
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
  impact?: ImpactHighlight,
): { flowNodes: Node[]; flowEdges: Edge[] } {
  const layoutInputNodes = nodes.map((node) => ({ id: String(node.id) }));
  const layoutInputEdges = edges.map((edge) => ({
    id: String(edge.id),
    source: String(edge.sourceId),
    target: String(edge.targetId),
  }));
  const positioned = layoutGraph(layoutInputNodes, layoutInputEdges);
  const positionById = new Map(positioned.map((p) => [p.id, p]));

  const flowNodes: Node[] = nodes.map((node) => {
    const pos = positionById.get(String(node.id));
    const appearance = appearanceFor(node.id, impact);
    return {
      id: String(node.id),
      position: { x: pos?.x ?? 0, y: pos?.y ?? 0 },
      data: { label: node.name },
      style: {
        width: pos?.width ?? 172,
        background: appearance.background,
        color: appearance.color,
        border: `1px solid ${appearance.borderColor}`,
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

  // Edges flow source -> target: an arrowhead at the target end makes the
  // dependency direction ("source depends on target") visible at a glance.
  const flowEdges: Edge[] = edges.map((edge) => ({
    id: String(edge.id),
    source: String(edge.sourceId),
    target: String(edge.targetId),
    markerEnd: { type: MarkerType.ArrowClosed },
  }));

  return { flowNodes, flowEdges };
}
