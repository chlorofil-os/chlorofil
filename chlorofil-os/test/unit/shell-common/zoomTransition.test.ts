/**
 * A scoped zoom waiting for its capture (shell-common/zoomTransition.ts `landZooms`, spec
 * 05-shell §2.7), on a stand-in for the element and its scoped view transition.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { landZooms, zoomTransition } from "@/shell-common/zoomTransition";

const never = new Promise<void>(() => undefined);

/** The scope: `skipTransition` runs the update, as the browser does for one not captured yet. */
class ScopeElement {
  readonly isConnected = true;
  readonly parentElement = null;
  readonly shadowRoot = null;
  readonly children = [];
  skipped = 0;
  capture: () => void = () => undefined;

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  }
  querySelectorAll() {
    return [];
  }
  startViewTransition(update: () => Promise<void>) {
    this.capture = () => void update();
    const skipTransition = () => {
      this.skipped += 1;
      this.capture();
    };
    return { ready: never, finished: never, skipTransition };
  }
}

beforeEach(() => {
  vi.stubGlobal("Element", ScopeElement);
  vi.stubGlobal("HTMLElement", vi.fn());
  vi.stubGlobal("SVGElement", vi.fn());
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal("getComputedStyle", () => ({
    getPropertyValue: () => "",
    backgroundColor: "rgb(1, 2, 3)",
    borderTopWidth: "0px",
  }));
});

afterEach(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  vi.unstubAllGlobals();
});

function zoomIn(scope: ScopeElement, update: () => void): void {
  zoomTransition(update, {
    from: () => null,
    to: () => scope as unknown as Element,
    scope: () => scope as unknown as Element,
  });
}

describe("landZooms", () => {
  it("applies the focus change of a zoom that still waits for its capture", () => {
    const scope = new ScopeElement();
    const update = vi.fn();
    zoomIn(scope, update);
    expect(update).not.toHaveBeenCalled();
    landZooms();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("leaves a zoom whose change has applied to play on", () => {
    const scope = new ScopeElement();
    const update = vi.fn();
    zoomIn(scope, update);
    scope.capture();
    landZooms();
    expect(scope.skipped).toBe(0);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
