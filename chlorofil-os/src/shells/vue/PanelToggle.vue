<script setup lang="ts">
/**
 * The navigation panel toggle (spec 05-shell §1.2, §2.3): `[≡]` in the stage title bar (`cards`)
 * or the top bar (`classic`), `ui.panel.toggle` through the panel controller; its label and icon
 * follow the open state, it controls `#chlorofil-nav-panel`, and a press on it is not "outside"
 * the overlay panel.
 */
import type { PropType } from "vue";
import { useControllerSelect } from "@/bindings/vue";
import { modKeyShortcut } from "@/lib/dom";
import { NAV_PANEL_ID, PANEL_TOGGLE_ATTR } from "@/shell-common/tree";
import type { VueShell } from "./shell";
import IconButton from "./IconButton.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { strings } = props.shell.context.config;
const open = useControllerSelect(props.shell.panel, (now) => now.view.open);
const attrs = {
  [PANEL_TOGGLE_ATTR]: "",
  "aria-controls": NAV_PANEL_ID,
  "aria-keyshortcuts": modKeyShortcut("\\"),
};
</script>

<template>
  <IconButton
    v-bind="attrs"
    :icon="open ? 'panel-left-close' : 'panel-left-open'"
    :label="open ? strings.hidePanel : strings.showPanel"
    :aria-expanded="open ? 'true' : 'false'"
    :resolver="shell.iconResolver"
    button-class="shrink-0"
    @click="shell.panel.toggle()"
  />
</template>
