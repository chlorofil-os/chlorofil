/**
 * The drag controller (spec 03-views §4, plan decisions 222, 229): the snapshot a shell
 * highlights (the dragged card, the nest target, the reorder line), the drop as one `ui` call,
 * drags from elsewhere refused, and the stop ending a drag under way. Each test stubs the globals a
 * drag touches, without a DOM: frames run at once, no element is an element.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ROOT_ID } from "@/core/model";
import { CARD_MIME, type DragLike } from "@/shell-common/cardDrag";
import { createDragController, type DragSnapshot, dropMark } from "@/shell-common/dragController";
import { build, childIds, harness, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

beforeEach(() => {
  vi.stubGlobal(
    "Element",
    class {
      readonly stub = true;
    },
  );
  vi.stubGlobal(
    "HTMLElement",
    class {
      readonly stub = true;
    },
  );
  vi.stubGlobal(
    "Node",
    class {
      readonly stub = true;
    },
  );
  vi.stubGlobal("window", {});
  vi.stubGlobal("location", { hash: "" });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
    run();
    return 0;
  });
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A drag event carrying a card (`card`: false = another kind of drag), with what it was told. */
function dragEvent(card = true) {
  const types: string[] = card ? [CARD_MIME] : [];
  const transfer = {
    types,
    dropEffect: "none",
    effectAllowed: "all",
    setData: (type: string) => void types.push(type),
  };
  const event = {
    currentTarget: null,
    relatedTarget: null,
    dataTransfer: transfer as unknown as DataTransfer,
    altKey: false,
    clientX: 0,
    clientY: 0,
    prevented: false,
    preventDefault: () => {
      event.prevented = true;
    },
    stopPropagation: () => undefined,
  };
  return event satisfies DragLike;
}

/** A drag controller over root > (a, b). */
function dragOf() {
  const { store, registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  return { store, registry, drag: createDragController({ store, registry }) };
}

describe("dropMark", () => {
  const snapshot = (nest: DragSnapshot["nest"]): DragSnapshot => ({
    source: "a",
    nest,
    line: null,
  });

  it("marks only the card a drop would land in", () => {
    expect(dropMark(snapshot(null), "b")).toBeNull();
    expect(dropMark(snapshot({ id: "b" }), "b")).toBe("nest");
    expect(dropMark(snapshot({ id: "b" }), "c")).toBeNull();
    expect(dropMark(snapshot({ id: "t", trash: true }), "t")).toBe("trash");
  });
});

describe("drag controller", () => {
  it("starts idle", () => {
    const { drag } = dragOf();
    expect(drag.snapshot()).toEqual({ source: null, nest: null, line: null });
    expect(drag.canDrag("a")).toBe(true);
  });

  it("drags a card into a crumb with one ui call and ends idle", async () => {
    const { drag, store, registry } = dragOf();
    const calls: string[] = [];
    registry.onToolCalled(({ detail }) => calls.push(`${detail.caller} ${detail.tool}`));
    const stop = drag.start();
    const seen: DragSnapshot[] = [];
    drag.subscribe(() => seen.push(drag.snapshot()));
    drag.sourceProps("a").onDragStart(dragEvent());
    expect(drag.snapshot().source).toBe("a");
    const into = drag.intoProps("b", "crumb");
    const over = dragEvent();
    into.onDragOver(over);
    expect(over.prevented).toBe(true);
    expect(over.dataTransfer.dropEffect).toBe("move");
    expect(dropMark(drag.snapshot(), "b")).toBe("nest");
    const before = drag.snapshot();
    into.onDragOver(dragEvent());
    expect(drag.snapshot()).toBe(before);
    into.onDrop(dragEvent());
    expect(drag.snapshot()).toEqual({ source: null, nest: null, line: null });
    await flush();
    expect(childIds(store.getState(), "b")).toEqual(["a"]);
    expect(calls).toEqual(["ui workspace.card.move"]);
    expect(seen).toEqual([
      { source: "a", nest: null, line: null },
      { source: "a", nest: { id: "b" }, line: null },
      { source: "a", nest: null, line: null },
      { source: null, nest: null, line: null },
    ]);
    stop();
  });

  it("refuses a drag that did not start in this window", () => {
    const { drag } = dragOf();
    const over = dragEvent();
    drag.intoProps("b", "crumb").onDragOver(over);
    expect(over.prevented).toBe(false);
    expect(over.dataTransfer.dropEffect).toBe("none");
    expect(drag.snapshot().nest).toBeNull();
  });

  it("ends a drag under way when stopped", async () => {
    const { drag, store } = dragOf();
    const stop = drag.start();
    drag.sourceProps("a").onDragStart(dragEvent());
    const into = drag.intoProps("b", "crumb");
    into.onDragOver(dragEvent());
    expect(drag.snapshot().nest).toEqual({ id: "b" });
    stop();
    expect(drag.snapshot()).toEqual({ source: null, nest: null, line: null });
    into.onDrop(dragEvent());
    await flush();
    expect(childIds(store.getState(), "b")).toEqual([]);
    const again = drag.start();
    drag.sourceProps("a").onDragStart(dragEvent());
    expect(drag.snapshot().source).toBe("a");
    again();
  });
});
