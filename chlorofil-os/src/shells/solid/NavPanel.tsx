/**
 * The navigation panel (spec 05-shell §2.3, 10-shell-conformance §3.4), as the React shell's
 * `NavPanel`, in both layouts: `#chlorofil-nav-panel`, kept while hidden as the toggles'
 * `aria-controls` target, docked (in the flow) at ≥ 1024px, a card left of the stage card in
 * `cards`, otherwise a non-modal overlay from the left edge (below 640px a sheet over a scrim
 * whose tap closes it and is swallowed). Its contents (`NavContent`) are mounted only while it
 * shows (open or peeking). It is as wide as the controller's width, resized by the `separator` on
 * its right edge (decision 206). The view, the width and the focus moves are the panel
 * controller's (panel.ts `usePanelFrame`).
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createSignal, type JSX, Show } from "solid-js";
import { PANEL_WIDTH } from "@/core";
import { cn } from "@/lib/cn";
import { navPanelFrame, PANEL_WIDTH_VAR, panelResizeHandle } from "@/shell-common/classes";
import { NAV_PANEL_ID } from "@/shell-common/tree";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { styleText } from "@/shell-common/styleText";
import { focusLeft, usePanelFrame, usePanelResize } from "./panel";
import type { SolidShell } from "./shell";
import { NavContent } from "./NavContent";

export function NavPanel(props: {
  shell: SolidShell;
  belowTopBar?: boolean | undefined;
  panelClass?: string | undefined;
}): JSX.Element {
  const { shell } = props;
  const { panel } = shell;
  const { strings } = shell.context.config;
  const [container, setContainer] = createSignal<HTMLElement>();
  const [handle, setHandle] = createSignal<HTMLElement>();
  const snapshot = usePanelFrame(shell, container);
  usePanelResize(shell, handle);
  const view = createMemo(() => snapshot().view);
  const docked = () => view().mode === "docked" && view().open;
  const frameAttrs = () => ({
    [ZOOM_SWAP_ATTR]: "panel",
    "data-panel-mode": docked() ? "docked" : "overlay",
    "data-peek": view().peek ? "" : undefined,
  });
  const onScrim = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    panel.toggle(false);
  };
  const onFocusOut = (event: FocusEvent) => {
    if (focusLeft(event)) panel.focusOut();
  };
  return (
    <>
      <Show when={view().floating && !view().peek}>
        <div
          aria-hidden="true"
          data-panel-scrim=""
          class="fixed inset-0 z-40 bg-black/50 sm:hidden"
          on:click={onScrim}
        />
      </Show>
      <div
        id={NAV_PANEL_ID}
        ref={setContainer}
        {...frameAttrs()}
        hidden={!view().visible}
        class={cn(
          navPanelFrame(view().visible, docked(), props.belowTopBar ?? false),
          props.panelClass,
        )}
        style={styleText({ [PANEL_WIDTH_VAR]: `${String(snapshot().width)}px` })}
        on:focusin={() => {
          panel.focusIn();
        }}
        on:focusout={onFocusOut}
      >
        <Show when={view().visible}>
          <NavContent shell={shell} view={view()} />
          <div
            ref={setHandle}
            role="separator"
            aria-orientation="vertical"
            aria-label={strings.resizePanel}
            aria-valuenow={snapshot().width}
            aria-valuemin={PANEL_WIDTH.min}
            aria-valuemax={PANEL_WIDTH.max}
            tabindex="0"
            data-panel-resize=""
            class={panelResizeHandle}
          />
        </Show>
      </div>
    </>
  );
}
