<script setup lang="ts">
/**
 * The single stage (spec 05-shell §1.1), as the React shell's `Stage`: the focused card, root
 * included, in the one full-size card frame (spec 02-card-types §1), not a dialog but `<main>`
 * (spec 05-shell §6.1) named by its H1. The title bar (type icon, number, the H1 the stage focuses
 * after a zoom, editable in place, the UUID line with `chrome.cardIdLine`, the card toolbar) is
 * swapped in one frame during a zoom (`data-zoom-swap`, decision 226); a right-click on it opens
 * the card menu at the pointer (spec 05-shell §3), except on an edited title. Slots `leading` and
 * `trailing` take the layout's parts of the bar, `banner` what sits under it, `overlay` what is
 * drawn over the body. The body is the focused
 * card's full view with its recommended actions; a container's layout of its children is
 * `CardLayout`. The body is a fresh element per focused card, so its zoom animation runs once per
 * zoom. Which card shows and where focus goes are the stage controller's (stage.ts). The body is a
 * drop target (spec 03-views §4): a card dropped on it outside any tile goes last into the focused
 * card; the trash's body moves it to the trash, shown by the destructive ring and tint. Its tiles,
 * icon cells, preview rows and layout items move, appear and leave with the card motion (motion.ts,
 * decision 190), a zoom not being a move; the first render of a zoom mounts only the tiles that
 * paint (spec 05-shell §10, stage.ts), the rest after the paint.
 */
import { computed, type PropType, ref } from "vue";
import { cn } from "@/lib/cn";
import { stageBody, stageFrame, trashRing } from "@/shell-common/classes";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { intoListeners, useDropMark } from "./drag";
import { useCardMotion } from "./motion";
import { STAGE_HEADING, type VueShell } from "./shell";
import { useStage } from "./stage";
import { contextMenuHandlers, type TitleRef, useCapabilities, useTitleBinding } from "./toolbar";
import CardLayout from "./CardLayout.vue";
import CardLeading from "./CardLeading.vue";
import CardToolbar from "./CardToolbar.vue";
import CardView from "./CardView.vue";
import EditableText from "./EditableText.vue";
import TrashDropOverlay from "./TrashDropOverlay.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  frameClass: { type: String, default: undefined },
});
const { config } = props.shell.context;
const main = ref<HTMLElement | null>(null);
const body = ref<HTMLElement | null>(null);
const { node, number, zoomClass, tileLimit } = useStage(props.shell, main, body);
const barAttrs = { [ZOOM_SWAP_ATTR]: "stage-bar" };
const title = ref<TitleRef | null>(null);
useTitleBinding(props.shell, () => node.value.id, title);
const caps = useCapabilities(props.shell, () => node.value);
const { onContextmenu } = contextMenuHandlers(props.shell, () => node.value.id);
const rename = (value: string) => props.shell.actions.rename(node.value.id, value);
const mark = useDropMark(props.shell, () => node.value.id);
const bodyDrop = computed(() => intoListeners(props.shell, node.value.id, "stage"));
useCardMotion(main);
</script>

<template>
  <main
    ref="main"
    :aria-labelledby="STAGE_HEADING"
    :data-chlorofil-card="node.id"
    :class="cn(stageFrame, frameClass)"
  >
    <header
      v-bind="barAttrs"
      class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3"
      @contextmenu="onContextmenu"
    >
      <div v-if="$slots.leading" class="flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3">
        <slot name="leading" />
      </div>
      <CardLeading
        :key="node.id"
        :shell="shell"
        :node="node"
        :number="shownNumber(config, node, number)"
        :uid="showsCardId(config, node) ? node.id : undefined"
      />
      <div data-title-column="" class="min-w-32 flex-[1_1_8rem]">
        <h1 :id="STAGE_HEADING" tabindex="-1" class="min-w-0 focus:outline-none">
          <EditableText
            :key="node.id"
            ref="title"
            :value="node.title"
            :editable="caps.canRename"
            :label="config.strings.titleLabel"
            :hint="config.strings.clickToRename"
            text-class="text-2xl font-semibold"
            @change="rename"
          />
        </h1>
        <div v-if="showsCardIdLine(config, node)" class="flex min-w-0 items-center gap-1">
          <span
            data-card-uuid=""
            :title="node.id"
            class="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
            >{{ node.id }}</span
          >
        </div>
      </div>
      <CardToolbar :key="node.id" :shell="shell" :node="node" size="full" />
      <slot name="trailing" />
    </header>
    <slot name="banner" />
    <div :class="cn('relative flex min-h-0 flex-1 flex-col', mark === 'trash' && trashRing)">
      <TrashDropOverlay v-if="mark === 'trash'" :label="config.strings.dropToTrash" />
      <slot name="overlay" />
      <div
        :key="node.id"
        ref="body"
        data-stage-body=""
        v-bind="bodyDrop"
        :class="cn(stageBody, zoomClass)"
      >
        <CardView :key="node.id" :shell="shell" :node="node" size="full" recommended>
          <template #layout="{ spec }">
            <CardLayout :shell="shell" :owner-id="node.id" :spec="spec" :tile-limit="tileLimit" />
          </template>
        </CardView>
      </div>
    </div>
  </main>
</template>
