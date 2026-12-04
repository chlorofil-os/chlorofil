<script setup lang="ts">
import type { ThumbnailContext } from "@chlorofil-os/core";

defineProps<{ ctx: ThumbnailContext }>();
</script>

<template>
  <p class="text-3xl font-semibold tabular-nums">{{ ctx.summary.text }}</p>
</template>
