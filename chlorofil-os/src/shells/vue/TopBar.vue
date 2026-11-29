<script setup lang="ts">
/**
 * The `classic` top bar (spec 05-shell §1.2), as the React shell's `TopBar`: `<header>` h-12 with
 * the panel toggle, the breadcrumb, Jump to card (`ui.switcher.open`), the theme toggle (naming and
 * showing the theme it switches to), Export, Import, the save status, Assistant while offered, the
 * bell while the backend offers notifications (spec 05-shell §5.3) and the workspace menu `[⋯]`;
 * each registry control disabled with its tool's reason (decision 67). Under the bar row, the
 * storage banner and the page-hold indicator (`Banners.vue`). Swapped in one frame during a zoom
 * (`data-zoom-swap`, decision 226).
 */
import { computed, type PropType } from "vue";
import { type JsonObject, selectThemeMode } from "@/core";
import { useControllerSelect, useWorkspace } from "@/bindings/vue";
import { modKeyShortcut } from "@/lib/dom";
import { callUi } from "@/shell-common/controller";
import { toolReason } from "@/shell-common/controls";
import { jumpLabel } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import type { VueShell } from "./shell";
import { useToolRevision } from "./toolbar";
import Banners from "./Banners.vue";
import Breadcrumb from "./Breadcrumb.vue";
import IconButton from "./IconButton.vue";
import InboxButton from "./InboxButton.vue";
import PanelToggle from "./PanelToggle.vue";
import SyncIndicator from "./SyncIndicator.vue";
import WorkspaceMenu from "./WorkspaceMenu.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { context } = props.shell;
const { registry, config } = context;
const { strings } = config;
const revision = useToolRevision(props.shell);
const inbox = useControllerSelect(props.shell.inbox, (now) => now.model);
const theme = useWorkspace(context.store, selectThemeMode);
const next = computed(() => (theme.value === "dark" ? "light" : "dark"));
const why = (tool: string, args: JsonObject = {}) => {
  void revision.value;
  return toolReason(registry, strings, tool, args);
};
const offered = computed(() => {
  void revision.value;
  return registry.listTools("ui").some((tool) => tool.name === "ui.assistant.open");
});
const call = (tool: string, args: JsonObject = {}) => void callUi(context, tool, args);
const barAttrs = { [ZOOM_SWAP_ATTR]: "top-bar" };
const jumpAttrs = { "aria-keyshortcuts": modKeyShortcut("K") };
</script>

<template>
  <header v-bind="barAttrs" class="shrink-0 border-b border-border bg-card">
    <div class="flex h-12 items-center gap-2 px-3">
      <PanelToggle :shell="shell" />
      <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border" />
      <Breadcrumb :shell="shell" nav-class="flex-1" />
      <IconButton
        v-bind="jumpAttrs"
        icon="search"
        :label="jumpLabel(strings)"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="call('ui.switcher.open')"
      />
      <IconButton
        :icon="next === 'light' ? 'sun' : 'moon'"
        :label="next === 'light' ? strings.switchToLight : strings.switchToDark"
        :reason="why('ui.theme.set', { mode: next })"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="call('ui.theme.set', { mode: next })"
      />
      <IconButton
        icon="download"
        :label="strings.exportLabel"
        :reason="why('workspace.export')"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="call('workspace.export')"
      />
      <IconButton
        icon="upload"
        :label="strings.importLabelShort"
        :reason="why('workspace.import')"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="call('workspace.import')"
      />
      <SyncIndicator :shell="shell" />
      <IconButton
        v-if="offered"
        icon="sparkles"
        :label="strings.assistant"
        :reason="why('ui.assistant.open')"
        button-class="shrink-0"
        :resolver="shell.iconResolver"
        @click="call('ui.assistant.open')"
      />
      <InboxButton v-if="inbox" :shell="shell" :inbox="inbox" />
      <WorkspaceMenu :shell="shell" />
    </div>
    <Banners :shell="shell" />
  </header>
</template>
