<script setup lang="ts">
/**
 * The card menu (spec 05-shell §3.1, §4.10; 10-shell-conformance §3.5 `#chlorofil-card-menu`), as
 * the React shell's `CardMenu`: drawn while the card menu's controller has a request, its entries
 * toolbar.ts `useCardMenu`'s (the card's items, or the bulk menu of a selection it heads). Under
 * its `⋮` end-aligned, or at the pointer; on Up from the `⋮` focus starts on the last item.
 * Closing without a choice returns focus to the opener, else the stage heading.
 */
import type { PropType } from "vue";
import type { CardMenuRequest } from "@/shell-common/menuController";
import type { VueShell } from "./shell";
import { CARD_MENU_ID } from "@/shell-common/menuEntries";
import { useCardMenu } from "./toolbar";
import PopupMenu from "./PopupMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  request: { type: Object as PropType<CardMenuRequest<HTMLElement>>, required: true },
});
const { model, entries, returnFocus } = useCardMenu(props.shell, () => props.request);
</script>

<template>
  <PopupMenu
    v-if="model"
    :id="CARD_MENU_ID"
    :label="model.label"
    :entries="entries"
    :anchor="request.at ?? request.opener"
    align="end"
    :initial-focus="request.focusLast ? 'last' : 'first'"
    :opener="request.opener"
    :return-focus="returnFocus"
    :resolver="shell.iconResolver"
    @close="shell.cardMenu.close()"
  />
</template>
