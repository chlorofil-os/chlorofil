/**
 * A reference token's inline tile (spec 03-views §1.6, decision 168), what `ctx.renderTile`
 * renders in the Solid shell, as the React shell's `InlineTile`: the target's type icon and live
 * title in a shell frame (`data-chlorofil-card`), a button that focuses it; a target in a bin,
 * gone or without a grant shows that state instead, not a button (inlineTile.ts).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { inlineTile, inlineTileState } from "@/shell-common/classes";
import { useInlineTile } from "./inlineTile";
import type { SolidShell } from "./shell";
import { Icon } from "./Icon";

export function InlineTile(props: { shell: SolidShell; id: string }): JSX.Element {
  const tile = useInlineTile(props.shell, () => props.id);
  return (
    <Show
      when={tile.icon}
      fallback={
        <span data-inline-tile={props.id} data-ref-state={tile.state} class={inlineTileState}>
          {tile.text}
        </span>
      }
    >
      {(icon) => (
        <button
          type="button"
          data-chlorofil-card={props.id}
          data-inline-tile={props.id}
          data-ref-state="ok"
          class={inlineTile}
          on:click={tile.open}
        >
          <Icon
            icon={icon()}
            px={12}
            iconClass="shrink-0 text-muted-foreground"
            resolver={props.shell.iconResolver}
          />
          <span class="min-w-0 truncate">{tile.text}</span>
        </button>
      )}
    </Show>
  );
}
