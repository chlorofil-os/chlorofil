import { useEffect, useRef } from "react";
import { useControllerWatch } from "@/bindings/react";
import type { DragController } from "@/shell-common/dragController";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";

/** `popover="manual"` and the overlay's marker, attributes React's types do not list. */
const LINE_ATTRS: Readonly<Record<string, string>> = {
  popover: "manual",
  [REORDER_LINE_ATTR]: "",
};

/**
 * The reorder line of a card drag (spec 03-views §4, decision 210): the one overlay that shows
 * where a drop beside a tile lands, painted from the drag controller's `line` (shell-common
 * `paintLine`) whenever it changes, without re-rendering.
 */
export function ReorderLine({ drag }: { drag: DragController }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    paintLine(el, drag.snapshot().line);
    return () => paintLine(el, null);
  }, [drag]);
  useControllerWatch(
    drag,
    (now) => now.line,
    (line) => {
      if (ref.current) paintLine(ref.current, line);
    },
  );
  return <div ref={ref} aria-hidden="true" className={reorderLineClass} {...LINE_ATTRS} />;
}
