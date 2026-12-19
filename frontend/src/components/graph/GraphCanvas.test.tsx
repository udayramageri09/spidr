import { render, screen } from "@testing-library/react";
import { Position } from "reactflow";
import { describe, expect, it } from "vitest";
import { buildFlowGraph } from "./buildFlowGraph";
import { GraphCanvas } from "./GraphCanvas";
import { colorForDomain } from "../../utils/domainColors";
import type { GraphEdge, GraphNode } from "../../types/api";
import type { StationNodeData } from "./StationNode";

const nodes: GraphNode[] = [
  { id: 1, name: "api-gateway", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  { id: 2, name: "auth-service", domainId: 1, status: "ACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
  { id: 3, name: "billing-service", domainId: 2, status: "INACTIVE", type: null, tier: null, description: null, onCallContact: null, repoUrl: null },
];

const edges: GraphEdge[] = [
  { id: 1, sourceId: 1, targetId: 2 },
  { id: 2, sourceId: 1, targetId: 3 },
];

function dataOf(flowNodes: ReturnType<typeof buildFlowGraph>["flowNodes"], id: number): StationNodeData {
  return flowNodes.find((n) => n.id === String(id))!.data as StationNodeData;
}

// The real proof that the fixture's nodes/edges became correctly-wired React
// Flow data -- a pure function, no DOM, no measurement pipeline, so it's
// reliable in a way asserting on rendered .react-flow__edge elements under
// jsdom is not (edges only render once node/handle dimensions are measured
// via ResizeObserver + real layout, neither of which jsdom fully provides).
describe("buildFlowGraph", () => {
  it("produces one flow node per graph node, at distinct positions, each a 'station' node", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges);
    expect(flowNodes).toHaveLength(nodes.length);
    expect(flowNodes.map((n) => n.id).sort()).toEqual(["1", "2", "3"]);
    expect(flowNodes.every((n) => n.type === "station")).toBe(true);
    expect(flowNodes.map((n) => (n.data as StationNodeData).label).sort()).toEqual([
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

  it("with no highlight active, every station is plain 'neutral' (white fill, ink stroke)", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges);
    for (const node of flowNodes) {
      expect((node.data as StationNodeData).status).toBe("neutral");
    }
  });

  it("colors the root station 'root', shades affected stations by hopDepth, and dims everything else", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges, {
      impact: {
        rootServiceId: 3, // billing-service
        affected: [{ id: 1, hopDepth: 1 }], // api-gateway, 1 hop from billing-service
      },
    });

    expect(dataOf(flowNodes, 3).status).toBe("root"); // root
    expect(dataOf(flowNodes, 1).status).toBe("hop1"); // hop 1
    expect(dataOf(flowNodes, 2).status).toBe("dimmed"); // unaffected, dimmed
  });

  it("gives hop-2+ stations a distinct status from hop 1", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges, {
      impact: {
        rootServiceId: 3,
        affected: [
          { id: 1, hopDepth: 1 },
          { id: 2, hopDepth: 2 },
        ],
      },
    });
    expect(dataOf(flowNodes, 1).status).toBe("hop1");
    expect(dataOf(flowNodes, 2).status).toBe("hop2plus");
  });

  it("marks a pre-run selection with the 'selected' status, not 'root' -- it isn't a confirmed failure yet", () => {
    const { flowNodes } = buildFlowGraph(nodes, edges, { selectedIds: new Set([3]) });
    expect(dataOf(flowNodes, 3).status).toBe("selected");
    expect(dataOf(flowNodes, 3).selected).toBe(true);
    expect(dataOf(flowNodes, 1).status).toBe("neutral");
  });

  it("wires onStationActivate into each station's onActivate, scoped to that station's own id", () => {
    const activated: number[] = [];
    const { flowNodes } = buildFlowGraph(nodes, edges, { onStationActivate: (id) => activated.push(id) });
    dataOf(flowNodes, 2).onActivate?.();
    expect(activated).toEqual([2]);
  });

  it("produces one flow edge per graph edge, wired to the correct source/target", () => {
    const { flowEdges } = buildFlowGraph(nodes, edges);
    expect(flowEdges).toHaveLength(edges.length);
    expect(flowEdges.map((e) => ({ source: e.source, target: e.target })).sort((a, b) => a.source.localeCompare(b.source) || a.target.localeCompare(b.target))).toEqual([
      { source: "1", target: "2" },
      { source: "1", target: "3" },
    ]);
  });

  it("colors a base-state edge thickly by its source service's domain -- the 'line' metaphor", () => {
    const { flowEdges } = buildFlowGraph(nodes, edges);
    const edgeOneToTwo = flowEdges.find((e) => e.source === "1" && e.target === "2")!;
    expect((edgeOneToTwo.style as { stroke: string }).stroke).toBe(colorForDomain(1).line);
    expect((edgeOneToTwo.style as { strokeWidth: number }).strokeWidth).toBeGreaterThanOrEqual(3);
  });

  it("overrides an edge's colour to disruption-red once both endpoints are involved in an active incident", () => {
    const { flowEdges } = buildFlowGraph(nodes, edges, {
      impact: { rootServiceId: 3, affected: [{ id: 1, hopDepth: 1 }] },
    });
    const activeEdge = flowEdges.find((e) => e.source === "1" && e.target === "3")!;
    expect((activeEdge.style as { stroke: string }).stroke).toBe("var(--color-disruption)");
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
