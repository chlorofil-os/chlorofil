<script setup lang="ts">
/**
 * A type's own icon view (spec 02-card-types §2.1 `views.icon`, §1.1), as the React shell's
 * `IconViewHost`: the shared mount loop (shell-common/viewMount.ts `mountCardView`) into a
 * container `data-size="icon"` with the classes of the shell's default icon (`boxClass`). The
 * default slot, the shell's default icon, shows instead when the type has no icon view, while a
 * lazy one loads, and in place of one that fails: the cell has no room for the render-failure
 * message (rule 5); the failure still reaches `onViewError`. The mount watches getters: a shallow
 * ref among its sources would run it on every new node object.
 */
import { onScopeDispose, type PropType, ref, shallowRef, watch } from "vue";
import type { CardNode, Disposable } from "@/core";
import { iconViewOf, mountCardView } from "@/shell-common/viewMount";
import type { VueShell } from "./shell";
import { useLoadedView } from "./views";

const props = defineProps({
  shell: { type: Object as PropType<VueShell>, required: true },
  node: { type: Object as PropType<CardNode>, required: true },
  boxClass: { type: String, required: true },
});
const NO_CHILDREN: Disposable = { unmount: () => undefined };
const loaded = useLoadedView(
  props.shell,
  () => iconViewOf(props.node),
  () => ({ id: props.node.id, size: "icon" }),
);
const failed = shallowRef(false);
const box = ref<HTMLElement | null>(null);
let stop: (() => void) | undefined;
const unmount = () => {
  stop?.();
  stop = undefined;
};
watch(
  [box, () => props.node.id, () => loaded.value],
  ([el, id, view]) => {
    unmount();
    if (!el || !view || view === "loading" || view instanceof Error) return;
    const { store, registry } = props.shell.context;
    stop = mountCardView({
      host: {
        store,
        registry,
        dev: import.meta.env.DEV,
        ...(props.shell.views.onViewError ? { onViewError: props.shell.views.onViewError } : {}),
        mountLayout: () => NO_CHILDREN,
        mountChildIcons: () => NO_CHILDREN,
      },
      id,
      size: "icon",
      view,
      box: el,
      className: props.boxClass,
      onError: () => {
        failed.value = true;
      },
    });
  },
  { immediate: true, flush: "post" },
);
onScopeDispose(unmount);
</script>

<template>
  <span
    v-if="loaded && loaded !== 'loading' && !(loaded instanceof Error) && !failed"
    ref="box"
    class="contents"
  />
  <slot v-else />
</template>
