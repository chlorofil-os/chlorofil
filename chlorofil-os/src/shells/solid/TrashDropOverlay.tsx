/**
 * The trash's drop highlight (DS §3.11), as the React shell's `TrashDropOverlay`: a `danger`
 * @10% tint over the tile or body, and `label` ("Drop to move to the trash") for assistive tech
 * while it shows. The parent is `relative` and carries the ring.
 *
 * @jsxImportSource solid-js
 */
import type { JSX } from "solid-js";
import { trashTint } from "@/shell-common/classes";

export function TrashDropOverlay(props: { label: string }): JSX.Element {
  return (
    <span role="status" class={trashTint}>
      <span class="sr-only">{props.label}</span>
    </span>
  );
}
