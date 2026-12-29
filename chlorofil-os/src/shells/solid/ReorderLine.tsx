/**
 * The overlay that shows where a drop beside a tile lands (reorderLine.ts), painted from the drag
 * controller's `line` whenever it changes, without re-rendering.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { useControllerWatch } from "@/bindings/solid";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
import type { SolidShell } from "./shell";

const ATTRS = { popover: "manual" as const, [REORDER_LINE_ATTR]: "" };

export function ReorderLine(props: { shell: SolidShell }): JSX.Element {
  const [el, setEl] = createSignal<HTMLElement>();
  onMount(() => {
    const node = el();
    if (node) paintLine(node, props.shell.drag.snapshot().line);
  });
  onCleanup(() => {
    const node = el();
    if (node) paintLine(node, null);
  });
  useControllerWatch(
    props.shell.drag,
    (now) => now.line,
    (line) => {
      const node = el();
      if (node) paintLine(node, line);
    },
  );
  return <div ref={setEl} aria-hidden="true" {...ATTRS} class={reorderLineClass} />;
}
