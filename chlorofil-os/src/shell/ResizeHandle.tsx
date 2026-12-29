import { useEffect, useRef } from "react";
import { attachResizeHandle, type ResizeEdge, type WidthRange } from "@/shell-common/resizeHandle";

/**
 * A frame's resize handle: a `separator` whose value is the frame's width, or on the `top` edge
 * (the bottom dock) its height, `width` then being that height. `onDraft` previews a drag,
 * `onCommit` runs once on release. `dataAttr` marks it for tests and styling hooks.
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
