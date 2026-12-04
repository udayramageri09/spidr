import { render, screen } from "@testing-library/react";
import { MarkerType, Position } from "reactflow";
import { describe, expect, it } from "vitest";
import { buildFlowGraph } from "./buildFlowGraph";
import { GraphCanvas } from "./GraphCanvas";
import type { GraphEdge, GraphNode } from "../../types/api";

const nodes: GraphNode[] = [
  { id: 1, name: "api-gateway", domainId: 1, status: "ACTIVE" },
  { id: 2, name: "auth-service", domainId: 1, status: "ACTIVE" },
  { id: 3, name: "billing-service", domainId: 2, status: "INACTIVE" },
];

const edges: GraphEdge[] = [
  { id: 1, sourceId: 1, targetId: 2 },
  { id: 2, sourceId: 1, targetId: 3 },
];

// The real proof that the fixture's nodes/edges became correctly-wired React
// Flow data -- a pure function, no DOM, no measurement pipeline, so it's
// reliable in a way asserting on rendered .react-flow__edge elements under
// jsdom is not (edges only render once node/handle dimensions are measured
// via ResizeObserver + real layout, neither of which jsdom fully provides).
describe("buildFlowGraph", () => {
  it("produces one flow node per graph node, at distinct positions", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges);
    expect(flowNodes).toHaveLength(nodes.length);
    expect(flowNodes.map((n) => n.id).sort()).toEqual(["1", "2", "3"]);
    expect(flowNodes.map((n) => (n.data as { label: string }).label).sort()).toEqual([
      "api-gateway",
      "auth-service",
      "billing-service",
    ]);
    // Dagre must have actually laid these out, not collapsed them to one spot.
    const positions = flowNodes.map((n) => `${n.position.x},${n.position.y}`);
    expect(new Set(positions).size).toBe(flowNodes.length);
  });

  // Regression test: layoutGraph lays out left-to-right, but React Flow's
  // default node type defaults its handles to top/bottom -- without this,
  // every edge loops around a box instead of running straight across to the
  // next one.
  it("sets sourcePosition: Right and targetPosition: Left on every node, to match the LR layout", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges);
    expect(flowNodes.length).toBeGreaterThan(0);
    for (const node of flowNodes) {
      expect(node.sourcePosition).toBe(Position.Right);
      expect(node.targetPosition).toBe(Position.Left);
    }
  });

  it("produces one flow edge per graph edge, wired to the correct source/target, with an arrowhead", () => {
    const { flowEdges } = buildFlowGraph(nodes, edges);
    expect(flowEdges).toHaveLength(edges.length);
    expect(flowEdges.map((e) => ({ source: e.source, target: e.target })).sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target))).toEqual([
      { source: "1", target: "2" },
      { source: "1", target: "3" },
    ]);
    for (const edge of flowEdges) {
      expect(edge.markerEnd).toEqual({ type: MarkerType.ArrowClosed });
    }
  });
});

describe("GraphCanvas", () => {
  it("renders without crashing and shows every fixture service's name", () => {
    render(<GraphCanvas nodes={nodes} edges={edges} />);

    expect(screen.getByTestId("graph-canvas")).toBeInTheDocument();
    expect(screen.getByText("api-gateway")).toBeInTheDocument();
    expect(screen.getByText("auth-service")).toBeInTheDocument();
    expect(screen.getByText("billing-service")).toBeInTheDocument();
  });

  it("renders a search input for finding a service by name", () => {
    render(<GraphCanvas nodes={nodes} edges={edges} />);
    expect(screen.getByLabelText("Search services")).toBeInTheDocument();
  });
});
