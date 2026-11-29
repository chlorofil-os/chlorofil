/**
 * The Solid shell's notices and inbox (spec 05-shell §5.1, §5.3), for `ToastStack.tsx`,
 * `InboxButton.tsx` and `InboxDialog.tsx`, as the React shell's: the toast stack joins the open
 * modal dialog while mounted (shell-common/overlays.ts `joinModals`, decision 196), a toast's focus
 * hold ends only when focus leaves it, and the inbox model and the bell's label and count are read
 * as Solid state. The rules are the toasts' and the inbox's controllers'.
 */
import { type Accessor, createMemo, onCleanup, onMount } from "solid-js";
import { useControllerSnapshot } from "@/bindings/solid";
import type { InboxState } from "@/core/notifications";
import type { InboxModel } from "@/shell-common/notifications";
import { joinModals } from "@/shell-common/overlays";
import { fill, type ShellStrings } from "@/shell-common/strings";
import type { ToastController } from "@/shell-common/toastController";

/**
 * Keeps the stack `el` gives in the newest open modal dialog (decision 196) while the component is
 * mounted; on cleanup a stack still moved into a dialog leaves it too.
 */
export function useJoinModals(el: () => HTMLElement | undefined): void {
  let stop: (() => void) | undefined;
  let stack: HTMLElement | undefined;
  onMount(() => {
    stack = el();
    const root = stack?.getRootNode();
    if (!stack || !(root instanceof Document || root instanceof ShadowRoot)) return;
    stop = joinModals(stack, root);
  });
  onCleanup(() => {
    stop?.();
    stack?.remove();
  });
}

/** The toast `id`'s hover and focus holds of its clear timer, as event attributes. */
export function toastHolds(controller: ToastController, id: string) {
  return {
    "on:pointerenter": () => controller.hold(id, "hover", true),
    "on:pointerleave": () => controller.hold(id, "hover", false),
    "on:focusin": () => controller.hold(id, "focus", true),
    "on:focusout": (event: FocusEvent) => {
      const toast = event.currentTarget as HTMLElement;
      if (!toast.contains(event.relatedTarget as Node | null)) controller.hold(id, "focus", false);
    },
  };
}

/** The inbox's state, set on every change of `model`. */
export function useInbox(model: InboxModel): Accessor<InboxState> {
  return useControllerSnapshot({ snapshot: model.get, subscribe: model.subscribe });
}

/** The bell: the unread count, its label (the count in it) and the badge's text. */
export interface Bell {
  readonly unread: Accessor<number>;
  readonly label: Accessor<string>;
  /** The badge's text; null without unread. */
  readonly count: Accessor<string | null>;
}

/** The bell of the inbox `state`. */
export function useBell(state: Accessor<InboxState>, strings: ShellStrings): Bell {
  const unread = createMemo(() => state().unread);
  return {
    unread,
    label: createMemo(() =>
      unread() > 0 ? fill(strings.inboxUnread, { n: unread() }) : strings.inboxButton,
    ),
    count: createMemo(() => (unread() > 0 ? (unread() > 99 ? "99+" : String(unread())) : null)),
  };
}
