<script setup lang="ts">
/**
 * The shell's root component: the blank surface while the workspace boots, then `Workspace`, or
 * what went wrong with Try again (a new boot; a failed one is not kept). A failed boot also goes to
 * `onError`.
 */
import { type PropType, ref, shallowRef } from "vue";
import { messageOf } from "@/core";
import type { Boot } from "@/shell-common/boot";
import { cn } from "@/lib/cn";
import {
  bootFailureFrame,
  bootFailurePanel,
  buttonBase,
  buttonVariant,
  shellBooting,
} from "@/shell-common/classes";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import type { VueShellOptions } from "./shell";
import Workspace from "./Workspace.vue";

const props = defineProps({
  boot: { type: Function as PropType<() => Promise<Boot>>, required: true },
  options: { type: Object as PropType<VueShellOptions>, required: true },
});
const booted = shallowRef<Boot | null>(null);
const failure = ref<string | null>(null);
const words = { ...DEFAULT_SHELL_STRINGS, ...props.options.strings };
let attempt = 0;
const run = () => {
  const mine = (attempt += 1);
  props.boot().then(
    (loaded) => {
      if (mine === attempt) booted.value = loaded;
    },
    (error: unknown) => {
      console.error("ChloroFilOS: the workspace could not be loaded.", error);
      if (mine !== attempt) return;
      failure.value = messageOf(error);
      try {
        props.options.onError?.(error, { phase: "boot" });
      } catch (hookError) {
        console.error(hookError);
      }
    },
  );
};
const retry = () => {
  failure.value = null;
  run();
};
run();
</script>

<template>
  <div v-if="failure !== null" :class="bootFailureFrame">
    <div role="alert" :class="bootFailurePanel">
      <h1 class="text-base font-semibold">{{ words.bootFailed }}</h1>
      <p class="mt-2 break-words text-sm text-muted-foreground">{{ failure }}</p>
      <div class="mt-4 flex justify-end">
        <button type="button" :class="cn(buttonBase, buttonVariant.primary)" @click="retry">
          {{ words.tryAgain }}
        </button>
      </div>
    </div>
  </div>
  <Workspace v-else-if="booted" :boot="booted" :options="options" />
  <div v-else :class="shellBooting" />
</template>
