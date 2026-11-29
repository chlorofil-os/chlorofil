<script setup lang="ts">
/**
 * The dock (spec 05-shell §1.4, 10-shell-conformance §3.3), as the React shell's `DockedCard`: the
 * card in `ui.dockedCardId` in the standard full-size frame (`data-docked-card`, named by its H2):
 * one title bar row (type icon, number, the editable title, the card toolbar without stage
 * navigation, Undock always last), then its full view, a container's children as one column of
 * thumbnails. As wide as the device's `ui.dockWidth`, resized by the `separator` on its left edge.
 * `overlay`: drawn over the stage card's body (the layout passes it there below 1024px), so the
 * stage title bar and the `classic` top bar stay uncovered. A right-click on the bar opens the card
 * menu, except on an edited title. Nothing renders while nothing is docked. Which card, how wide,
 * the resize save and Undock are the dock controller's (dock.ts). Its body is a drop target (spec
 * 03-views §4, plan decision 94): a drop there appends to the docked card (the frame shows the
 * accent ring), on a docked trash it moves the card to the trash (the destructive ring and tint).
 * Its tiles and layout items move, appear and leave with the card motion (motion.ts), a change
 * of the docked card not being a move.
 */
import { computed, type PropType, ref, useId } from "vue";
import { DOCK_ATTR, DOCK_HEIGHT, DOCK_POSITION_ATTR, DOCK_TYPE, DOCK_WIDTH } from "@/core";
import { cn } from "@/lib/cn";
import {
  dangerRing,
  dockBody,
  dockFrame,
  dockPlacement,
  dockResizeHandle,
  dockResizeHandleTop,
  dockTabsBody,
  dockTitleBar,
  nestRing,
} from "@/shell-common/classes";
import type { DockController } from "@/shell-common/dockController";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { useDock, useDockResize } from "./dock";
import { intoListeners, useDropMark } from "./drag";
import { useCardMotion } from "./motion";
import type { VueShell } from "./shell";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
import CardLayout from "./CardLayout.vue";
import CardLeading from "./CardLeading.vue";
import CardToolbar from "./CardToolbar.vue";
import CardView from "./CardView.vue";
import EditableText from "./EditableText.vue";
import IconButton from "./IconButton.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  controller: { type: Object as PropType<DockController>, default: undefined },
  overlay: { type: Boolean, default: false },
});
const { config } = props.shell.context;
const { strings } = config;
const headingId = useId();
const dockController = props.controller ?? props.shell.dock;
const { snapshot, dockedId, node, number, below, width, height } = useDock(
  props.shell,
  dockController,
);
const range = snapshot.value.position === "bottom" ? DOCK_HEIGHT : DOCK_WIDTH;
const handle = ref<HTMLElement | null>(null);
useDockResize(dockController, handle, snapshot.value.position);
const title = ref<TitleRef | null>(null);
const idOf = () => node.value?.id ?? "";
const dockedOf = () => dockedId.value ?? "";
useTitleBinding(props.shell, idOf, title);
const tree = props.shell.context.store.getState().tree;
const caps = useCapabilities(props.shell, () => node.value ?? tree);
const { onContextmenu } = contextMenuHandlers(props.shell, idOf);
const rename = (value: string) => {
  if (node.value) props.shell.actions.rename(node.value.id, value);
};
const frameAttrs = (id: string) => ({
  [DOCK_ATTR]: id,
  [DOCK_POSITION_ATTR]: snapshot.value.position,
});
const mark = useDropMark(props.shell, () => node.value?.id);
const bodyDrop = computed(() =>
  node.value ? intoListeners(props.shell, node.value.id, "dock") : {},
);
const frame = ref<HTMLElement | null>(null);
useCardMotion(frame, dockedOf);
</script>

<template>
  <aside
    v-if="node && dockedId"
    ref="frame"
    :aria-labelledby="headingId"
    v-bind="frameAttrs(dockedId)"
    :class="
      cn(
        dockFrame,
        below ? dockPlacement.below : overlay ? dockPlacement.overlay : dockPlacement.beside,
        mark === 'nest' && nestRing,
        mark === 'trash' && dangerRing,
      )
    "
    :style="below ? { height } : { width }"
  >
    <div
      ref="handle"
      role="separator"
      :aria-orientation="below ? 'horizontal' : 'vertical'"
      :aria-label="strings.resizeDock"
      :aria-valuenow="below ? snapshot.height : snapshot.width"
      :aria-valuemin="range.min"
      :aria-valuemax="range.max"
      tabindex="0"
      data-dock-resize=""
      :class="below ? dockResizeHandleTop : dockResizeHandle"
    />
    <header :class="dockTitleBar" @contextmenu="onContextmenu">
      <CardLeading
        :key="node.id"
        :shell="shell"
        :node="node"
        :number="shownNumber(config, node, number)"
        :uid="showsCardId(config, node) ? node.id : undefined"
      />
      <div data-title-column="" class="min-w-0 flex-1">
        <h2 :id="headingId" tabindex="-1" class="min-w-0 focus:outline-none">
          <EditableText
            :key="node.id"
            ref="title"
            :value="node.title"
            :editable="caps.canRename"
            :label="strings.titleLabel"
            :hint="strings.clickToRename"
            text-class="text-lg font-semibold"
            @change="rename"
          />
        </h2>
        <div v-if="showsCardIdLine(config, node)" class="flex min-w-0 items-center gap-1">
          <span
            data-card-uuid=""
            :title="node.id"
            class="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
            >{{ node.id }}</span
          >
        </div>
      </div>
      <CardToolbar :key="node.id" :shell="shell" :node="node" size="dock" />
      <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
      <IconButton
        :icon="below ? 'panel-bottom-close' : 'panel-right-close'"
        :label="strings.undock"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="dockController.undock()"
      />
    </header>
    <div class="relative flex min-h-0 flex-1 flex-col">
      <TrashDropOverlay v-if="mark === 'trash'" :label="strings.dropToTrash" />
      <div v-bind="bodyDrop" :class="node.type === DOCK_TYPE ? dockTabsBody : dockBody">
        <CardView :key="node.id" :shell="shell" :node="node" size="full">
          <template #layout="{ spec }">
            <CardLayout :shell="shell" :owner-id="node.id" :spec="spec" docked />
          </template>
        </CardView>
      </div>
    </div>
  </aside>
</template>
