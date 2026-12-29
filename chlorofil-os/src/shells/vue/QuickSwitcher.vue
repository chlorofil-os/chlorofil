<script setup lang="ts">
/**
 * The quick switcher and command palette (spec 05-shell §2.7, §7): a modal dialog, built anew per
 * opening, with a `combobox` input over a `listbox` of the controller's groups, or the argument
 * form of a chosen command. On dismiss focus returns where it was, or to the stage heading when
 * that is gone.
 */
import { nextTick, type PropType, ref, watch } from "vue";
import { useControllerSnapshot } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { nothingFocused } from "@/lib/dom";
import { menuGroupLabel, scrollArea } from "@/shell-common/classes";
import { focusStageHeading } from "@/shell-common/stageHeading";
import { jumpLabel } from "@/shell-common/strings";
import type { VueShell } from "./shell";
import {
  numberedGroups,
  SWITCHER_LIST_ID as listId,
  switcherOptionId as optionId,
} from "@/shell-common/switcherView";
import CommandForm from "./CommandForm.vue";
import ModalDialog from "./ModalDialog.vue";
import SwitcherOption from "./SwitcherOption.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
});
const { switcher } = props.shell;
const { strings } = props.shell.context.config;
const snapshot = useControllerSnapshot(switcher);
const input = ref<HTMLInputElement | null>(null);
const label = jumpLabel(strings);

watch(
  () => snapshot.value.activeIndex,
  (index) => {
    if (index >= 0) document.getElementById(optionId(index))?.scrollIntoView({ block: "nearest" });
  },
  { flush: "post" },
);

const dismiss = () => {
  switcher.close();
  requestAnimationFrame(() => {
    if (nothingFocused()) focusStageHeading();
  });
};
const onInput = (event: Event) => {
  if (event.target instanceof HTMLInputElement) switcher.setQuery(event.target.value);
};
const onKeydown = (event: KeyboardEvent) => {
  if (switcher.key(event.key)) event.preventDefault();
};
const back = () => {
  switcher.back();
  void nextTick(() => input.value?.focus());
};
</script>

<template>
  <ModalDialog
    v-if="snapshot.open"
    :key="snapshot.session"
    :label="label"
    placement="top"
    :initial-focus="() => input"
    @dismiss="dismiss"
  >
    <CommandForm
      v-if="snapshot.form"
      :form="snapshot.form"
      :strings="strings"
      form-id="chlorofil-switcher-form"
      :set-field="switcher.setField"
      :run="switcher.run"
      @back="back"
    />
    <template v-else>
      <div class="shrink-0 border-b border-border p-3">
        <input
          ref="input"
          role="combobox"
          :aria-expanded="snapshot.options.length > 0 ? 'true' : 'false'"
          :aria-controls="listId"
          aria-autocomplete="list"
          :aria-activedescendant="
            snapshot.activeIndex < 0 ? undefined : optionId(snapshot.activeIndex)
          "
          :aria-label="label"
          :placeholder="strings.jumpPlaceholder"
          spellcheck="false"
          :value="snapshot.query"
          class="w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
          @input="onInput"
          @keydown="onKeydown"
        />
      </div>
      <div
        :id="listId"
        role="listbox"
        :aria-label="strings.cardsSection"
        :class="cn('min-h-0 flex-1 overflow-y-auto p-1', scrollArea)"
      >
        <template v-for="group in numberedGroups(snapshot.groups)" :key="group.label || 'results'">
          <div v-if="group.label" role="group" :aria-label="group.label">
            <div aria-hidden="true" :class="menuGroupLabel">{{ group.label }}</div>
            <SwitcherOption
              v-for="row in group.options"
              :id="optionId(row.index)"
              :key="row.option.key"
              :shell="shell"
              :option="row.option"
              :active="row.index === snapshot.activeIndex"
              @hover="switcher.setActive(row.index)"
              @choose="switcher.choose(row.option)"
            />
          </div>
          <template v-else>
            <SwitcherOption
              v-for="row in group.options"
              :id="optionId(row.index)"
              :key="row.option.key"
              :shell="shell"
              :option="row.option"
              :active="row.index === snapshot.activeIndex"
              @hover="switcher.setActive(row.index)"
              @choose="switcher.choose(row.option)"
            />
          </template>
        </template>
        <p
          v-if="snapshot.hint !== null"
          class="px-3 py-6 text-center text-sm text-muted-foreground"
        >
          {{ snapshot.hint }}
        </p>
      </div>
    </template>
    <div aria-live="polite" class="sr-only">{{ snapshot.announcement }}</div>
  </ModalDialog>
</template>
