/**
 * The toast stack (spec 05-shell §5.1), drawn from the toasts' controller
 * (shell-common/toastController.ts) as the React shell's `ToastStack`: the store's notices, newest
 * last, in a polite live region (an `error` toast is `role="alert"`), each with its text, its
 * action (`aria-disabled` while its tool refuses, so an Undo whose change is no longer the newest
 * is off) and Dismiss; hover and focus pause its clear timer. A manual popover that joins the open
 * modal dialog (decision 196), so a toast stays usable over it; its own wrapper keeps the moved
 * stack out of Solid's sibling bookkeeping.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { useControllerSnapshot } from "@/bindings/solid";
import { cn } from "@/lib/cn";
import { toast as toastClass, toastAction, toastLevel, toastStack } from "@/shell-common/classes";
import { toastRole } from "@/shell-common/toasts";
import { KeyedFor } from "./dom";
import { toastHolds, useJoinModals } from "./notices";
import type { SolidShell } from "./shell";
import { IconButton } from "./IconButton";

export function ToastStack(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const controller = shell.toasts;
  const { strings } = shell.context.config;
  const snapshot = useControllerSnapshot(controller);
  let stack: HTMLElement | undefined;
  useJoinModals(() => stack);

  return (
    <div class="contents">
      <section
        ref={stack}
        popover="manual"
        aria-live="polite"
        aria-label={strings.notifications}
        data-toast-stack=""
        class={toastStack}
      >
        <KeyedFor each={snapshot().toasts} by={(item) => item.notice.id}>
          {(item) => (
            <div
              data-chlorofil-toast={item().notice.id}
              data-level={item().notice.level}
              role={toastRole(item().notice.level)}
              class={cn(toastClass, toastLevel[item().notice.level])}
              {...toastHolds(controller, item().notice.id)}
            >
              <p class="min-w-0 flex-1 break-words py-0.5">{item().notice.text}</p>
              <Show when={item().notice.action}>
                {(action) => (
                  <button
                    type="button"
                    data-toast-action=""
                    aria-disabled={item().blocked || undefined}
                    class={toastAction}
                    on:click={() => controller.run(item().notice.id)}
                  >
                    {action().label}
                  </button>
                )}
              </Show>
              <IconButton
                icon="x"
                size="xs"
                label={strings.dismissNotice}
                resolver={shell.iconResolver}
                onPress={() => controller.dismiss(item().notice.id)}
              />
            </div>
          )}
        </KeyedFor>
      </section>
    </div>
  );
}
