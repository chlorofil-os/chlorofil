<script setup lang="ts">
/**
 * The trash's drop highlight: a tint over the tile or body, and `label` for assistive tech while it shows. The parent
 * is `relative` and carries the ring.
 */
import { trashTint } from "@/shell-common/classes";

defineProps({ label: { type: String, required: true } });
</script>

<template>
  <span role="status" :class="trashTint"
    ><span class="sr-only">{{ label }}</span></span
  >
</template>
