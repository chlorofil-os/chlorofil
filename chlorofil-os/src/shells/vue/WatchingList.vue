<script setup lang="ts">
/**
 * The "Watching" list of the Notifications settings (`data-section="watching"`), as the React
 * shell's `Watching`: each watched card by its title here (else `watchingCardGone`), marked "and
 * subtree" and "No access" (`data-watch`, `data-watch-subtree`, `data-watch-inaccessible`), with
 * Stop watching (`data-watch-stop`), after which focus goes to the list's heading.
 */
import { type PropType, ref } from "vue";
import type { NotificationsApi } from "@/core/browser/services";
import { toastAction } from "@/shell-common/classes";
import { useControllerSnapshot, useControllerStart } from "@/bindings/vue";
import { createWatchingController } from "@/shell-common/notificationSettingsController";
import type { VueShell } from "./shell";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  api: { type: Object as PropType<NotificationsApi>, required: true },
});
const { strings } = props.shell.context.config;
const watching = createWatchingController(props.shell.context, props.api);
useControllerStart(watching);
const rows = useControllerSnapshot(watching);
const heading = ref<HTMLHeadingElement | null>(null);
const stopWatching = (cardId: string) =>
  void watching.stopWatching(cardId).then(() => heading.value?.focus());
</script>

<template>
  <section :aria-label="strings.watchingHeading" data-section="watching">
    <h3
      ref="heading"
      tabindex="-1"
      class="text-sm font-semibold text-foreground focus:outline-none"
    >
      {{ strings.watchingHeading }}
    </h3>
    <p v-if="rows.length === 0" class="mt-2 text-sm text-muted-foreground">
      {{ strings.watchingEmpty }}
    </p>
    <ul v-else class="mt-2 flex flex-col gap-1">
      <li
        v-for="row in rows"
        :key="row.id"
        :aria-label="row.title"
        :data-watch="row.cardId"
        :data-watch-subtree="row.subtree ? '' : undefined"
        :data-watch-inaccessible="row.inaccessible ? '' : undefined"
        class="flex items-center gap-2 py-1"
      >
        <span class="min-w-0 flex-1 truncate text-sm text-foreground">
          {{ row.title }}
          <span v-if="row.subtree" class="ml-2 text-xs text-muted-foreground">
            {{ strings.watchingSubtree }}
          </span>
          <span v-if="row.inaccessible" class="ml-2 text-xs text-destructive">
            {{ strings.watchingInaccessible }}
          </span>
        </span>
        <button
          type="button"
          data-watch-stop=""
          :class="toastAction"
          @click="stopWatching(row.cardId)"
        >
          {{ strings.unwatch }}
        </button>
      </li>
    </ul>
  </section>
</template>
