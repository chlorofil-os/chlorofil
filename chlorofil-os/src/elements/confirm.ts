/**
 * The command registry's confirmation dialog in the Web Components shell (spec 07-commands §4), the
 * confirm handler of a booted workspace: what an assistant turn or an app card asks to run (and
 * an app card's `ui/open-link`, spec 02-card-types §5.2) waits for it. Wording from
 * shell-common/confirm.ts, as the React shell's: tool title, caller, target card and, behind a
 * "Details" disclosure, the arguments as JSON (strings cut at 200 characters, "Show all"). A native
 * modal `<dialog>`; Cancel is the default button, and closing it any other way declines. The queue
 * (one at a time, a newer request declines the open one) is the dialog queue's controller's
 * (shell-common/dialogController.ts); this draws its open request.
 */
import { type ConfirmAnswer, type ConfirmRequest, selectNode, type WorkspaceStore } from "@/core";
import { cn } from "@/lib/cn";
import { dialogPanel, dialogPlacement, focusRing, scrollArea } from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { confirmText } from "@/shell-common/confirm";
import type { DrawnDialog } from "@/shell-common/dialogController";
import { numberShown, type ShellConfig } from "@/shell-common/strings";
import { deepActiveElement, textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";

/**
 * Opens the dialog of `request` in `host` (the shell's frame); Cancel, Allow, Escape and the
 * dialog's cancel call `answer`, which the dialog queue's controller takes, closing the dialog
 * through `close`.
 */
export function openToolConfirm(
  host: Element,
  store: WorkspaceStore,
  config: ShellConfig,
  request: ConfirmRequest,
  answer: (yes: ConfirmAnswer) => void,
): DrawnDialog {
  const showNumber = (id: string) => {
    const node = selectNode(store.getState().tree, id);
    return !!node && numberShown(config, node);
  };
  const { strings } = config;
  const text = confirmText(strings, request, showNumber);
  const restore = deepActiveElement();
  const cancel = textButton(strings.cancel);
  const allow = textButton(strings.allow, "primary", { "data-confirm-answer": "once" });
  const allowSession = textButton(strings.allowSession, "secondary", {
    "data-confirm-answer": "session",
  });
  const allowAlways = textButton(strings.allowAlways, "secondary", {
    "data-confirm-answer": "always",
  });
  const pre = h("pre", {
    class: cn(
      "mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground",
      scrollArea,
    ),
  });
  pre.textContent = text.short;
  const details = h(
    "details",
    { class: "mt-3" },
    h(
      "summary",
      {
        class: cn(
          "w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground",
          focusRing,
        ),
      },
      strings.confirmDetails,
    ),
    pre,
  );
  if (text.full !== text.short) {
    let all = false;
    const toggle = h(
      "button",
      {
        type: "button",
        class: cn("mt-1 rounded-sm text-xs text-primary hover:underline", focusRing),
      },
      strings.showAll,
    );
    toggle.addEventListener("click", () => {
      all = !all;
      pre.textContent = all ? text.full : text.short;
      toggle.textContent = all ? strings.showLess : strings.showAll;
    });
    details.append(toggle);
  }
  const dialog = h(
    "dialog",
    {
      role: "dialog",
      "aria-labelledby": "chlorofil-confirm-title",
      "aria-describedby": "chlorofil-confirm-message",
      "aria-modal": "true",
      "data-tool-confirm": "",
      class: cn(dialogPanel, dialogPlacement.center),
    },
    h("h2", { id: "chlorofil-confirm-title", class: "text-lg font-semibold" }, text.title),
    h(
      "p",
      { id: "chlorofil-confirm-message", class: "mt-2 text-sm text-muted-foreground" },
      text.message,
    ),
    details,
    h(
      "div",
      { class: "mt-6 flex flex-wrap justify-end gap-2" },
      cancel,
      allow,
      ...(request.remember ? [allowSession, allowAlways] : []),
    ),
  );
  const listeners: (() => void)[] = [];
  let done = false;
  const close = () => {
    if (done) return;
    done = true;
    const play = captureExit(dialog, true);
    if (dialog.open) dialog.close();
    dialog.remove();
    play?.();
    if (restore instanceof HTMLElement && restore.isConnected) restore.focus();
    for (const listener of listeners) listener();
  };
  cancel.addEventListener("click", () => answer(false));
  allow.addEventListener("click", () => answer(true));
  allowSession.addEventListener("click", () => answer("session"));
  allowAlways.addEventListener("click", () => answer("always"));
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    answer(false);
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    answer(false);
  });
  finishExits();
  host.append(dialog);
  dialog.showModal();
  cancel.focus();
  return { close, whenClosed: (listener) => void listeners.push(listener) };
}
