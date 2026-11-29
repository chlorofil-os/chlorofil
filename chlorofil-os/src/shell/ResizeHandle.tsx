import { useEffect, useRef } from "react";
import { attachResizeHandle, type ResizeEdge, type WidthRange } from "@/shell-common/resizeHandle";

/**
 * A frame's resize handle (spec 05-shell §1.4 the dock, §2.3 the navigation panel; DS §2.3): a
 * `separator` whose value is the frame's width, or on the `top` edge (the bottom dock, decision
 * 239) its height, `width` then being that height; vertical on a side edge, horizontal on the top
 * one, with shell-common's behaviour
 * (`attachResizeHandle`: drag preview through `onDraft`, one save on release, arrows, Home / End,
 * double click resets). `dataAttr` marks it for tests and styling hooks.
 */
export function ResizeHandle({
  width,
  range,
  edge,
  label,
  className,
  dataAttr,
  onDraft,
  onCommit,
}: {
  width: number;
  range: WidthRange;
  edge: ResizeEdge;
  label: string;
  className: string;
  dataAttr: string;
  onDraft: (width: number | null) => void;
  onCommit: (width: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef({ width, onDraft, onCommit });
  latest.current = { width, onDraft, onCommit };
  useEffect(() => {
    const handle = ref.current;
    if (!handle) return;
    return attachResizeHandle(handle, {
      range,
      edge,
      width: () => latest.current.width,
      draft: (to) => latest.current.onDraft(to),
      commit: (to) => latest.current.onCommit(to),
    });
  }, [range, edge]);
  return (
    <div
      ref={ref}
      role="separator"
      aria-orientation={edge === "top" ? "horizontal" : "vertical"}
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      {...{ [dataAttr]: "" }}
      className={className}
    />
  );
}
