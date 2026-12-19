import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { Map, Radar, HeartPulse, FileCog, ArrowLeft } from "lucide-react";
import { Logo } from "../common/Logo";
import { ThemeToggle } from "../common/ThemeToggle";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Map;
}

function navItems(workspaceId: number): NavItem[] {
  return [
    { to: `/workspaces/${workspaceId}`, label: "Map", icon: Map },
    { to: `/workspaces/${workspaceId}/incident`, label: "Incident", icon: Radar },
    { to: `/workspaces/${workspaceId}/health`, label: "Health", icon: HeartPulse },
    { to: `/workspaces/${workspaceId}/import`, label: "Import", icon: FileCog },
  ];
}

interface AppShellProps {
  workspaceId: number;
  notice?: ReactNode;
  headerActions?: ReactNode;
  children: ReactNode;
}

// The shared chrome for every workspace-scoped view (Map/Incident/Health/
// Import, design-brief.md §4's "App (workspace)" layout): a left rail that
// never changes between views, so switching views is a rail click, not a
// re-orientation. Each view keeps its own data fetching and route (decision
// log B29) -- only the chrome is shared. The workspace's name is deliberately
// not repeated in the rail: each view's own heading already shows it.
export function AppShell({ workspaceId, notice, headerActions, children }: AppShellProps) {
  const location = useLocation();
  const items = navItems(workspaceId);

  return (
    <div className="flex min-h-screen bg-paper">
      <nav
        aria-label="Workspace views"
        className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-rule bg-surface py-4 sm:w-56 sm:items-stretch sm:px-3"
      >
        <Link
          to="/dashboard"
          className="mb-4 flex min-h-11 items-center justify-center gap-2 rounded-control px-2 text-slate transition-colors duration-150 hover:bg-paper hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:justify-start"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="hidden text-sm font-medium sm:inline">Dashboard</span>
        </Link>
        {items.map((item) => {
          const isActive = location.pathname === item.to;
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isActive ? "page" : undefined}
              title={item.label}
              className={`flex min-h-11 items-center justify-center gap-2.5 rounded-control px-2 text-sm font-medium transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink sm:justify-start sm:px-3 ${
                isActive ? "bg-paper text-ink" : "text-slate hover:bg-paper hover:text-ink"
              }`}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-3 border-b border-rule bg-surface/80 px-4 backdrop-blur-sm sm:px-6">
          <Logo size={22} />
          <div className="flex items-center gap-2">
            {headerActions}
            <ThemeToggle />
          </div>
        </header>

        {notice}

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
