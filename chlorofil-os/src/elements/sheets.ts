/**
 * The Web Components shell's notices and sheets (spec 05-shell §5), in vanilla DOM on
 * shell-common's rules: the toast stack and a card's History dialog. The sheets are native modal
 * `<dialog>`s in the shell's shadow root; keys inside them stop there, so the shell's key
 * controller never acts behind one.
 */
import {
  type CardId,
  type CommandRegistry,
  type Notice,
  selectNode,
  watch,
  type WorkspaceStore,
} from "@/core";
import { cn } from "@/lib/cn";
import {
  dialogBackdrop,
  fieldCheckbox,
  sheetPanel,
  sheetScroll,
  toast as toastClass,
  toastAction,
  toastLevel,
  toastStack as stackClass,
} from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { fill, localDateTime, refusalText, type ShellStrings } from "@/shell-common/strings";
import { toastRole } from "@/shell-common/toasts";
import type { ToastController } from "@/shell-common/toastController";
import { deepActiveElement, textButton } from "@/shell-common/dialog";
import {
  FOCUS_KEY_ATTR,
  h,
  iconButton,
  type IconResolver,
  keepFocus,
  reconcile,
  setAttrs,
} from "@/shell-common/dom";
import type { Part } from "./panel";

/** What the toasts and sheets work with. */
export interface SheetSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly iconResolver: IconResolver | undefined;
}

/**
 * The toast stack (spec 05-shell §5), drawn from the toasts' controller
 * (shell-common/toastController.ts): the store's notices, newest last, in a polite live region (an
 * error toast is `role="alert"`); each with its text, its action (disabled while its tool refuses)
 * and Dismiss; hover and focus pause its clear timer. A manual popover; the workspace has it join
 * the open modal dialog (`joinModals`, decision 196).
 */
export function toastStack(
  controller: ToastController,
  strings: ShellStrings,
  iconResolver: IconResolver | undefined,
): Part {
  const stack = h("section", {
    "aria-live": "polite",
    "aria-label": strings.notifications,
    "data-toast-stack": "",
    popover: "manual",
    class: stackClass,
  });
  const made = new Map<string, HTMLElement>();
  const actions = new Map<string, HTMLButtonElement>();
  const make = (notice: Notice) => {
    const el = h("div", {
      "data-chlorofil-toast": notice.id,
      "data-level": notice.level,
      role: toastRole(notice.level),
      class: cn(toastClass, toastLevel[notice.level]),
    });
    el.append(h("p", { class: "min-w-0 flex-1 break-words py-0.5" }, notice.text));
    if (notice.action) {
      const button = h(
        "button",
        { type: "button", "data-toast-action": "", class: toastAction },
        notice.action.label,
      );
      button.addEventListener("click", () => controller.run(notice.id));
      actions.set(notice.id, button);
      el.append(button);
    }
    const close = iconButton(
      {
        icon: "x",
        label: strings.dismissNotice,
        size: "xs",
        onClick: () => controller.dismiss(notice.id),
      },
      iconResolver,
    );
    el.append(close.element);
    const hold = (reason: "hover" | "focus", held: boolean) => () =>
      controller.hold(notice.id, reason, held);
    el.addEventListener("pointerenter", hold("hover", true));
    el.addEventListener("pointerleave", hold("hover", false));
    el.addEventListener("focusin", hold("focus", true));
    el.addEventListener("focusout", (event) => {
      if (!(event.relatedTarget instanceof Node && el.contains(event.relatedTarget))) {
        controller.hold(notice.id, "focus", false);
      }
    });
    return el;
  };
  const draw = () => {
    const { toasts } = controller.snapshot();
    const byId = new Map(toasts.map((toast) => [toast.notice.id, toast]));
    reconcile(
      stack,
      toasts.map((toast) => toast.notice.id),
      made,
      (id) => {
        const toast = byId.get(id);
        return toast ? make(toast.notice) : h("div");
      },
      (el) => actions.delete(el.getAttribute("data-chlorofil-toast") ?? ""),
    );
    for (const [id, button] of actions) {
      setAttrs(button, { "aria-disabled": byId.get(id)?.blocked ? "true" : null });
    }
  };
  draw();
  return { element: stack, dispose: controller.subscribe(draw) };
}

/** An open sheet: `whenClosed` listeners run once, as soon as it closes. */
export interface Sheet {
  readonly dialog: HTMLDialogElement;
  readonly close: () => void;
  readonly whenClosed: (listener: () => void) => void;
}

/**
 * A modal sheet: a native `<dialog>` titled `title` with a Close button (`footer` before it, at
 * the start of the row), appended to `host` and removed when it closes; Escape closes it. Keys
 * inside stop at the dialog. Focus returns to what had it. Also the notification sheets' frame
 * (elements/notifications.ts).
 */
export function openSheet(
  host: Element,
  title: string,
  closeLabel: string,
  body: HTMLElement,
  name: string,
  footer?: HTMLElement,
): Sheet {
  const heading = h("h2", { id: `chlorofil-${name}-title`, class: "text-lg font-semibold" }, title);
  const closeButton = textButton(closeLabel);
  const dialog = h(
    "dialog",
    {
      role: "dialog",
      "aria-labelledby": `chlorofil-${name}-title`,
      "data-sheet": name,
      class: cn(sheetPanel, "m-auto", dialogBackdrop),
    },
    heading,
    h("div", { class: sheetScroll, tabindex: 0 }, body),
    h(
      "div",
      { class: cn("flex items-center gap-4", footer ? "justify-between" : "justify-end") },
      footer,
      closeButton,
    ),
  );
  const restore = deepActiveElement();
  const listeners: (() => void)[] = [];
  let closed = false;
  const ended = () => {
    if (closed) return;
    closed = true;
    for (const listener of listeners) listener();
  };
  const close = () => {
    if (!dialog.open) return;
    const play = captureExit(dialog, true);
    dialog.close();
    play?.();
    ended();
  };
  closeButton.addEventListener("click", close);
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    close();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });
  dialog.addEventListener("close", () => {
    dialog.remove();
    if (restore instanceof HTMLElement && restore.isConnected) restore.focus();
    ended();
  });
  finishExits();
  host.append(dialog);
  dialog.showModal();
  closeButton.focus();
  return { dialog, close, whenClosed: (listener) => void listeners.push(listener) };
}

/**
 * The History dialog of card `cardId` (spec 07-commands §7.3, decision 162): who changed it, when
 * and what, newest first, from `workspace.card.history` (with the switch on, its subtree's
 * changes), drawn again after every change while open; Restore on an entry writes the version it
 * left back as a new, undoable version.
 */
export function openHistoryDialog(
  host: Element,
  { store, registry, strings }: SheetSources,
  cardId: CardId,
): Sheet {
  const title = selectNode(store.getState().tree, cardId)?.title ?? "";
  const box = h("input", { type: "checkbox", "data-history-subtree": "", class: fieldCheckbox });
  const error = h("p", { "aria-live": "polite", class: "text-sm text-destructive empty:hidden" });
  const list = h("ol", { class: "flex flex-col gap-2" });
  const body = h(
    "div",
    { class: "flex flex-col gap-4" },
    h(
      "label",
      { class: "flex items-center gap-2 text-sm text-foreground" },
      box,
      strings.historySubtree,
    ),
    error,
    list,
  );
  const sheet = openSheet(
    host,
    fill(strings.historyTitle, { title }),
    strings.close,
    body,
    "history",
  );
  let run = 0;
  const draw = () => {
    const mine = ++run;
    void loadHistory(registry, cardId, box.checked).then((entries) => {
      if (mine !== run || !sheet.dialog.isConnected) return;
      if (historyFailed(entries)) {
        error.textContent = refusalText(strings, entries);
        return;
      }
      if (entries.length === 0) {
        list.replaceChildren(
          h("li", { class: "text-sm italic text-muted-foreground" }, strings.historyEmpty),
        );
        return;
      }
      keepFocus(list, () =>
        list.replaceChildren(
          ...historyRows(registry, strings, cardId, entries).map((row) => {
            const restore = row.restorable
              ? h(
                  "button",
                  {
                    type: "button",
                    "data-history-restore": "",
                    [FOCUS_KEY_ATTR]: row.id,
                    class: toastAction,
                  },
                  strings.historyRestore,
                )
              : null;
            restore?.addEventListener("click", () => {
              void restoreVersion(registry, cardId, row.id).then((outcome) => {
                error.textContent = outcome === true ? "" : refusalText(strings, outcome);
              });
            });
            return h(
              "li",
              {
                "data-history-entry": row.id,
                class: "flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm",
              },
              h(
                "div",
                { class: "min-w-0 flex-1" },
                h(
                  "p",
                  { class: "text-xs text-muted-foreground" },
                  `${localDateTime(row.at)} · ${row.who}`,
                ),
                h("p", { class: "font-medium" }, row.what),
                row.fields ? h("p", { class: "text-xs text-muted-foreground" }, row.fields) : null,
              ),
              restore,
            );
          }),
        ),
      );
    });
  };
  draw();
  box.addEventListener("change", draw);
  const offStore = watch(store, (state) => state.tree, draw);
  sheet.dialog.addEventListener("close", offStore, { once: true });
  return sheet;
}
