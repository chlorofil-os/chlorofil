<script setup lang="ts">
/**
 * The stage (spec 05-shell §1.1): the focused card in the full-size frame, a `<main>` named by its
 * H1. Slots `leading` and `trailing` take the layout's parts of the title bar, `banner` what sits
 * under it, `overlay` what is drawn over the body. A right-click on the bar opens the card menu,
 * except on an edited title. The body is a fresh element per focused card, so its zoom animation
 * runs once per zoom. It is a drop target: a card dropped outside any tile goes last into the
 * focused card, or on the trash's body to the trash. Its tiles and layout items move with the card
 * motion, a zoom not being a move.
 */
import { computed, type PropType, ref } from "vue";
import { cn } from "@/lib/cn";
import { stageBar, stageBody, stageFrame, trashRing } from "@/shell-common/classes";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { intoListeners, useDropMark } from "./drag";
import { useCardMotion } from "./motion";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import type { VueShell } from "./shell";
import { useStage } from "./stage";
import { contextMenuHandlers, type TitleRef, useTitleEditable, useTitleBinding } from "./toolbar";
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
const titleEditable = useTitleEditable(props.shell, () => node.value);
const { onContextmenu } = contextMenuHandlers(props.shell, () => node.value.id);
const rename = (value: string) => props.shell.actions.rename(node.value.id, value);
const mark = useDropMark(props.shell, () => node.value.id);
const bodyDrop = computed(() => intoListeners(props.shell, node.value.id, "stage"));
useCardMotion(main);
</script>

<template>
  <main
    ref="main"
    :aria-labelledby="STAGE_HEADING_ID"
    :data-chlorofil-card="node.id"
    :class="cn(stageFrame, frameClass)"
  >
    <header
      v-bind="barAttrs"
      :class="stageBar(false)"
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
        <h1 :id="STAGE_HEADING_ID" tabindex="-1" class="min-w-0 focus:outline-none">
          <EditableText
            :key="node.id"
            ref="title"
            :value="node.title"
            :editable="titleEditable"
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
