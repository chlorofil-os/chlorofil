/**
 * An icon (DS §3.8) the Solid shell draws: `{ svg }` sanitised inline, a name from the mount's
 * `iconResolver`, else the name's glyph (shell-common/dom.ts `iconElement`), decorative. The SVG is
 * rebuilt only when the glyph, size, class or resolver changes, not when an owner re-reads equal
 * props: a node swapped between pointerdown and pointerup loses the click.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createRenderEffect, type JSX, untrack } from "solid-js";
import type { IconRef } from "@/core";
import { iconElement, type IconResolver } from "@/shell-common/dom";

export function Icon(props: {
  icon: IconRef;
  px?: number | undefined;
  iconClass?: string | undefined;
  resolver?: IconResolver | undefined;
}): JSX.Element {
  const box = (<span aria-hidden="true" class="contents" />) as HTMLSpanElement;
  const glyph = createMemo(() => ("svg" in props.icon ? `svg:${props.icon.svg}` : props.icon.name));
  const px = createMemo(() => props.px ?? 16);
  const iconClass = createMemo(() => props.iconClass ?? "");
  const resolver = createMemo(() => props.resolver);
  createRenderEffect(() => {
    glyph();
    const icon = untrack(() => props.icon);
    box.replaceChildren(iconElement(icon, resolver(), px(), iconClass()));
  });
  return box;
}
