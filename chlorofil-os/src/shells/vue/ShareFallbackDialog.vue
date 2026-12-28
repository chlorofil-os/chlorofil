<script setup lang="ts">
/**
 * The copy-link fallback (spec 06-persistence-sync §9.3), as the React shell's
 * `ShareFallbackDialog`: the clipboard API is unavailable (a plain-http origin), so the link shows
 * selected in a read-only input to copy by hand, with Close.
 */
import { type PropType, ref, useId } from "vue";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { selectInput } from "@/shell-common/inputEvents";
import ModalDialog from "./ModalDialog.vue";

defineProps({
  url: { type: String, required: true },
  strings: { type: Object as PropType<ShellStrings>, required: true },
});
const emit = defineEmits<{ close: [] }>();
const titleId = useId();
const noteId = useId();
const input = ref<HTMLInputElement | null>(null);
const focusLink = () => {
  input.value?.select();
  return input.value;
};
</script>

<template>
  <ModalDialog
    :labelled-by="titleId"
    :described-by="noteId"
    :initial-focus="focusLink"
    @dismiss="emit('close')"
  >
    <h2 :id="titleId" class="text-lg font-semibold text-foreground">
      {{ strings.copyLinkTitle }}
    </h2>
    <input
      ref="input"
      readonly
      :aria-label="strings.linkLabel"
      :value="url"
      :class="cn(fieldInput, 'mt-3 w-full font-mono')"
      @focus="selectInput"
    />
    <p :id="noteId" class="mt-2 text-sm text-muted-foreground">{{ strings.linkNote }}</p>
    <div class="mt-6 flex justify-end">
      <button type="button" :class="textButton()" @click="emit('close')">
        {{ strings.close }}
      </button>
    </div>
  </ModalDialog>
</template>
