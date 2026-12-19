import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../lib/theme";
import { Button } from "./Button";

// Header toggle (brief §5.1's "Theme toggle" row). A plain icon button, not
// a three-way menu -- the one state a person actually wants to flip by hand
// is "the opposite of whatever it's showing now"; system-following is the
// default they fall into by never touching this at all.
//
// Built on the shared Button (ghost variant), the same component every other
// icon-only control in the app uses (DomainsPanel's rename/delete icons,
// DependenciesPanel's delete icon, WorkspaceActionBar's trigger). This used
// to be a hand-rolled `h-11 w-11 rounded-control` box -- a literal rounded
// square, the one icon button in the header not sharing the app's pill shape
// and hover/focus/press treatment (second-pass follow-up #4).
export function ThemeToggle() {
  const { isDark, toggle } = useTheme();
  return (
    <Button
      variant="ghost"
      onClick={toggle}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
    </Button>
  );
}
