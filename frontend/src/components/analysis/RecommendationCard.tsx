import type { Priority, Recommendation } from "../../types/api";

const PRIORITY_BADGE_CLASS: Record<Priority, string> = {
  P0: "bg-red-100 text-red-700",
  P1: "bg-orange-100 text-orange-800",
  P2: "bg-amber-100 text-amber-800",
  P3: "bg-slate-100 text-slate-600",
};

interface RecommendationCardProps {
  recommendation: Recommendation;
}

// Shared by incident mode and the health dashboard -- both surfaces render
// the exact same Recommendation shape (backend/src/recommendations/types.ts),
// so one component renders it everywhere instead of two near-duplicates.
export function RecommendationCard({ recommendation }: RecommendationCardProps) {
  return (
    <li className="rounded-control border border-rule p-3 text-sm">
      <div className="flex items-center gap-2">
        <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${PRIORITY_BADGE_CLASS[recommendation.priority]}`}>
          {recommendation.priority}
        </span>
        <span className="text-slate-700">{recommendation.reason}</span>
      </div>
      <dl className="mt-2 space-y-1 text-slate-600">
        <div>
          <dt className="inline font-medium text-slate-900">Immediate: </dt>
          <dd className="inline">{recommendation.immediateMitigation}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-slate-900">Permanent fix: </dt>
          <dd className="inline">{recommendation.permanentFix}</dd>
        </div>
        <div>
          <dt className="inline font-medium text-slate-900">Verify: </dt>
          <dd className="inline">{recommendation.verificationStep}</dd>
        </div>
      </dl>
    </li>
  );
}
