<script setup lang="ts">
/**
 * A type's `views.settings` in the Settings dialog (spec 05-shell §4.4), as the React shell's
 * `CardViewHost` at size `settings`: the view loaded (views.ts `useLoadedView`) and mounted with a
 * full context in a `data-chlorofil-card` box (`useMountedView`); a view that fails shows its
 * message.
 */
import { computed, type PropType, ref, shallowRef } from "vue";
import { type CardId, type CardView, type FullContext, type Lazy, messageOf } from "@/core";
import type { VueShell } from "./shell";
import { useLoadedView, useMountedView } from "./views";
import FieldsForm from "./FieldsForm.vue";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  cardId: { type: String as PropType<CardId>, required: true },
  view: { type: [Object, Function] as PropType<Lazy<CardView<FullContext>>>, required: true },
});
const loaded = useLoadedView(
  props.shell,
  () => props.view,
  () => ({ id: props.cardId, size: "full" }),
);
const thrown = shallowRef<{ readonly error: unknown } | null>(null);
const failure = computed(() =>
  thrown.value ? thrown.value : loaded.value instanceof Error ? { error: loaded.value } : null,
);
const box = ref<HTMLElement | null>(null);
const { forms } = useMountedView({
  shell: props.shell,
  box,
  id: () => props.cardId,
  size: "full",
  view: () => {
    const view = loaded.value;
    return view && view !== "loading" && !(view instanceof Error) ? view : undefined;
  },
  onError: (error: unknown) => {
    thrown.value = { error };
  },
});
</script>

<template>
  <div :data-chlorofil-card="cardId" class="mt-4 flex flex-col">
    <p v-if="failure" role="alert" class="text-sm text-destructive">
      {{ messageOf(failure.error) }}
    </p>
    <div v-else ref="box" class="flex flex-col" />
    <Teleport v-for="portal in forms" :key="portal.key" :to="portal.el">
      <FieldsForm :shell="shell" :card-id="cardId" />
    </Teleport>
  </div>
</template>
