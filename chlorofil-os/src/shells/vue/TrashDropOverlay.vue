<script setup lang="ts">
/**
 * The trash's drop highlight (DS §3.11), as the React shell's `TrashDropOverlay`: a `danger` @10%
 * tint over the tile or body, and `label` ("Drop to move to the trash") for assistive tech while it
 * shows. The parent is `relative` and carries the ring.
 */
import { trashTint } from "@/shell-common/classes";

defineProps({ label: { type: String, required: true } });
</script>

<template>
  <span role="status" :class="trashTint"
    ><span class="sr-only">{{ label }}</span></span
  >
</template>
