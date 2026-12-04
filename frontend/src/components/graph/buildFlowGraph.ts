import { MarkerType, Position, type Edge, type Node } from "reactflow";
import { layoutGraph } from "../../utils/graphLayout";
import type { GraphEdge, GraphNode } from "../../types/api";

// The real proof that the API's nodes/edges became correctly-wired React
// Flow data doesn't need a browser-grade layout engine, only this pure
// mapping (see GraphCanvas.test.tsx) -- jsdom's measurement/visibility
// pipeline, which real edge *rendering* depends on, is a separate, much less
// reliable thing to assert against directly. Kept in its own file (not
// GraphCanvas.tsx) so that file exports only the component, per Vite's fast-
// refresh convention.
export function buildFlowGraph(nodes: GraphNode[], edges: GraphEdge[]): { flowNodes: Node[]; flowEdges: Edge[] } {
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
    return {
      id: String(node.id),
      position: { x: pos?.x ?? 0, y: pos?.y ?? 0 },
      data: { label: node.name },
      style: { width: pos?.width ?? 172 },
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
