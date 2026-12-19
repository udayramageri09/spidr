import type { HealthReportResult } from "./healthReport";
import type { IncidentAnalysisResult } from "./incidentAnalysis";
import { countWord } from "../../utils/pluralize";

function csvEscape(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// Markdown structure fixed by the M13 change request: summary, likely root
// cause + evidence, impact by hop, teams/on-call to notify, a remediation
// checklist (immediate -> permanent -> verify, as `- [ ]` items), and an
// empty post-mortem timeline for the responder to fill in by hand.
export function incidentReportToMarkdown(result: IncidentAnalysisResult): string {
  const lines: string[] = [];

  lines.push("# Incident Report", "");

  lines.push("## Summary");
  lines.push(
    `${countWord(result.failedServices.length, "service")} reported failing: ${result.failedServices.map((s) => s.name).join(", ") || "none"}. ` +
      `${countWord(result.impact.affectedServiceCount, "additional service is", "additional services are")} affected.`,
  );
  lines.push("");

  lines.push("## Likely Root Cause");
  if (result.rootCauses.length > 0) {
    const top = result.rootCauses[0]!;
    lines.push(`**${top.serviceName}** -- confidence: ${top.confidence}`);
    lines.push(top.evidence);
    if (top.recentActivity.length > 0) {
      lines.push("", "Recent activity:");
      for (const entry of top.recentActivity) lines.push(`- ${entry}`);
    }
  } else {
    lines.push("No root cause candidates could be inferred.");
  }
  lines.push("");

  lines.push("## Impact by Hop");
  const byHop = new Map<number, string[]>();
  for (const service of result.impact.affectedServices) {
    if (!byHop.has(service.hopDepth)) byHop.set(service.hopDepth, []);
    byHop.get(service.hopDepth)!.push(service.name);
  }
  if (byHop.size === 0) {
    lines.push("- No downstream services affected.");
  } else {
    for (const hop of [...byHop.keys()].sort((a, b) => a - b)) {
      lines.push(`- Hop ${hop}: ${byHop.get(hop)!.join(", ")}`);
    }
  }
  lines.push("");

  lines.push("## Teams / On-Call to Notify");
  if (result.teamsToNotify.length > 0) {
    for (const team of result.teamsToNotify) lines.push(`- ${team.domainName} (lead: ${team.leadName})`);
  } else {
    lines.push("- No teams identified.");
  }
  lines.push("");

  lines.push("## Remediation Checklist");
  for (const rec of result.recommendations) lines.push(`- [ ] (Immediate) ${rec.immediateMitigation}`);
  for (const rec of result.recommendations) lines.push(`- [ ] (Permanent) ${rec.permanentFix}`);
  for (const rec of result.recommendations) lines.push(`- [ ] (Verify) ${rec.verificationStep}`);
  if (result.recommendations.length === 0) lines.push("- [ ] No recommendations were generated for this incident.");
  lines.push("");

  lines.push("## Post-Mortem Timeline");
  lines.push("_(to be filled in)_", "");

  return lines.join("\n");
}

export function incidentReportToCsv(result: IncidentAnalysisResult): string {
  const header = "serviceId,serviceName,hopDepth,domainId";
  const rows = result.impact.affectedServices.map(
    (s) => `${s.id},${csvEscape(s.name)},${s.hopDepth},${s.domainId}`,
  );
  return [header, ...rows].join("\n");
}

export function healthReportToMarkdown(result: HealthReportResult): string {
  const lines: string[] = [];

  lines.push("# Workspace Health Report", "");

  lines.push("## Summary");
  lines.push(
    `${countWord(result.totalServices, "service")}, ${countWord(result.totalDependencies, "dependency edge")}, ${countWord(result.cycles.length, "cycle")} detected.`,
  );
  lines.push("");

  lines.push("## Cycles");
  if (result.cycles.length > 0) {
    for (const cycle of result.cycles) {
      const names = cycle.members.map((m) => m.name).join(" -> ");
      lines.push(`- ${names}${cycle.hasCriticalMember ? " (includes a CRITICAL-tier service)" : ""}`);
    }
  } else {
    lines.push("- No cycles detected.");
  }
  lines.push("");

  lines.push("## Longest Dependency Chain");
  lines.push(`Length: ${countWord(result.longestChain.length, "component")}, ${countWord(result.longestChain.totalServiceCount, "service")} total.`);
  if (result.longestChain.chain.length > 0) {
    lines.push(result.longestChain.chain.map((component) => component.map((s) => s.name).join("/")).join(" -> "));
  }
  lines.push("");

  lines.push("## Top Criticality Ranking");
  if (result.criticalityRanking.length > 0) {
    for (const c of result.criticalityRanking) lines.push(`- ${c.serviceName}: blast radius ${c.blastRadiusSize}`);
  } else {
    lines.push("- No services in this workspace.");
  }
  lines.push("");

  lines.push("## Top Risk Ranking");
  if (result.riskRanking.length > 0) {
    for (const r of result.riskRanking) {
      lines.push(`- ${r.serviceName}: risk score ${r.riskScore} (blast radius ${r.blastRadiusSize} x tier weight ${r.tierWeight})`);
    }
  } else {
    lines.push("- No services in this workspace.");
  }
  lines.push("");

  lines.push("## Ownership Gaps");
  if (result.ownershipGaps.length > 0) {
    for (const g of result.ownershipGaps) lines.push(`- ${g.serviceName} (${g.tier}): no on-call contact on file.`);
  } else {
    lines.push("- No CRITICAL or HIGH tier services are missing an on-call contact.");
  }
  lines.push("");

  lines.push("## Remediation Checklist");
  for (const rec of result.recommendations) lines.push(`- [ ] (Immediate) ${rec.immediateMitigation}`);
  for (const rec of result.recommendations) lines.push(`- [ ] (Permanent) ${rec.permanentFix}`);
  for (const rec of result.recommendations) lines.push(`- [ ] (Verify) ${rec.verificationStep}`);
  if (result.recommendations.length === 0) lines.push("- [ ] No findings required a recommendation.");
  lines.push("");

  return lines.join("\n");
}

export function healthReportToCsv(result: HealthReportResult): string {
  const header = "serviceId,serviceName,blastRadiusSize,riskScore,tierWeight,ownershipGap";
  const rowByService = new Map<
    number,
    { serviceName: string; blastRadiusSize: number | ""; riskScore: number | ""; tierWeight: number | ""; ownershipGap: boolean }
  >();

  for (const c of result.criticalityRanking) {
    rowByService.set(c.serviceId, { serviceName: c.serviceName, blastRadiusSize: c.blastRadiusSize, riskScore: "", tierWeight: "", ownershipGap: false });
  }
  for (const r of result.riskRanking) {
    const existing = rowByService.get(r.serviceId);
    rowByService.set(r.serviceId, {
      serviceName: r.serviceName,
      blastRadiusSize: existing?.blastRadiusSize ?? r.blastRadiusSize,
      riskScore: r.riskScore,
      tierWeight: r.tierWeight,
      ownershipGap: existing?.ownershipGap ?? false,
    });
  }
  // A service missing an on-call contact may not be ranked in either top-N
  // list above (e.g. an isolated CRITICAL service with zero blast radius) --
  // still gets its own row so the gap isn't silently dropped from the export.
  for (const g of result.ownershipGaps) {
    const existing = rowByService.get(g.serviceId);
    rowByService.set(g.serviceId, {
      serviceName: g.serviceName,
      blastRadiusSize: existing?.blastRadiusSize ?? "",
      riskScore: existing?.riskScore ?? "",
      tierWeight: existing?.tierWeight ?? "",
      ownershipGap: true,
    });
  }

  const rows = [...rowByService.entries()].map(
    ([id, row]) => `${id},${csvEscape(row.serviceName)},${row.blastRadiusSize},${row.riskScore},${row.tierWeight},${row.ownershipGap}`,
  );
  return [header, ...rows].join("\n");
}
