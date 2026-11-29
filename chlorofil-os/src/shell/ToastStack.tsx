import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { IconButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { toast as toastClass, toastAction, toastLevel, toastStack } from "@/shell-common/classes";
import { joinModals } from "@/shell-common/overlays";
import type { ShellStrings } from "@/shell-common/strings";
import type { ToastController, ToastView } from "@/shell-common/toastController";
import { toastRole } from "@/shell-common/toasts";
import { useControllerSnapshot } from "@/bindings/react";

/** `popover="manual"`, an attribute React's types do not list yet. */
const MANUAL_POPOVER: Readonly<Record<string, string>> = { popover: "manual" };

/**
 * The toast stack (spec 05-shell §5), drawn from the toasts' controller
 * (shell-common/toastController.ts): the store's notices, newest last, in a polite live region (an
 * error toast is `role="alert"`), each with its text, its action (`aria-disabled` while its tool
 * refuses, so an Undo whose change is no longer the newest is off) and Dismiss; hover and focus
 * pause its clear timer. A manual popover that joins the open modal dialog (`joinModals`,
 * decision 196), so a toast stays usable over it; its own wrapper keeps the moved stack out of
 * React's sibling bookkeeping.
 */
export function ToastStack({
  controller,
  strings,
}: {
  controller: ToastController;
  strings: ShellStrings;
}) {
  const { toasts } = useControllerSnapshot(controller);
  const stackRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const stack = stackRef.current;
    const root = stack?.getRootNode();
    if (!stack || !(root instanceof Document || root instanceof ShadowRoot)) return;
    return joinModals(stack, root);
  }, []);
  return (
    <div className="contents">
      <section
        ref={stackRef}
        {...MANUAL_POPOVER}
        aria-live="polite"
        aria-label={strings.notifications}
        data-toast-stack=""
        className={toastStack}
      >
        {toasts.map((toast) => (
          <Toast key={toast.notice.id} toast={toast} strings={strings} controller={controller} />
        ))}
      </section>
    </div>
  );
}

function Toast({
  toast: { notice, blocked },
  strings,
  controller,
}: {
  toast: ToastView;
  strings: ShellStrings;
  controller: ToastController;
}) {
  const hold = (reason: "hover" | "focus", held: boolean) => () =>
    controller.hold(notice.id, reason, held);
  return (
    <div
      data-chlorofil-toast={notice.id}
      data-level={notice.level}
      role={toastRole(notice.level)}
      onPointerEnter={hold("hover", true)}
      onPointerLeave={hold("hover", false)}
      onFocus={hold("focus", true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) controller.hold(notice.id, "focus", false);
      }}
      className={cn(toastClass, toastLevel[notice.level])}
    >
      <p className="min-w-0 flex-1 break-words py-0.5">{notice.text}</p>
      {notice.action ? (
        <button
          type="button"
          data-toast-action=""
          aria-disabled={blocked || undefined}
          onClick={() => controller.run(notice.id)}
          className={toastAction}
        >
          {notice.action.label}
        </button>
      ) : null}
      <IconButton
        icon={X}
        size="xs"
        label={strings.dismissNotice}
        onClick={() => controller.dismiss(notice.id)}
      />
    </div>
  );
}
