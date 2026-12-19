import { computeBlastRadius } from "./traverse";
import type { DependencyEdge, RootCauseCandidate, ServiceId } from "./types";

// graph/ must have zero imports from outside this directory
// (05-graph-algorithm-spec.md §2), so this evidence-text helper is local
// rather than shared with backend/src/utils/pluralize.ts.
function pluralize(count: number, singular: string, plural: string = `${singular}s`): string {
  return count === 1 ? singular : plural;
}
function countWord(count: number, singular: string, plural?: string): string {
  return `${count} ${pluralize(count, singular, plural)}`;
}

// Root-cause inference (10-analysis-spec.md §3): given a set of SERVICES
// OBSERVED to be failing, rank a list of CANDIDATE origins (which may or may
// not themselves be in the observed-failing set -- a candidate is a
// hypothesis, not a confirmed fact) by how well "this candidate failed, and
// its blast radius is exactly what's actually failing" explains the observed
// world.
//
// This is explicitly NOT a black-box score. Candidates are ranked
// lexicographically by three independently meaningful, independently
// inspectable numbers, in this priority order:
//   1. coverage DESC       -- explain as many observed failures as possible
//   2. falsePositives.length ASC -- among equal coverage, prefer the
//      hypothesis that predicts the fewest failures that were NOT observed
//      (including, notably, the candidate's own failure if it wasn't
//      observed -- SPIDR has no logs/metrics, so "candidate itself isn't
//      confirmed failing" is itself a real precision cost, not free)
//   3. depth ASC            -- among equal coverage and precision, prefer the
//      hypothesis that reaches the farthest observed failure in fewer hops
//      (a short, direct explanation is more likely than a long chain of
//      coincidences)
//   4. serviceId ASC        -- final deterministic tie-break
export function inferRootCauses(
  edges: DependencyEdge[],
  observedFailing: ServiceId[],
  candidates: ServiceId[],
): RootCauseCandidate[] {
  // Deduplicated up front: a repeated id in either list must never change
  // the result. Without this, a duplicate in observedFailing would inflate
  // its own length (the coverage denominator) and could make unexplainedFailures
  // report the same missing service twice; a duplicate candidate would
  // simply produce two identical ranking entries for the same service.
  const uniqueObservedFailing = [...new Set(observedFailing)];
  const uniqueCandidates = [...new Set(candidates)];

  if (uniqueObservedFailing.length === 0) {
    // Nothing to explain -- there is no meaningful way to rank candidates
    // against an empty observed set, so there is nothing to return.
    return [];
  }

  const observedSet = new Set(uniqueObservedFailing);

  const results = uniqueCandidates.map((candidateId) => {
    const blastRadius = computeBlastRadius(edges, candidateId);
    // explainedHopDepth: candidate itself counts as "explained" at depth 0 --
    // the hypothesis is literally "this service failed."
    const explainedHopDepth = new Map<ServiceId, number>([[candidateId, 0]]);
    for (const a of blastRadius.affected) explainedHopDepth.set(a.serviceId, a.hopDepth);
    const explainedSet = new Set(explainedHopDepth.keys());

    const unexplainedFailures = uniqueObservedFailing.filter((id) => !explainedSet.has(id));
    const falsePositives = [...explainedSet].filter((id) => !observedSet.has(id));
    const explainedCount = uniqueObservedFailing.length - unexplainedFailures.length;
    const coverage = explainedCount / uniqueObservedFailing.length;

    const explainedObservedHops = uniqueObservedFailing
      .filter((id) => explainedSet.has(id))
      .map((id) => explainedHopDepth.get(id)!);
    const depth = explainedObservedHops.length > 0 ? Math.max(...explainedObservedHops) : 0;

    const confidence = coverage === 1 && falsePositives.length === 0 ? "HIGH" : coverage >= 0.5 ? "MEDIUM" : "LOW";

    const evidence =
      `Explains ${explainedCount}/${uniqueObservedFailing.length} observed ${pluralize(uniqueObservedFailing.length, "failure", "failures")} within ${countWord(depth, "hop")}; ` +
      `${unexplainedFailures.length} unexplained; ${countWord(falsePositives.length, "unconfirmed/false-positive service")} predicted.`;

    const candidate: RootCauseCandidate = {
      serviceId: candidateId,
      isObservedFailing: observedSet.has(candidateId),
      coverage,
      explainedCount,
      unexplainedFailures,
      falsePositives,
      depth,
      confidence,
      evidence,
    };
    return candidate;
  });

  return results.sort((a, b) => {
    if (a.coverage !== b.coverage) return b.coverage - a.coverage;
    if (a.falsePositives.length !== b.falsePositives.length) return a.falsePositives.length - b.falsePositives.length;
    if (a.depth !== b.depth) return a.depth - b.depth;
    return a.serviceId - b.serviceId;
  });
}
