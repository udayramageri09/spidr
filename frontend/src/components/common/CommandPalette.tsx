import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useRegisteredCommands, type Command } from "../../lib/commandRegistry";
import { listMyWorkspaces } from "../../api/workspaces";
import { setThemePreference, useTheme } from "../../lib/theme";
import { isAuthenticated } from "../../lib/session";

// App-wide (brief §5.1's "Command palette" row): jump to a service,
// workspace or view, or run an action. Static/global entries live here;
// per-workspace entries (the services currently on screen) are contributed
// by whichever page is mounted, via useRegisterCommands -- the palette
// itself never fetches a workspace's services directly.
export function CommandPalette() {
  const navigate = useNavigate();
  const { isDark } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [workspaceCommands, setWorkspaceCommands] = useState<Command[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const contributed = useRegisteredCommands();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setIsOpen(false);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      return;
    }
    inputRef.current?.focus();
    if (!isAuthenticated()) return;
    listMyWorkspaces()
      .then((result) => {
        const all = [...result.personal, ...result.team];
        setWorkspaceCommands(
          all.map((workspace) => ({
            id: `workspace-${workspace.id}`,
            label: `Open ${workspace.name}`,
            group: "Workspaces",
            run: () => navigate(`/workspaces/${workspace.id}`),
          })),
        );
      })
      .catch(() => setWorkspaceCommands([]));
  }, [isOpen, navigate]);

  // Not memoized: isAuthenticated() reads a token that can change between
  // renders without any prop/state of this component changing, so a
  // dependency array could never track it correctly -- and a 1-2 item array
  // is too cheap to be worth memoizing anyway.
  const globalCommands: Command[] = [
    {
      id: "theme-toggle",
      label: isDark ? "Switch to light mode" : "Switch to dark mode",
      group: "View",
      run: () => setThemePreference(isDark ? "light" : "dark"),
      keywords: "theme dark light appearance",
    },
    ...(isAuthenticated()
      ? [{ id: "go-dashboard", label: "Go to dashboard", group: "Navigate", run: () => navigate("/dashboard") }]
      : []),
  ];

  const allCommands = [...contributed, ...workspaceCommands, ...globalCommands];
  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? allCommands.filter((c) => `${c.label} ${c.keywords ?? ""}`.toLowerCase().includes(normalized))
    : allCommands;

  function run(command: Command) {
    setIsOpen(false);
    command.run();
  }

  if (!isOpen) return null;

  let lastGroup = "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[15vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setIsOpen(false);
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="w-full max-w-lg rounded-panel bg-surface shadow-xl">
        <div className="flex items-center gap-2 border-b border-rule px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a service, workspace or view..."
            aria-label="Command palette search"
            className="w-full bg-transparent text-sm text-ink placeholder:text-slate focus:outline-none"
            onKeyDown={(event) => {
              if (event.key === "Enter" && filtered[0]) run(filtered[0]);
            }}
          />
        </div>
        <ul className="max-h-80 overflow-y-auto py-2">
          {filtered.length === 0 && <li className="px-4 py-3 text-sm text-slate">No matches.</li>}
          {filtered.map((command) => {
            const showGroup = command.group !== lastGroup;
            lastGroup = command.group;
            return (
              <li key={command.id}>
                {/* Group labels ("Workspaces", "Navigate", ...) are already
                    sentence case at the source -- rendering them in sentence
                    case here too (second-pass follow-up #3), not forced
                    uppercase. */}
                {showGroup && <p className="px-4 pt-2 pb-1 text-xs font-semibold tracking-wide text-slate">{command.group}</p>}
                <button
                  type="button"
                  onClick={() => run(command)}
                  className="flex min-h-11 w-full items-center px-4 text-left text-sm text-ink transition-colors duration-150 hover:bg-paper focus-visible:bg-paper focus-visible:outline-none"
                >
                  {command.label}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
