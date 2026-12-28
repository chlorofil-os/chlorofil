<script lang="ts">
  /**
   * The navigation panel (spec 05-shell §2.3): docked in the flow, or a non-modal overlay from the
   * left edge. Its frame stays while hidden as the toggles' `aria-controls` target; its contents are
   * mounted only while it shows.
   */
  import { PANEL_WIDTH } from "@/core";
  import { cn } from "@/lib/cn";
  import { navPanelFrame, PANEL_WIDTH_VAR, panelResizeHandle } from "@/shell-common/classes";
  import { panelFocusOut } from "@/shell-common/panelPage";
  import { NAV_PANEL_ID } from "@/shell-common/tree";
  import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
  import { styleText } from "@/shell-common/styleText";
  import { usePanelFrame, usePanelResize } from "./panel.svelte";
  import type { SvelteShell } from "./shell";
  import NavContent from "./NavContent.svelte";

  let {
    shell,
    belowTopBar = false,
    panelClass,
  }: { shell: SvelteShell; belowTopBar?: boolean; panelClass?: string | undefined } = $props();
  const { panel } = shell;
  const { strings } = shell.context.config;
  let container: HTMLElement | undefined = $state();
  let handle: HTMLElement | undefined = $state();
  const snapshot = usePanelFrame(shell, () => container);
  usePanelResize(shell, () => handle);
  const view = $derived(snapshot.current.view);
  const docked = $derived(view.mode === "docked" && view.open);
  const frameAttrs = $derived({
    [ZOOM_SWAP_ATTR]: "panel",
    "data-panel-mode": docked ? "docked" : "overlay",
    "data-peek": view.peek ? "" : undefined,
  });
  const frameStyle = $derived(
    styleText({ [PANEL_WIDTH_VAR]: `${String(snapshot.current.width)}px` }),
  );
  const onScrim = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    panel.toggle(false);
  };
</script>

{#if view.floating && !view.peek}
  <div
    aria-hidden="true"
    data-panel-scrim=""
    class="fixed inset-0 z-40 bg-black/50 sm:hidden"
    onclick={onScrim}
  ></div>
{/if}
<div
  id={NAV_PANEL_ID}
  bind:this={container}
  {...frameAttrs}
  hidden={!view.visible}
  class={cn(navPanelFrame(view.visible, docked, belowTopBar), panelClass)}
  style={frameStyle}
  onfocusin={() => panel.focusIn()}
  onfocusout={(event) => panelFocusOut(panel, event)}
>
  {#if view.visible}
    <NavContent {shell} {view} />
    <div
      bind:this={handle}
      role="separator"
      aria-orientation="vertical"
      aria-label={strings.resizePanel}
      aria-valuenow={snapshot.current.width}
      aria-valuemin={PANEL_WIDTH.min}
      aria-valuemax={PANEL_WIDTH.max}
      tabindex="0"
      data-panel-resize=""
      class={panelResizeHandle}
    ></div>
  {/if}
</div>
