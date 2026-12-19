import { useState } from "react";
import { motion } from "motion/react";
import { postWhatIf } from "../../api/analysis";
import { getApiErrorMessage } from "../../lib/apiError";
import { fadeInUp } from "../../lib/motionConfig";
import { Button } from "../common/Button";
import type { GraphMetrics, WhatIfEdit, WhatIfResult } from "../../types/api";

export interface SimulatedFix {
  key: string;
  label: string;
  edit: WhatIfEdit;
}

interface WhatIfPanelProps {
  workspaceId: number;
  fixes: SimulatedFix[];
}

type RunState = { status: "idle" } | { status: "loading"; key: string } | { status: "error"; message: string } | { status: "loaded"; key: string; result: WhatIfResult };

const METRIC_LABELS: Array<{ key: keyof GraphMetrics; label: string }> = [
  { key: "maxBlastRadiusSize", label: "Largest blast radius" },
  { key: "singlePointOfFailureCount", label: "Single points of failure" },
  { key: "cycleCount", label: "Cycles" },
  { key: "longestChainLength", label: "Longest chain" },
];

// Each applicable health finding (a SPOF, a cycle) gets an inline "Simulate
// a fix" action here. The simulation never writes to the database --
// what-if is an explicit, documented in-memory-only comparison
// (10-analysis-spec.md, M13 change #3) -- this panel only ever calls
// POST .../analysis/what-if, never a real create/update/delete.
export function WhatIfPanel({ workspaceId, fixes }: WhatIfPanelProps) {
  const [runState, setRunState] = useState<RunState>({ status: "idle" });

  function handleSimulate(fix: SimulatedFix) {
    setRunState({ status: "loading", key: fix.key });
    postWhatIf(workspaceId, [fix.edit])
      .then((result) => setRunState({ status: "loaded", key: fix.key, result }))
      .catch((err: unknown) => setRunState({ status: "error", message: getApiErrorMessage(err, "Could not simulate this fix") }));
  }

  if (fixes.length === 0) {
    return <p className="text-sm text-slate-500">No simulate-able fixes for the current findings.</p>;
  }

  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2">
        {fixes.map((fix) => (
          <li key={fix.key}>
            <Button variant="secondary" onClick={() => handleSimulate(fix)} isLoading={runState.status === "loading" && runState.key === fix.key}>
              Simulate: {fix.label}
            </Button>
          </li>
        ))}
      </ul>

      {runState.status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          {runState.message}
        </p>
      )}

      {runState.status === "loaded" && (
        <motion.div {...fadeInUp} className="rounded-control border border-rule p-3">
          <h4 className="text-sm font-semibold text-slate-900">Before / after</h4>
          <dl className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {METRIC_LABELS.map(({ key, label }) => (
              <div key={key}>
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="text-sm text-slate-900">
                  <span>{runState.result.before[key]}</span>
                  <span className="mx-1 text-slate-400">&rarr;</span>
                  <span className="font-semibold">{runState.result.after[key]}</span>
                </dd>
              </div>
            ))}
          </dl>
        </motion.div>
      )}
    </div>
  );
}
