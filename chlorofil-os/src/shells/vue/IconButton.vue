<script setup lang="ts">
/**
 * An icon button (spec 05-shell §4.1), as the React shell's `IconButton`: named by `label`, which
 * is also its themed tooltip (`data-chlorofil-tip`, §6.4). With `reason` it is disabled for now
 * (`aria-disabled`, still in the tab order, decision 67): the reason follows the label in the
 * tooltip and is its `aria-description`, and a click does nothing. Other attributes fall through
 * to the `<button>`. `icon` is an icon name or an `IconRef` (a type entry's own icon).
 */
import { computed, type PropType } from "vue";
import { type IconRef, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { iconButton, iconButtonPad } from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import Icon from "./Icon.vue";

const props = defineProps({
  icon: { type: [String, Object] as PropType<string | IconRef>, required: true },
  label: { type: String, required: true },
  size: { type: String as PropType<keyof typeof iconButtonPad>, default: "sm" },
  reason: { type: String as PropType<string | null>, default: null },
  resolver: { type: Function as PropType<IconResolver>, default: undefined },
  buttonClass: { type: String, default: "" },
});
const emit = defineEmits<{ click: [event: MouseEvent] }>();
const iconRef = computed<IconRef>(() =>
  typeof props.icon === "string" ? { name: props.icon } : props.icon,
);
const attrs = computed(() => ({
  [TIP_ATTR]: props.reason ? `${props.label}: ${props.reason}` : props.label,
  "aria-description": props.reason ?? undefined,
  "aria-disabled": props.reason ? "true" : undefined,
}));
const onClick = (event: MouseEvent) => {
  if (!props.reason) emit("click", event);
};
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    v-bind="attrs"
    :class="cn(iconButton, iconButtonPad[size], buttonClass)"
    @click="onClick"
  >
    <Icon :icon="iconRef" :px="size === 'md' ? 18 : 16" :resolver="resolver" />
  </button>
</template>
