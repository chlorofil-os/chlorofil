/**
 * The Web Components shell's notices and sheets (spec 05-shell §5), in vanilla DOM on
 * shell-common's rules: the toast stack and a card's History dialog. The sheets are native modal
 * `<dialog>`s in the shell's shadow root; keys inside them stop there, so the shell's key
 * controller never acts behind one.
 */
import type { CardId, Notice } from "@/core";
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
import type { ShellContext } from "@/shell-common/controller";
import { createHistoryController, type HistorySnapshot } from "@/shell-common/historyController";
import { localDateTime, type ShellStrings } from "@/shell-common/strings";
import { toastRole } from "@/shell-common/toasts";
import type { ToastController } from "@/shell-common/toastController";
import { type Modal, showDialog, textButton } from "@/shell-common/dialog";
import {
  FOCUS_KEY_ATTR,
  h,
  iconButton,
  type IconResolver,
  keepFocus,
  reconcile,
  setAttrs,
} from "@/shell-common/dom";
import { drawController, showText } from "./drawController";
import type { Part } from "./panel";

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
): Modal {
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
  const sheet = showDialog(host, dialog, closeButton, () => sheet.close());
  closeButton.addEventListener("click", sheet.close);
  dialog.addEventListener("cancel", sheet.close);
  return sheet;
}

/**
 * The History dialog of card `cardId` (spec 07-commands §7.3, decision 162; historyController.ts):
 * who changed it, when and what, newest first, the subtree switch and Restore on an entry.
 */
export function openHistoryDialog(host: Element, context: ShellContext, cardId: CardId): Modal {
  const { strings } = context.config;
  const history = createHistoryController(context, cardId);
  const box = h("input", { type: "checkbox", "data-history-subtree": "", class: fieldCheckbox });
  box.addEventListener("change", () => history.setSubtree(box.checked));
  const error = h("p", { "aria-live": "polite", class: "text-sm text-destructive empty:hidden" });
  const list = h("ol", { class: "flex flex-col gap-2" });
  const entry = (row: HistorySnapshot["rows"][number]) => {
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
    restore?.addEventListener("click", () => history.restore(row.id));
    return h(
      "li",
      {
        "data-history-entry": row.id,
        class: "flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm",
      },
      h(
        "div",
        { class: "min-w-0 flex-1" },
        h("p", { class: "text-xs text-muted-foreground" }, `${localDateTime(row.at)} · ${row.who}`),
        h("p", { class: "font-medium" }, row.what),
        row.fields ? h("p", { class: "text-xs text-muted-foreground" }, row.fields) : null,
      ),
      restore,
    );
  };
  let shown: HistorySnapshot["rows"] | undefined;
  const draw = (view: HistorySnapshot) => {
    showText(error, view.error);
    if (view.rows === shown) return;
    shown = view.rows;
    const none = h("li", { class: "text-sm italic text-muted-foreground" }, strings.historyEmpty);
    keepFocus(list, () =>
      list.replaceChildren(...(view.empty ? [none] : view.rows.map((row) => entry(row)))),
    );
  };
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
  const sheet = openSheet(host, history.snapshot().title, strings.close, body, "history");
  sheet.whenClosed(drawController(history, draw));
  return sheet;
}
