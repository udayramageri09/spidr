import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { WhatIfPanel } from "./WhatIfPanel";
import type { WhatIfResult } from "../../types/api";

const { postWhatIfMock } = vi.hoisted(() => ({ postWhatIfMock: vi.fn() }));

vi.mock("../../api/analysis", () => ({ postWhatIf: postWhatIfMock }));

const result: WhatIfResult = {
  before: {
    serviceCount: 5,
    dependencyCount: 6,
    cycleCount: 0,
    longestChainLength: 3,
    maxBlastRadiusSize: 4,
    maxBlastRadiusServiceId: 1,
    singlePointOfFailureCount: 1,
    averageBlastRadiusSize: 2,
  },
  after: {
    serviceCount: 5,
    dependencyCount: 6,
    cycleCount: 0,
    longestChainLength: 3,
    maxBlastRadiusSize: 4,
    maxBlastRadiusServiceId: 1,
    singlePointOfFailureCount: 0,
    averageBlastRadiusSize: 2,
  },
  delta: {
    serviceCount: 0,
    dependencyCount: 0,
    cycleCount: 0,
    longestChainLength: 0,
    maxBlastRadiusSize: 0,
    singlePointOfFailureCount: -1,
    averageBlastRadiusSize: 0,
  },
};

describe("WhatIfPanel", () => {
  it("simulates a fix and shows the before/after metric comparison", async () => {
    postWhatIfMock.mockResolvedValue(result);
    render(
      <WhatIfPanel
        workspaceId={1}
        fixes={[{ key: "spof-1", label: "add a replica of X", edit: { type: "ADD_REPLICA", serviceId: 1 } }]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Simulate: add a replica of X" }));

    await waitFor(() => expect(postWhatIfMock).toHaveBeenCalledWith(1, [{ type: "ADD_REPLICA", serviceId: 1 }]));
    expect(await screen.findByText("Before / after")).toBeInTheDocument();
    // singlePointOfFailureCount: 1 -> 0
    const metric = screen.getByText("Single points of failure").closest("div")!;
    expect(metric).toHaveTextContent("1");
    expect(metric).toHaveTextContent("0");
  });

  it("renders a plain message when there is nothing to simulate", () => {
    render(<WhatIfPanel workspaceId={1} fixes={[]} />);
    expect(screen.getByText(/No simulate-able fixes/)).toBeInTheDocument();
  });
});
