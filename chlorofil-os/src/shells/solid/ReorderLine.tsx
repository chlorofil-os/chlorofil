/**
 * The reorder line of a card drag (spec 03-views §4, decision 210), as the React shell's
 * `ReorderLine`: the one overlay that shows where a drop beside a tile lands, a manual popover
 * painted from the drag controller's `line` (shell-common `paintLine`) whenever it changes,
 * without re-rendering.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, onCleanup, onMount, type JSX } from "solid-js";
import { useControllerWatch } from "@/bindings/solid";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
import type { SolidShell } from "./shell";

/** Attributes for the manual popover and its test marker. */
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
