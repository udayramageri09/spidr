import { createContext, useCallback, useContext, useEffect, useId, useMemo, useState, type ReactNode } from "react";

export interface Command {
  id: string;
  label: string;
  group: string;
  run: () => void;
  keywords?: string;
}

interface RegistryContextValue {
  register: (ownerId: string, commands: Command[]) => void;
  unregister: (ownerId: string) => void;
  commands: Command[];
}

const RegistryContext = createContext<RegistryContextValue | null>(null);

// A tiny pub/sub so whichever workspace view is currently mounted (Map,
// Incident, Health) can contribute its own commands ("Fail <service>", "Open
// health report") to the command palette without the palette needing to
// know about any specific page -- it only ever reads the current union.
export function CommandRegistryProvider({ children }: { children: ReactNode }) {
  const [byOwner, setByOwner] = useState<Map<string, Command[]>>(new Map());

  // Stable for the provider's whole lifetime (empty deps -- they only close
  // over setByOwner, which React itself guarantees is stable). This matters:
  // useRegisterCommands's effect below depends on these two functions, not
  // on the registry's `commands` snapshot, specifically so that *one* page
  // registering its commands doesn't re-fire *every* mounted page's
  // register effect. If register/unregister were recreated whenever
  // `byOwner` changed (as they would be if written inline inside the
  // `value` useMemo below), every registration would change their identity,
  // re-triggering every consumer's effect, which would register again,
  // changing identity again -- an infinite render loop, caught empirically
  // via Playwright (team-lifecycle.spec.ts/incident-flow.spec.ts both hit
  // "Maximum update depth exceeded" the moment a second component mounted
  // alongside one already registering commands; Vitest's component tests
  // never caught it because they render pages outside a real
  // CommandRegistryProvider, so context is null and the effect no-ops).
  const register = useCallback((ownerId: string, commands: Command[]) => {
    setByOwner((prev) => {
      const next = new Map(prev);
      next.set(ownerId, commands);
      return next;
    });
  }, []);

  const unregister = useCallback((ownerId: string) => {
    setByOwner((prev) => {
      if (!prev.has(ownerId)) return prev;
      const next = new Map(prev);
      next.delete(ownerId);
      return next;
    });
  }, []);

  const value = useMemo<RegistryContextValue>(
    () => ({ register, unregister, commands: [...byOwner.values()].flat() }),
    [register, unregister, byOwner],
  );

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

// Call from a page/component to contribute commands while it's mounted --
// they're withdrawn automatically on unmount, and re-published whenever the
// `commands` array identity changes (so pass a memoized array).
export function useRegisterCommands(commands: Command[]) {
  const context = useContext(RegistryContext);
  const ownerId = useId();
  const register = context?.register;
  const unregister = context?.unregister;
  useEffect(() => {
    if (!register || !unregister) return undefined;
    register(ownerId, commands);
    return () => unregister(ownerId);
  }, [register, unregister, ownerId, commands]);
}

export function useRegisteredCommands(): Command[] {
  const context = useContext(RegistryContext);
  return context?.commands ?? [];
}
