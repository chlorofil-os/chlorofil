<script setup lang="ts">
/**
 * A decorative icon: sanitised inline SVG, a name from the mount's `iconResolver`, or the name's
 * glyph.
 */
import { onMounted, type PropType, ref, watch } from "vue";
import type { IconRef } from "@/core";
import { iconElement, type IconResolver } from "@/shell-common/dom";

const props = defineProps({
  icon: { type: Object as PropType<IconRef>, required: true },
  px: { type: Number, default: 16 },
  iconClass: { type: String, default: "" },
  resolver: { type: Function as PropType<IconResolver>, default: undefined },
});
const box = ref<HTMLElement | null>(null);
const draw = () => {
  box.value?.replaceChildren(iconElement(props.icon, props.resolver, props.px, props.iconClass));
};
onMounted(draw);
watch(() => [props.icon, props.px, props.iconClass, props.resolver], draw);
</script>

<template>
  <span ref="box" aria-hidden="true" class="contents" />
</template>
