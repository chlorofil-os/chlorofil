<script setup lang="ts">
/**
 * A card's toolbar (spec 05-shell §4.1, 10-shell-conformance §3.9 "Card toolbar"), as the React
 * shell's `CardToolbar`. Thumbnail: [Add] | [type entry] [⋮] | [Open], `xs` buttons, shown on
 * demand (decision 181); full (the stage): [Add] | [type entries ≤ 3] [Share] [⋮] | [Zoom out];
 * dock: [Add] | [type entries ≤ 3] [Share] [⋮], no Zoom out (spec 05-shell §1.4). A
 * button the card cannot use now is disabled with its tool's reason (decision 67a); one it can
 * never use is left out with its divider (67b, 67c; Add refused `childrenClosed`, decision 95):
 * toolbar.ts `useToolbar` on shell-common's `toolbarModel`. Share copies the link (at L4 opens the
 * Share dialog) and reads "Link copied" for 2s after a copy.
 */
import { computed, type PropType } from "vue";
import type { CardNode, JsonObject } from "@/core";
import { cn } from "@/lib/cn";
import { cardToolbar } from "@/shell-common/classes";
import type { VueShell } from "./shell";
import { useShareButton, useToolbar } from "./toolbar";
import AddButton from "./AddButton.vue";
import CardMenuButton from "./CardMenuButton.vue";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  size: { type: String as PropType<"thumbnail" | "full" | "dock">, required: true },
});
const { actions, context } = props.shell;
const { strings } = context.config;
const compact = props.size === "thumbnail";
const buttonSize = compact ? "xs" : "sm";
const { model, typed } = useToolbar(props.shell, () => props.node, props.size);
const divider = cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1");
const { copied, share } = useShareButton(props.shell, () => props.node.id);
const runEntry = (tool: string, args: JsonObject) =>
  void context.registry.callTool(tool, args, "ui");
const entryAttrs = (tool: string) => ({ "data-type-entry": tool });
const last = computed(() => model.value.last);
</script>

<template>
  <div role="group" :aria-label="strings.cardToolbar" :class="cardToolbar(compact)">
    <template v-if="model.add.shown">
      <AddButton
        :shell="shell"
        :node="node"
        :label="model.add.label"
        :types="model.add.types"
        :size="buttonSize"
        :reason="model.add.reason"
      />
      <span aria-hidden="true" :class="divider" />
    </template>
    <template v-if="typed.length > 0">
      <IconButton
        v-for="entry in typed"
        :key="entry.key"
        v-bind="entryAttrs(entry.tool)"
        :icon="entry.icon"
        :label="entry.label"
        :size="buttonSize"
        :reason="entry.disabledReason"
        :resolver="shell.iconResolver"
        @click.stop="runEntry(entry.tool, entry.args)"
      />
      <span aria-hidden="true" :class="divider" />
    </template>
    <IconButton
      v-if="model.share.shown"
      :icon="copied ? 'check' : 'share-2'"
      :label="copied ? strings.linkCopied : strings.share"
      :size="buttonSize"
      :reason="model.share.reason"
      :resolver="shell.iconResolver"
      @click.stop="share"
    />
    <CardMenuButton :shell="shell" :card-id="node.id" :size="buttonSize" />
    <template v-if="last.shown">
      <span aria-hidden="true" :class="divider" />
      <IconButton
        v-if="compact"
        icon="maximize-2"
        :label="strings.open"
        :size="buttonSize"
        :reason="last.reason"
        :resolver="shell.iconResolver"
        @click.stop="actions.open(node.id)"
      />
      <IconButton
        v-else
        icon="minimize-2"
        :label="strings.zoomOut"
        :size="buttonSize"
        :reason="last.reason"
        :resolver="shell.iconResolver"
        @click.stop="actions.zoomOut()"
      />
    </template>
  </div>
</template>
