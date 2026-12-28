/** A menu button's state (WAI-ARIA APG menu button, spec 05-shell §4.2) in every shell. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMenuButton } from "@/shell-common/menuSession";

const eventOn = (currentTarget: unknown, key = "") => ({
  currentTarget,
  key,
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
});

beforeEach(() => {
  vi.stubGlobal("HTMLElement", EventTarget);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a menu button", () => {
  it("toggles on a click and names its open menu", () => {
    const button = createMenuButton();
    const opener = new EventTarget();
    const click = () => button.click(eventOn(opener) as unknown as MouseEvent);
    click();
    expect(button.snapshot()).toMatchObject({ open: "first", opener, session: 1 });
    expect(button.snapshot().aria).toMatchObject({
      "aria-expanded": "true",
      "aria-controls": button.id,
    });
    click();
    expect(button.snapshot().open).toBeNull();
    expect(button.snapshot().aria["aria-controls"]).toBeUndefined();
  });

  it("opens on the last item with Up and leaves other keys alone", () => {
    const button = createMenuButton();
    const other = eventOn(new EventTarget(), "a");
    button.keydown(other as unknown as KeyboardEvent);
    expect(other.preventDefault).not.toHaveBeenCalled();
    button.keydown(eventOn(new EventTarget(), "ArrowUp") as unknown as KeyboardEvent);
    expect(button.snapshot().open).toBe("last");
  });

  it("stays closed while `activate` acts instead", () => {
    const button = createMenuButton(() => true);
    button.click(eventOn(new EventTarget()) as unknown as MouseEvent);
    expect(button.snapshot()).toMatchObject({ open: null, session: 0 });
  });
});
