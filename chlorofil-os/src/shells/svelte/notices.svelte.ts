/**
 * The Svelte shell's notices and inbox (spec 05-shell §5.1, §5.3), for `ToastStack.svelte`,
 * `InboxButton.svelte` and `InboxDialog.svelte`, as the React shell's: the toast stack joins the
 * open modal dialog while mounted (shell-common/overlays.ts `joinModals`, decision 196), a toast's
 * focus hold ends only when focus leaves it, and the inbox model and the bell's label and count
 * are read as Svelte state. The rules are the toasts' and the inbox's controllers'.
 */
import { onMount } from "svelte";
import { controllerState } from "@/bindings/svelte";
import type { InboxState } from "@/core/notifications";
import type { InboxModel } from "@/shell-common/notifications";
import { joinModals } from "@/shell-common/overlays";
import { fill, type ShellStrings } from "@/shell-common/strings";
import type { ToastController } from "@/shell-common/toastController";
import type { Current } from "./reactive.svelte";

/**
 * Keeps the stack `el` gives in the newest open modal dialog (decision 196) while the component is
 * mounted; on destroy a stack still moved into a dialog leaves it too.
 */
export function useJoinModals(el: () => HTMLElement | undefined): void {
  onMount(() => {
    const stack = el();
    const root = stack?.getRootNode();
    if (!stack || !(root instanceof Document || root instanceof ShadowRoot)) return;
    const stop = joinModals(stack, root);
    return () => {
      stop();
      stack.remove();
    };
  });
}

/** The toast `id`'s hover and focus holds of its clear timer, as event attributes. */
export function toastHolds(controller: ToastController, id: string) {
  return {
    onpointerenter: () => controller.hold(id, "hover", true),
    onpointerleave: () => controller.hold(id, "hover", false),
    onfocusin: () => controller.hold(id, "focus", true),
    onfocusout: (event: FocusEvent) => {
      const toast = event.currentTarget as HTMLElement;
      if (!toast.contains(event.relatedTarget as Node | null)) controller.hold(id, "focus", false);
    },
  };
}

/** The inbox's state, set on every change of `model`. */
export function useInbox(model: InboxModel): Current<InboxState> {
  return controllerState({ snapshot: model.get, subscribe: model.subscribe });
}

/** The bell: the unread count, its label (the count in it) and the badge's text. */
export interface Bell {
  readonly unread: number;
  readonly label: string;
  /** The badge's text; null without unread. */
  readonly count: string | null;
}

/** The bell of the inbox `state`. */
export function useBell(state: Current<InboxState>, strings: ShellStrings): Bell {
  const unread = $derived(state.current.unread);
  return {
    get unread() {
      return unread;
    },
    get label() {
      return unread > 0 ? fill(strings.inboxUnread, { n: unread }) : strings.inboxButton;
    },
    get count() {
      return unread > 0 ? (unread > 99 ? "99+" : String(unread)) : null;
    },
  };
}
