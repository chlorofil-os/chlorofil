<script setup lang="ts">
/**
 * The navigation panel (spec 05-shell §2.3, 10-shell-conformance §3.4), as the React shell's
 * `NavPanel`, in both layouts: `#chlorofil-nav-panel`, kept while hidden as the toggles'
 * `aria-controls` target, docked (in the flow) at ≥ 1024px, a card left of the stage card in
 * `cards`, otherwise a non-modal overlay from the left edge (below 640px a sheet over a scrim
 * whose tap closes it and is swallowed). Its contents (`NavContent`) are mounted only while it
 * shows (open or peeking). It is as wide as the controller's width, resized by the `separator`
 * on its right edge (decision 206). The view, the width and the focus moves are the panel
 * controller's (panel.ts `usePanelFrame`).
 */
import { computed, type PropType, ref } from "vue";
import { PANEL_WIDTH } from "@/core";
import { cn } from "@/lib/cn";
import { navPanelFrame, PANEL_WIDTH_VAR, panelResizeHandle } from "@/shell-common/classes";
import { NAV_PANEL_ID } from "@/shell-common/tree";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { focusLeft, usePanelFrame, usePanelResize } from "./panel";
import type { VueShell } from "./shell";
import NavContent from "./NavContent.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  belowTopBar: { type: Boolean, default: false },
  panelClass: { type: String, default: undefined },
});
const { panel } = props.shell;
const { strings } = props.shell.context.config;
const container = ref<HTMLElement | null>(null);
const handle = ref<HTMLElement | null>(null);
const snapshot = usePanelFrame(props.shell, container);
usePanelResize(props.shell, handle);
const view = computed(() => snapshot.value.view);
const docked = computed(() => view.value.mode === "docked" && view.value.open);
const frameAttrs = computed(() => ({
  [ZOOM_SWAP_ATTR]: "panel",
  "data-panel-mode": docked.value ? "docked" : "overlay",
  "data-peek": view.value.peek ? "" : undefined,
}));
const frameStyle = computed(() => ({ [PANEL_WIDTH_VAR]: `${String(snapshot.value.width)}px` }));
const onScrim = () => panel.toggle(false);
const onFocusOut = (event: FocusEvent) => {
  if (focusLeft(event)) panel.focusOut();
};
</script>

<template>
  <div
    v-if="view.floating && !view.peek"
    aria-hidden="true"
    data-panel-scrim=""
    class="fixed inset-0 z-40 bg-black/50 sm:hidden"
    @click.prevent.stop="onScrim"
  />
  <div
    :id="NAV_PANEL_ID"
    ref="container"
    v-bind="frameAttrs"
    :hidden="!view.visible"
    :class="cn(navPanelFrame(view.visible, docked, belowTopBar), panelClass)"
    :style="frameStyle"
    @focusin="panel.focusIn()"
    @focusout="onFocusOut"
  >
    <template v-if="view.visible">
      <NavContent :shell="shell" :view="view" />
      <div
        ref="handle"
        role="separator"
        aria-orientation="vertical"
        :aria-label="strings.resizePanel"
        :aria-valuenow="snapshot.width"
        :aria-valuemin="PANEL_WIDTH.min"
        :aria-valuemax="PANEL_WIDTH.max"
        tabindex="0"
        data-panel-resize=""
        :class="panelResizeHandle"
      />
    </template>
  </div>
</template>
