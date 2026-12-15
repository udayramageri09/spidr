import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Not using Vitest's `globals` option (explicit imports everywhere, matching
// the backend's convention) -- so React Testing Library's auto-cleanup,
// which detects a global `afterEach`, never fires on its own. Without this,
// a second test's render stacks on top of the first's leftover DOM.
afterEach(cleanup);

// jsdom has no ResizeObserver implementation; React Flow uses it internally
// to measure node dimensions and keeps nodes at `visibility: hidden` -- and
// never renders edges, which depend on measured node positions -- until that
// measurement resolves. A no-op mock never resolves it. Firing the callback
// immediately with a plausible size (matching utils/graphLayout.ts's
// NODE_WIDTH/NODE_HEIGHT) lets that measurement complete synchronously.
class ResizeObserverMock {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(target: Element): void {
    const entry = {
      target,
      contentRect: { width: 172, height: 48, top: 0, left: 0, right: 172, bottom: 48, x: 0, y: 0 },
    } as ResizeObserverEntry;
    this.callback([entry], this as unknown as ResizeObserver);
  }

  unobserve(): void {}
  disconnect(): void {}
}

Object.defineProperty(globalThis, "ResizeObserver", {
  writable: true,
  configurable: true,
  value: ResizeObserverMock,
});

// React Flow's node-measurement path also reads the current zoom scale via
// `DOMMatrixReadOnly`, which jsdom doesn't implement either. This minimal
// stub only needs to expose `m22` (the scale component), parsed from a CSS
// transform string -- the one property React Flow actually reads here.
class DOMMatrixReadOnlyMock {
  m22 = 1;

  constructor(transform?: string) {
    const match = /scale\(([0-9.]+)\)/.exec(transform ?? "");
    if (match?.[1]) {
      this.m22 = Number(match[1]);
    }
  }
}

Object.defineProperty(globalThis, "DOMMatrixReadOnly", {
  writable: true,
  configurable: true,
  value: DOMMatrixReadOnlyMock,
});

// jsdom has no matchMedia implementation. lib/motionConfig.ts's
// usePrefersReducedMotion() calls it on every mount (incident mode, the
// landing page, ...) -- a minimal stub that always reports "not reduced"
// and a no-op listener API is enough for every test that doesn't explicitly
// care about the reduced-motion branch.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});
