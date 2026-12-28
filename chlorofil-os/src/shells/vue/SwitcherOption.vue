<script setup lang="ts">
/**
 * A quick switcher row (spec 05-shell §2.7, §7), as the React shell's `SwitcherOption`: a card with
 * its type icon, the match in `font-semibold`, "Current", its summary badge and the parent path
 * truncated from the start; or a command with its target. A `role="option"` named as switcherView.ts
 * `optionView` gives; the pointer moving over it makes it active, a click chooses it.
 */
import { computed, type PropType } from "vue";
import { useWorkspace } from "@/bindings/vue";
import { cn } from "@/lib/cn";
import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
import type { Option } from "@/shell-common/switcher";
import type { VueShell } from "./shell";
import { optionView } from "@/shell-common/switcherView";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  id: { type: String, required: true },
  option: { type: Object as PropType<Option>, required: true },
  active: { type: Boolean, required: true },
});
const emit = defineEmits<{ hover: []; choose: [] }>();
const tree = useWorkspace(props.shell.context.store, (state) => state.tree);
const { strings } = props.shell.context.config;
const view = computed(() => optionView(props.option, tree.value, strings));
const terminal = { name: "square-terminal" };
const row = computed(() =>
  cn(
    "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
    props.active && "bg-accent text-accent-foreground",
  ),
);
const muted = computed(() => (props.active ? "text-accent-foreground" : "text-muted-foreground"));
</script>

<template>
  <div
    :id="id"
    role="option"
    :aria-selected="active ? 'true' : 'false'"
    :aria-label="view.label"
    :class="row"
    @pointermove="emit('hover')"
    @click="emit('choose')"
  >
    <template v-if="view.kind === 'command'">
      <Icon
        :icon="terminal"
        :px="16"
        icon-class="mt-0.5 shrink-0 text-muted-foreground"
        :resolver="shell.iconResolver"
      />
      <div class="min-w-0 flex-1 truncate text-sm text-foreground">
        {{ view.title[0]
        }}<span v-if="view.title[1]" class="font-semibold">{{ view.title[1] }}</span
        >{{ view.title[2] }}<span v-if="view.target" :class="muted"> · {{ view.target }}</span>
      </div>
    </template>
    <template v-else>
      <Icon
        :icon="view.icon"
        :px="16"
        icon-class="mt-0.5 shrink-0 text-muted-foreground"
        :resolver="shell.iconResolver"
      />
      <div class="min-w-0 flex-1">
        <div class="flex min-w-0 items-center gap-2">
          <span class="min-w-0 truncate text-sm text-foreground"
            >{{ view.title[0]
            }}<span v-if="view.title[1]" class="font-semibold">{{ view.title[1] }}</span
            >{{ view.title[2] }}</span
          >
          <span
            v-if="view.current"
            class="shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground"
            >{{ strings.switcherCurrent }}</span
          >
          <span
            v-if="view.badge"
            data-summary-badge=""
            :title="view.badge.text"
            :class="cn(summaryBadge, summaryBadgeTone[view.badge.tone], 'ml-auto')"
            >{{ view.badge.text }}</span
          >
        </div>
        <div v-if="view.snippet" :class="cn('truncate text-xs', muted)">
          {{ view.snippet[0]
          }}<span v-if="view.snippet[1]" class="font-semibold">{{ view.snippet[1] }}</span
          >{{ view.snippet[2] }}
        </div>
        <div v-if="view.location" :class="cn('truncate text-left text-xs [direction:rtl]', muted)">
          <span dir="ltr" class="[unicode-bidi:isolate]">{{ view.location }}</span>
        </div>
      </div>
    </template>
  </div>
</template>
