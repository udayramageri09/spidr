import { useEffect, useSyncExternalStore } from "react";

// "Follow the system appearance by default; add a header toggle and persist
// the choice" -- three states are stored (not just light/dark) so a user who
// never touches the toggle keeps tracking OS changes forever, and a user who
// does touch it gets a fixed choice that survives an OS theme change.
export type ThemePreference = "light" | "dark" | "system";

const STORAGE_KEY = "spidr-theme";
const listeners = new Set<() => void>();
let preference: ThemePreference = readStoredPreference();

function readStoredPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // localStorage unavailable (private browsing, disabled storage) --
    // fall through to "system," which needs no persistence at all.
  }
  return "system";
}

function prefersDarkSystem(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveIsDark(pref: ThemePreference): boolean {
  return pref === "system" ? prefersDarkSystem() : pref === "dark";
}

function applyClass(isDark: boolean) {
  document.documentElement.classList.toggle("dark", isDark);
}

function notify() {
  listeners.forEach((listener) => listener());
}

// Called once, before the app renders, so the very first paint already has
// the right class -- avoiding a light-mode flash for a dark-system user.
export function initTheme() {
  applyClass(resolveIsDark(preference));
  if (typeof window !== "undefined") {
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (preference === "system") {
        applyClass(resolveIsDark(preference));
        notify();
      }
    });
  }
}

export function setThemePreference(next: ThemePreference) {
  preference = next;
  try {
    if (next === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, next);
    }
  } catch {
    // Non-fatal -- the choice still applies for this page life, it just
    // won't survive a reload.
  }
  applyClass(resolveIsDark(preference));
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ThemePreference {
  return preference;
}

// A two-state header toggle (brief §5.1): flips between light and dark,
// always setting an explicit preference (never re-enters "system" from the
// toggle itself -- there's no third click target for it in this layout).
export function useTheme(): { isDark: boolean; preference: ThemePreference; toggle: () => void } {
  const currentPreference = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const isDark = resolveIsDark(currentPreference);

  // Re-applies the class if something external changed the DOM between
  // renders (defensive; initTheme already does this on load and on system
  // changes) -- cheap, and keeps this hook the single source of truth.
  useEffect(() => {
    applyClass(isDark);
  }, [isDark]);

  return {
    isDark,
    preference: currentPreference,
    toggle: () => setThemePreference(isDark ? "light" : "dark"),
  };
}
