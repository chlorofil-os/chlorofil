/**
 * The toast stack's controller (spec 05-shell §5, 06-persistence-sync §7, plan decisions 222, 229),
 * for every shell: the store's notices, newest last, each with whether its action is blocked (its
 * tool refuses now, so an Undo whose change is no longer the newest is off); the clear timers
 * (shell-common/toasts.ts `createToastTimers`: 5s, paused while a toast is hovered or holds focus)
 * and the one-shot sync notices (`watchSyncNotices`) while started. Whether an action is blocked
 * is re-read after every store change, every finished registry call (the audit entry an Undo
 * checks is recorded after the call's store change) and every tool list change. A shell renders
 * the toasts and forwards hover, focus and clicks.
 */
import type { Notice, NoticeLevel } from "@/core";
import { type Controller, createController, type ShellContext } from "./controller";
import {
  actionBlocked,
  createToastTimers,
  dismiss,
  notify,
  runAction,
  selectNotices,
  type ToastTimers,
  watchSyncNotices,
} from "./toasts";

/** A toast as the stack shows it. */
export interface ToastView {
  readonly notice: Notice;
  /** Its action cannot run now: the button is `aria-disabled`. */
  readonly blocked: boolean;
}

export interface ToastSnapshot {
  readonly toasts: readonly ToastView[];
}

export interface ToastController extends Controller<ToastSnapshot> {
  /** Pauses (`held`) or resumes toast `id`'s clear timer for one `reason`. */
  readonly hold: (id: string, reason: "hover" | "focus", held: boolean) => void;
  /** Runs toast `id`'s action unless it is blocked, then dismisses the toast. */
  readonly run: (id: string) => void;
  /** `ui.notify.dismiss` of toast `id`. */
  readonly dismiss: (id: string) => void;
  /** A notice from the shell (`ui.notify`, caller `ui`, in a microtask). */
  readonly notify: (
    level: NoticeLevel,
    text: string,
    action?: { label: string; tool: string; args: Record<string, string> },
  ) => void;
}

const NO_TOASTS: ToastSnapshot = { toasts: [] };

export function createToastController(shell: ShellContext): ToastController {
  const { store, registry, config } = shell;
  let timers: ToastTimers | null = null;

  const read = (current: ToastSnapshot): ToastSnapshot => {
    const notices = selectNotices(store.getState());
    const toasts = notices.map((notice) => ({ notice, blocked: actionBlocked(registry, notice) }));
    const same =
      toasts.length === current.toasts.length &&
      toasts.every((toast, i) => {
        const prev = current.toasts[i];
        return toast.notice === prev?.notice && toast.blocked === prev.blocked;
      });
    return same ? current : { toasts };
  };

  const { controller, state } = createController<ToastSnapshot>(read(NO_TOASTS), () => {
    const refresh = () => state.update(read);
    refresh();
    const made = createToastTimers(store, registry);
    timers = made;
    return [
      store.subscribe(refresh),
      registry.onToolCalled(refresh),
      registry.onListChanged(refresh),
      () => {
        made.dispose();
        if (timers === made) timers = null;
      },
      watchSyncNotices(store, registry, config.strings),
    ];
  });

  return {
    ...controller,
    hold: (id, reason, held) => timers?.hold(id, reason, held),
    run: (id) => {
      const notice = selectNotices(store.getState()).find((n) => n.id === id);
      if (notice && !actionBlocked(registry, notice)) runAction(registry, notice);
    },
    dismiss: (id) => dismiss(registry, id),
    notify: (level, text, action) => notify(registry, level, text, action),
  };
}
