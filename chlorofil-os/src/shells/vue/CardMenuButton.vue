<script setup lang="ts">
/**
 * `⋮` "Card actions" (spec 05-shell §4.1, §3.1), as the React shell's `CardMenuButton`: a menu
 * button for the card menu (vertical, unlike the workspace menu's `[⋯]`), `data-card-menu-button`
 * its card's id. A click opens the card menu under it, Enter, Space or Down on its first item, Up
 * on the last; pressed again it closes. `aria-expanded` follows the card menu's controller.
 */
import { computed, type PropType } from "vue";
import { useControllerSelect } from "@/bindings/vue";
import type { VueShell } from "./shell";
import { CARD_MENU_ID } from "@/shell-common/menuEntries";
import { useToolRevision } from "./toolbar";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String, required: true },
  size: { type: String as PropType<"xs" | "sm">, default: "sm" },
});
const { actions, cardMenu } = props.shell;
const revision = useToolRevision(props.shell);
const expanded = useControllerSelect(cardMenu, (now) => {
  const menu = now.request;
  return menu?.cardId === props.cardId && menu.trigger === "button";
});
const reason = computed(() => {
  void revision.value;
  return actions.reason("ui.cardMenu.open", { cardId: props.cardId });
});
const attrs = computed(() => ({
  "aria-haspopup": "menu",
  "aria-expanded": expanded.value ? "true" : "false",
  "aria-controls": expanded.value ? CARD_MENU_ID : undefined,
  "data-card-menu-button": props.cardId,
}));
const open = (event: Event, focusLast = false) => {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  actions.openMenu({
    cardId: props.cardId,
    opener: event.currentTarget,
    trigger: "button",
    ...(focusLast ? { focusLast } : {}),
  });
};
const onClick = (event: MouseEvent) => {
  event.stopPropagation();
  open(event);
};
const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  event.stopPropagation();
  if (!reason.value) open(event, event.key === "ArrowUp");
};
</script>

<template>
  <IconButton
    v-bind="attrs"
    icon="ellipsis-vertical"
    :label="shell.context.config.strings.cardActions"
    :size="size"
    :reason="reason"
    :resolver="shell.iconResolver"
    @click="onClick"
    @keydown="onKeydown"
  />
</template>
