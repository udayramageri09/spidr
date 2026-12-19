import dagre from "@dagrejs/dagre";

// Pure Dagre wrapper -- answers "where do these boxes go", not "how do I draw
// or let the user interact with them." Zero React Flow imports, deliberately:
// this is a layout algorithm (purely geometric), not a rendering library. The
// component layer (components/graph/GraphCanvas.tsx) is the only place that
// imports both this file and React Flow, converting between the two.

export interface LayoutInputNode {
  id: string;
}

export interface LayoutInputEdge {
  id: string;
  source: string;
  target: string;
}

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

// Sized for the "station" node (buildFlowGraph.ts / StationNode.tsx): a
// circle with its label below it, not a rectangle filled edge-to-edge --
// width is the label's budget, height covers circle + gap + label line.
// Exported so buildFlowGraph can set these same values as each React Flow
// node's explicit width/height (second-pass follow-up #1) -- without them,
// React Flow only learns a custom node's real size after its own
// ResizeObserver measures the rendered DOM, so the very first `fitView` (it
// runs before that measurement lands) computes its bounds from a fallback
// size instead of this one, clipping whichever station ends up lowest.
export const NODE_WIDTH = 120;
export const NODE_HEIGHT = 68;

// "LR" (left-to-right) matches the dependency convention: source depends on
// target, so an edge flowing left-to-right reads naturally as "this service
// needs that one."
export function layoutGraph(nodes: LayoutInputNode[], edges: LayoutInputEdge[]): PositionedNode[] {
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({ rankdir: "LR" });
  graph.setDefaultEdgeLabel(() => ({}));

  for (const node of nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    graph.setEdge(edge.source, edge.target);
  }

  dagre.layout(graph);

  return nodes.map((node) => {
    const { x, y } = graph.node(node.id);
    // Dagre positions by center; React Flow positions by top-left corner.
    return { id: node.id, x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2, width: NODE_WIDTH, height: NODE_HEIGHT };
  });
}
