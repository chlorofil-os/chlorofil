<script setup lang="ts">
/**
 * A card's type icon, number and summary badge (spec 05-shell §4.11), leading its thumbnail bar and
 * its full title bar: the outline number, or on a tile the subtle one (`tileNumber`, decision 181).
 * With `danger` the icon is in the `danger` tone (the trash's drop highlight, DS §3.11). The badge
 * follows the store and the card types registered (tiles.ts `useSummary`).
 */
import { computed, type PropType } from "vue";
import type { CardNode } from "@/core";
import { cn } from "@/lib/cn";
import {
  badge,
  badgeTone,
  summaryBadge,
  summaryBadgeTone,
  tileNumber,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import { badgeOf } from "@/shell-common/typeEntries";
import type { VueShell } from "./shell";
import { useSummary } from "./tiles";
import Icon from "./Icon.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  number: { type: String, required: true },
  numberId: { type: String, default: undefined },
  uid: { type: String, default: undefined },
  subtle: { type: Boolean, default: false },
  danger: { type: Boolean, default: false },
});
const summary = useSummary(props.shell, props.node.id);
const shownBadge = computed(() => badgeOf(summary.value));
const iconRef = computed(() => typeIconRef(props.node));
</script>

<template>
  <div class="flex shrink-0 items-center gap-2">
    <Icon
      :icon="iconRef"
      :px="20"
      :icon-class="cn('shrink-0', danger ? 'text-destructive' : 'text-muted-foreground')"
      :resolver="shell.iconResolver"
    />
    <template v-if="number">
      <span v-if="subtle" :id="numberId" :title="uid" data-card-number="" :class="tileNumber">{{
        number
      }}</span>
      <span
        v-else
        :id="numberId"
        :title="uid"
        data-card-number=""
        :class="cn(badge, badgeTone.default)"
        >{{ number }}</span
      >
    </template>
    <span
      v-if="shownBadge"
      data-summary-badge=""
      :title="shownBadge.text"
      :class="cn(summaryBadge, summaryBadgeTone[shownBadge.tone])"
      >{{ shownBadge.text }}</span
    >
  </div>
</template>
