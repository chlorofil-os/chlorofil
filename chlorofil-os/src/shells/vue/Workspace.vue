<script setup lang="ts">
/**
 * The Vue shell on a booted workspace (spec 05-shell §1.2). The dock is right of the stage at ≥
 * 1024px, else over the stage card's body. The shell model is made once per boot; the shell tools
 * start last (and again on `capsVersion`, when the backend's capabilities arrive late), and the
 * body renders once they are registered, so no control paints disabled for a tool that is not there
 * yet. A layout switch that leaves nothing focused (its `[⋯]` went with the old layout) focuses the
 * new layout's `[⋯]`.
 */
import { onBeforeUnmount, onMounted, type PropType, ref, watch } from "vue";
import { selectShellLayout } from "@/core";
import { useControllerSelect, useControllerStart, useWorkspace } from "@/bindings/vue";
import { nothingFocused } from "@/lib/dom";
import { cn } from "@/lib/cn";
import type { Boot } from "@/shell-common/boot";
import { shellRoot, shellStageRow } from "@/shell-common/classes";
import { dragStyleOf } from "@/shell-common/strings";
import { useValueRef } from "./dialogs";
import { createVueShell, type VueShellOptions } from "./shell";
import { requestKeys } from "@/shell-common/dialogParts";
import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
import Banners from "./Banners.vue";
import Breadcrumb from "./Breadcrumb.vue";
import CardMenu from "./CardMenu.vue";
import Dialogs from "./Dialogs.vue";
import DockedCard from "./DockedCard.vue";
import InboxButton from "./InboxButton.vue";
import NavPanel from "./NavPanel.vue";
import PanelToggle from "./PanelToggle.vue";
import QuickSwitcher from "./QuickSwitcher.vue";
import ReorderLine from "./ReorderLine.vue";
import Stage from "./Stage.vue";
import ToastStack from "./ToastStack.vue";
import TopBar from "./TopBar.vue";
import WorkspaceMenu from "./WorkspaceMenu.vue";

const props = defineProps({
  boot: { type: Object as PropType<Boot>, required: true },
  options: { type: Object as PropType<VueShellOptions>, required: true },
});
const shell = createVueShell(props.boot, props.options);
const { store, layout } = shell.context;
const shellLayout = useWorkspace(store, (state) => selectShellLayout(state, layout));
const announcement = useControllerSelect(shell.announcer, (now) => now.text);
const ready = useControllerSelect(shell.shellTools, (now) => now.ready);
const menuRequest = useControllerSelect(shell.cardMenu, (now) => now.request);
const dockOverlay = useControllerSelect(shell.dock, (now) => now.overlay);
const inbox = useControllerSelect(shell.inbox, (now) => now.model);
useControllerStart(shell.panel);
useControllerStart(shell.dock);
if (shell.bottomDock) useControllerStart(shell.bottomDock);
useControllerStart(shell.stage);
useControllerStart(shell.switcher);
useControllerStart(shell.cardMenu);
useControllerStart(shell.actions);
useControllerStart(shell.dialogs);
useControllerStart(shell.inbox);
useControllerStart(shell.toasts);
useControllerStart(shell.announcer);
useControllerStart(shell.drag);
useControllerStart(shell.tileResize);
useControllerStart(shell.keys);
useControllerStart(shell.shellTools, { restartOn: useValueRef(shell.capsVersion) });
const dragStyle = dragStyleOf(props.options.chrome);
const root = ref<HTMLElement | null>(null);
const keyOf = requestKeys();
watch(
  shellLayout,
  () => {
    if (!nothingFocused()) return;
    root.value?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
  },
  { flush: "post" },
);
let stop: (() => void) | undefined;
onMounted(() => {
  if (root.value) stop = shell.start(root.value);
});
onBeforeUnmount(() => stop?.());
</script>

<template>
  <div
    ref="root"
    data-chlorofil-workspace=""
    :data-shell-layout="shellLayout"
    :class="shellRoot[shellLayout]"
    :style="dragStyle"
  >
    <template v-if="ready">
      <div
        v-if="shellLayout === 'cards'"
        :class="shell.bottomDock ? 'flex min-h-0 flex-1 flex-col gap-2' : 'contents'"
      >
        <div :class="shellStageRow.cards">
          <NavPanel :shell="shell" />
          <Stage :shell="shell">
            <template #leading>
              <PanelToggle :shell="shell" />
              <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
              <Breadcrumb :shell="shell" />
              <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
            </template>
            <template #trailing>
              <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
              <InboxButton v-if="inbox" :shell="shell" :inbox="inbox" />
              <WorkspaceMenu :shell="shell" />
            </template>
            <template #banner>
              <Banners :shell="shell" />
            </template>
            <template #overlay>
              <DockedCard v-if="dockOverlay" :shell="shell" overlay />
            </template>
          </Stage>
          <DockedCard v-if="!dockOverlay" :shell="shell" />
        </div>
        <DockedCard v-if="shell.bottomDock" :shell="shell" :controller="shell.bottomDock" />
      </div>
      <template v-else>
        <TopBar :shell="shell" />
        <div class="flex min-h-0 flex-1">
          <NavPanel :shell="shell" below-top-bar />
          <div :class="cn(shellStageRow.classic, shell.bottomDock && 'min-h-0 flex-col')">
            <div :class="shell.bottomDock ? 'flex min-h-0 flex-1 gap-2' : 'contents'">
              <Stage :shell="shell">
                <template #overlay>
                  <DockedCard v-if="dockOverlay" :shell="shell" overlay />
                </template>
              </Stage>
              <DockedCard v-if="!dockOverlay" :shell="shell" />
            </div>
            <DockedCard v-if="shell.bottomDock" :shell="shell" :controller="shell.bottomDock" />
          </div>
        </div>
      </template>
      <CardMenu
        v-if="menuRequest"
        :key="keyOf(menuRequest)"
        :shell="shell"
        :request="menuRequest"
      />
      <QuickSwitcher :shell="shell" />
      <ReorderLine :shell="shell" />
    </template>
    <Dialogs :shell="shell" />
    <div aria-live="polite" class="sr-only">{{ announcement }}</div>
    <ToastStack :shell="shell" />
  </div>
</template>
