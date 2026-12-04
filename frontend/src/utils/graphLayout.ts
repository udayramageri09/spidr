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

const NODE_WIDTH = 172;
const NODE_HEIGHT = 48;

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
