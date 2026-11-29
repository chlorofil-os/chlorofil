/**
 * The Vue shell's notices and inbox (spec 05-shell §5.1, §5.3), for `ToastStack.vue`,
 * `InboxButton.vue` and `InboxDialog.vue`, as the React shell's: the toast stack joins the open
 * modal dialog while mounted (shell-common/overlays.ts `joinModals`, decision 196), a toast's focus
 * hold ends only when focus leaves it, and the inbox model and the bell's label and count are read
 * as Vue state. The rules are the toasts' and the inbox's controllers'.
 */
import { computed, type ComputedRef, onBeforeUnmount, onMounted, type Ref } from "vue";
import { useControllerSnapshot } from "@/bindings/vue";
import type { InboxState } from "@/core/notifications";
import type { InboxModel } from "@/shell-common/notifications";
import { joinModals } from "@/shell-common/overlays";
import { fill, type ShellStrings } from "@/shell-common/strings";
import type { ToastController } from "@/shell-common/toastController";

/**
 * Keeps the stack `el` in the newest open modal dialog (decision 196) while the component is
 * mounted.
 */
export function useJoinModals(el: Readonly<Ref<HTMLElement | null>>): void {
  let stop: (() => void) | undefined;
  onMounted(() => {
    const stack = el.value;
    const root = stack?.getRootNode();
    if (!stack || !(root instanceof Document || root instanceof ShadowRoot)) return;
    stop = joinModals(stack, root);
  });
  onBeforeUnmount(() => {
    stop?.();
    stop = undefined;
  });
}

/** The toast `id`'s hover and focus holds of its clear timer, as `v-on` listeners. */
export function toastHolds(controller: ToastController, id: string) {
  return {
    pointerenter: () => controller.hold(id, "hover", true),
    pointerleave: () => controller.hold(id, "hover", false),
    focusin: () => controller.hold(id, "focus", true),
    focusout: (event: FocusEvent) => {
      const toast = event.currentTarget as HTMLElement;
      if (!toast.contains(event.relatedTarget as Node | null)) controller.hold(id, "focus", false);
    },
  };
}

/** The inbox's state, set on every change of `model` until the scope ends. */
export function useInbox(model: InboxModel): Readonly<Ref<InboxState>> {
  return useControllerSnapshot({ snapshot: model.get, subscribe: model.subscribe });
}

/**
 * The bell: the unread count, its label (the count in it) and the badge's text; null without
 * unread.
 */
export function useBell(
  state: Readonly<Ref<InboxState>>,
  strings: ShellStrings,
): {
  readonly unread: ComputedRef<number>;
  readonly label: ComputedRef<string>;
  readonly count: ComputedRef<string | null>;
} {
  const unread = computed(() => state.value.unread);
  return {
    unread,
    label: computed(() =>
      unread.value > 0 ? fill(strings.inboxUnread, { n: unread.value }) : strings.inboxButton,
    ),
    count: computed(() =>
      unread.value > 0 ? (unread.value > 99 ? "99+" : String(unread.value)) : null,
    ),
  };
}
