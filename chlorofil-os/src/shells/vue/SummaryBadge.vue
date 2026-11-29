<script setup lang="ts">
/**
 * A card's summary badge (spec 05-shell §4.11), as the React shell's `SummaryBadge`: its text and
 * tone (`badgeOf`), the text also its tooltip; nothing without one.
 */
import { computed, type PropType } from "vue";
import type { Summary } from "@/core";
import { cn } from "@/lib/cn";
import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
import { badgeOf } from "@/shell-common/typeEntries";

const props = defineProps({
  summary: { type: Object as PropType<Summary>, required: true },
});
const badge = computed(() => badgeOf(props.summary));
</script>

<template>
  <span
    v-if="badge"
    data-summary-badge=""
    :title="badge.text"
    :class="cn(summaryBadge, summaryBadgeTone[badge.tone])"
    >{{ badge.text }}</span
  >
</template>
