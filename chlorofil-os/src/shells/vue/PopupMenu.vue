<script setup lang="ts">
/**
 * A menu (WAI-ARIA APG menu pattern, spec 05-shell §3.2, 10-shell-conformance §3.5), as the React
 * shell's `Menu`: the card, workspace, crumb, Plus and bulk menus. A `role="menu"` manual popover
 * in the top layer (decision 184), teleported to the shell root (or the modal dialog holding its
 * anchor), under its anchor by CSS anchor positioning or at the pointer, at most 60vh tall unless
 * `fitBelow`; it fades in and leaves an exit copy on close. An item with a submenu opens it as a
 * second `PopupMenu` beside the item. The session (keys, choosing, focus) is menu.ts `useMenu`'s;
 * the owner unmounts it on `close`.
 */
import { type PropType, ref } from "vue";
import type { MenuCloseReason } from "@/shell-common/menuController";
import type { IconResolver } from "@/shell-common/dom";
import {
  MENU_POPUP_ATTR,
  type MenuAnchor,
  type MenuEntry,
  menuHost,
  SUBMENU_ATTR,
  useMenu,
} from "./menu";
import MenuEntries from "./MenuEntries.vue";

const props = defineProps({
  id: { type: String, required: true },
  label: { type: String, required: true },
  entries: { type: Array as PropType<readonly MenuEntry[]>, required: true },
  anchor: { type: Object as PropType<MenuAnchor>, required: true },
  align: { type: String as PropType<"start" | "end">, default: "start" },
  initialFocus: { type: String as PropType<"first" | "last">, default: "first" },
  initialKey: { type: String, default: undefined },
  describedBy: { type: String, default: undefined },
  heightClass: { type: String, default: "max-h-[60vh]" },
  fitBelow: { type: Boolean, default: false },
  menuClass: { type: String, default: undefined },
  submenuOf: { type: String, default: undefined },
  opener: { type: Object as PropType<HTMLElement | null>, default: null },
  returnFocus: { type: Function as PropType<() => void>, default: undefined },
  resolver: { type: Function as PropType<IconResolver>, default: undefined },
});
const emit = defineEmits<{ close: [reason: MenuCloseReason] }>();
const popup = ref<HTMLElement | null>(null);
const host = menuHost(props.anchor);
const { controller, submenu, open, popupClass, onKeydown, onPointermove, onClick } = useMenu(
  () => ({
    id: props.id,
    entries: () => props.entries,
    anchor: props.anchor,
    align: props.align,
    initialFocus: props.initialFocus,
    initialKey: props.initialKey,
    heightClass: props.heightClass,
    fitBelow: props.fitBelow,
    extraClass: props.menuClass,
    submenuOf: props.submenuOf,
    opener: props.opener,
    onClose: (reason) => emit("close", reason),
    returnFocus: props.returnFocus,
  }),
  popup,
);
const attrs = {
  [MENU_POPUP_ATTR]: "",
  ...(props.submenuOf ? { [SUBMENU_ATTR]: props.submenuOf } : {}),
};
const backToItem = (item: HTMLElement) => () => item.focus({ preventScroll: true });
</script>

<template>
  <Teleport :to="host">
    <div
      :id="id"
      ref="popup"
      role="menu"
      :aria-label="label"
      :aria-describedby="describedBy"
      tabindex="-1"
      popover="manual"
      v-bind="attrs"
      :class="popupClass"
      @keydown="onKeydown"
      @pointermove="onPointermove"
      @click="onClick"
    >
      <MenuEntries :entries="entries" :submenu="submenu" :resolver="resolver" />
    </div>
    <PopupMenu
      v-if="open"
      :id="open.id"
      :key="open.id"
      :label="open.label"
      :entries="open.entries"
      :anchor="open.item"
      :submenu-of="id"
      :height-class="heightClass"
      :opener="open.item"
      :return-focus="backToItem(open.item)"
      :resolver="resolver"
      @close="controller.closeSubmenu()"
    />
  </Teleport>
</template>
