import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "motion/react";
import { GitBranch, Radar, ShieldAlert } from "lucide-react";
import { createDemoSession } from "../api/demo";
import { setToken } from "../lib/session";
import { isAuthenticated } from "../lib/session";
import { getApiErrorMessage } from "../lib/apiError";
import { Button } from "../components/common/Button";
import { fadeInUp } from "../lib/motionConfig";

const HIGHLIGHTS = [
  {
    icon: GitBranch,
    title: "Map your dependencies",
    body: "Model services, domains and ownership, then visualize the whole topology as an interactive, auto-laid-out graph.",
  },
  {
    icon: ShieldAlert,
    title: "Know the blast radius",
    body: "Pick a service and see exactly what breaks if it fails -- transitive impact, hop depth, and the paths that explain why.",
  },
  {
    icon: Radar,
    title: "Investigate incidents",
    body: "Feed in what's failing right now and get a ranked, evidence-backed likely root cause -- not a guess.",
  },
];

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
      navigate(`/workspaces/${result.workspaceId}`);
    } catch (err) {
      setDemoError(getApiErrorMessage(err, "Could not start a demo session"));
      setIsStartingDemo(false);
    }
  }

  return (
    <main className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <span className="text-lg font-semibold tracking-tight text-slate-900">SPIDR</span>
        <nav className="flex items-center gap-3">
          {authenticated ? (
            <Link to="/dashboard" className="text-sm font-medium text-slate-700 underline-offset-4 hover:underline">
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link to="/login" className="text-sm font-medium text-slate-700 underline-offset-4 hover:underline">
                Log in
              </Link>
              <Link to="/register">
                <Button variant="secondary">Register</Button>
              </Link>
            </>
          )}
        </nav>
      </header>

      <motion.section {...fadeInUp} className="mx-auto max-w-3xl px-6 pb-10 pt-16 text-center">
        <h1 className="text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          If this service goes down, what else breaks?
        </h1>
        <p className="mt-5 text-lg text-slate-600">
          SPIDR maps your infrastructure dependencies, visualizes the topology, and tells you the blast radius of a
          failure before it happens -- plus incident investigation, health scoring, and what-if simulation on top.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button variant="primary" onClick={handleTryDemo} isLoading={isStartingDemo} className="px-6 py-2.5 text-base">
            Try the demo
          </Button>
          <Link to="/register">
            <Button variant="secondary" className="px-6 py-2.5 text-base">
              Create an account
            </Button>
          </Link>
        </div>
        <p className="mt-3 text-xs text-slate-400">No account needed -- a disposable sandbox workspace, ready in seconds.</p>
        {demoError && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {demoError}
          </p>
        )}
      </motion.section>

      <section className="mx-auto max-w-5xl px-6 pb-20">
        <div className="grid gap-6 sm:grid-cols-3">
          {HIGHLIGHTS.map((highlight, index) => (
            <motion.div
              key={highlight.title}
              {...fadeInUp}
              transition={{ ...fadeInUp.transition, delay: index * 0.08 }}
              className="rounded-lg border border-slate-200 p-5"
            >
              <highlight.icon className="h-5 w-5 text-slate-700" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900">{highlight.title}</h2>
              <p className="mt-1.5 text-sm text-slate-600">{highlight.body}</p>
            </motion.div>
          ))}
        </div>
      </section>
    </main>
  );
}
