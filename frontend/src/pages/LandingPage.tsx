import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { createDemoSession } from "../api/demo";
import { getWorkspaceGraph } from "../api/workspaces";
import { setToken } from "../lib/session";
import { isAuthenticated } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import type { WorkspaceGraphResponse } from "../types/api";
import { Button } from "../components/common/Button";
import { Logo } from "../components/common/Logo";
import { ThemeToggle } from "../components/common/ThemeToggle";
import { LandingHeroMap } from "../components/landing/LandingHeroMap";
import { fadeInUp, hoverLift } from "../lib/motionConfig";

const STEPS = [
  {
    number: 1,
    title: "Map your services",
    body: "Model domains, services and dependencies once — SPIDR lays the whole topology out as an interactive map, auto-arranged, no diagramming by hand.",
  },
  {
    number: 2,
    title: "Trace the disruption",
    body: "Say what's failing right now. SPIDR traces every service it takes down, hop by hop, and ranks the likely root cause with its evidence.",
  },
  {
    number: 3,
    title: "Act on it",
    body: "Get the teams to notify, the fix checklist, and a report you can paste straight into an incident ticket.",
  },
];

// A real excerpt of what IncidentPrintView/reportExport.ts actually produce,
// shown here as formatted content (headings, bold, real checkboxes) instead
// of a raw markdown dump -- a visitor shouldn't have to mentally render
// markdown to see what SPIDR gives them (second-pass request #5).
const REPORT_EXCERPT = {
  rootCause: { name: "PaymentsDB", confidence: "HIGH", evidence: "Explains 4/4 observed failures within 2 hops; 0 unexplained." },
  teams: [
    { domain: "Payments", lead: "Priya Nair" },
    { domain: "Checkout", lead: "Sam Okafor" },
  ],
  checklist: [
    { label: "Immediate", text: "Fail over PaymentsDB to its standby replica." },
    { label: "Permanent", text: "Add a circuit breaker between Checkout and PaymentsDB." },
    { label: "Verify", text: "Confirm Checkout and Orders recover once PaymentsDB is healthy." },
  ],
};

function pickMostDependedOn(graph: WorkspaceGraphResponse | null): number | undefined {
  if (!graph || graph.nodes.length === 0) return undefined;
  const inDegree = new Map<number, number>();
  for (const edge of graph.edges) inDegree.set(edge.targetId, (inDegree.get(edge.targetId) ?? 0) + 1);
  let best = graph.nodes[0]!;
  let bestDegree = inDegree.get(best.id) ?? 0;
  for (const node of graph.nodes) {
    const degree = inDegree.get(node.id) ?? 0;
    if (degree > bestDegree) {
      best = node;
      bestDegree = degree;
    }
  }
  return best.id;
}

export function LandingPage() {
  const navigate = useNavigate();
  const [isStartingDemo, setIsStartingDemo] = useState(false);
  const [demoError, setDemoError] = useState<string | null>(null);
  const authenticated = isAuthenticated();

  async function handleTryDemo() {
    setDemoError(null);
    setIsStartingDemo(true);
    try {
      const result = await createDemoSession();
      setToken(result.token);
      // Lands directly in incident mode with a failure preselected, not the
      // plain map -- the brief's primary CTA is "run *this* incident," not
      // "go explore a workspace." The demo API has no "seed failure" field
      // (no backend change this milestone), so the most depended-upon
      // service in the seeded graph -- the one whose failure would take the
      // most else down with it -- is picked client-side as a reasonable
      // stand-in "this is the interesting one to fail" choice.
      const graph = await getWorkspaceGraph(result.workspaceId).catch(() => null);
      const failId = pickMostDependedOn(graph);
      navigate(
        failId
          ? `/workspaces/${result.workspaceId}/incident?fail=${failId}`
          : `/workspaces/${result.workspaceId}/incident`,
      );
    } catch (err) {
      setDemoError(getApiErrorMessage(err, "Could not start a demo session"));
      setIsStartingDemo(false);
    }
  }

  return (
    <main className="min-h-screen bg-paper">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <Logo />
        <nav className="flex items-center gap-3">
          {authenticated ? (
            <Link to="/dashboard" className="text-sm font-medium text-ink underline-offset-4 hover:underline">
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="text-sm font-medium text-ink underline-offset-4 hover:underline">
                Log in
              </Link>
              <Link to="/register">
                <Button variant="secondary">Register</Button>
              </Link>
            </>
          )}
          <ThemeToggle />
        </nav>
      </header>

      <motion.section {...fadeInUp} className="mx-auto grid max-w-5xl gap-8 px-6 pb-10 pt-6 lg:grid-cols-2 lg:items-center">
        <div className="max-w-[60ch]">
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">PaymentsDB just failed.</h1>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">What else is down?</h1>
          <p className="mt-5 text-lg text-slate">
            SPIDR maps how your services depend on each other and traces a failure to everything it takes down —
            with the likely root cause and what to do next.
          </p>
          <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <Button variant="primary" onClick={handleTryDemo} isLoading={isStartingDemo} className="px-6 py-2.5 text-base">
              Run the demo incident
            </Button>
            <Link to="/register">
              <Button variant="secondary" className="px-6 py-2.5 text-base">
                Import docker-compose
              </Button>
            </Link>
          </div>
          <p className="mt-3 text-xs text-slate">No account needed — a disposable sandbox workspace, ready in seconds.</p>
          {demoError && (
            <p role="alert" className="mt-3 text-sm text-alert">
              {demoError}
            </p>
          )}
        </div>

        <LandingHeroMap />
      </motion.section>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-xl font-extrabold tracking-tight text-ink">How an incident goes in SPIDR</h2>
        <div className="mt-6 grid gap-6 sm:grid-cols-3">
          {STEPS.map((step) => (
            <motion.div key={step.number} {...hoverLift} className="rounded-panel border border-rule bg-surface p-5">
              <span className="flex h-8 w-8 items-center justify-center rounded-pill bg-accent text-sm font-semibold text-white">
                {step.number}
              </span>
              <h3 className="mt-3 text-sm font-semibold text-ink">{step.title}</h3>
              <p className="mt-1.5 text-sm text-slate">{step.body}</p>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-xl font-extrabold tracking-tight text-ink">What you get</h2>
        <p className="mt-2 max-w-[60ch] text-sm text-slate">
          Likely root cause, impact by hop, teams to notify, and a fix checklist you can paste into a ticket — a real
          report SPIDR generates, not a mockup.
        </p>
        <div className="mt-6 rounded-panel border border-rule bg-surface p-5 text-sm text-ink">
          <h3 className="text-base font-semibold">Incident Report</h3>

          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Summary</h4>
          <p className="mt-1">1 service reported failing: PaymentsDB. 4 additional services are affected.</p>

          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Likely Root Cause</h4>
          <p className="mt-1">
            <strong>{REPORT_EXCERPT.rootCause.name}</strong> — confidence: {REPORT_EXCERPT.rootCause.confidence}
          </p>
          <p>{REPORT_EXCERPT.rootCause.evidence}</p>

          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Teams / On-Call to Notify</h4>
          <ul className="mt-1 list-disc pl-5">
            {REPORT_EXCERPT.teams.map((team) => (
              <li key={team.domain}>
                {team.domain} (lead: {team.lead})
              </li>
            ))}
          </ul>

          <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate">Remediation Checklist</h4>
          <ul className="mt-1 space-y-1.5">
            {REPORT_EXCERPT.checklist.map((item) => (
              <li key={item.label} className="flex items-start gap-2">
                <input type="checkbox" disabled aria-hidden="true" className="mt-1" />
                <span>
                  ({item.label}) {item.text}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-14">
        <h2 className="text-xl font-extrabold tracking-tight text-ink">How it's built</h2>
        <p className="mt-2 max-w-[60ch] text-sm text-slate">
          TypeScript throughout — Express and Prisma/MySQL on the backend, React and React Flow on the frontend —
          with unit, integration and end-to-end tests in CI.
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          <a href="https://github.com/udayramageri09/spidr" className="font-medium text-ink underline-offset-4 hover:underline">
            View it on GitHub
          </a>
          <Link to="/register" className="font-medium text-ink underline-offset-4 hover:underline">
            Create an account
          </Link>
        </div>
      </section>
    </main>
  );
}
