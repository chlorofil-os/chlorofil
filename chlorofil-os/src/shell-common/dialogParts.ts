/** Small parts the native shells' dialogs share. */
import { type CardNode, type ConfirmRequest, selectNode, selectTrashItems } from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "./classes";
import { type ConfirmText, confirmText } from "./confirm";
import type { ShellContext } from "./controller";
import { numberShown } from "./strings";

/** A text button's classes (DS §2.9). */
export function textButton(variant: keyof typeof buttonVariant = "secondary", extra?: string) {
  return cn(buttonBase, buttonVariant[variant], extra);
}

/**
 * The registry confirmation's wording (spec 07-commands §4): the target card's number only where
 * the shell shows it.
 */
export function toolConfirmText(
  { store, config }: Pick<ShellContext, "store" | "config">,
  request: ConfirmRequest,
): ConfirmText {
  return confirmText(config.strings, request, (id) => {
    const node = selectNode(store.getState().tree, id);
    return !!node && numberShown(config, node);
  });
}

/** What the Empty trash confirmation counts: the bin items and the links they leave broken. */
export function trashCounts(tree: CardNode): { readonly n: number; readonly links: number } {
  const items = selectTrashItems(tree);
  return { n: items.length, links: items.reduce((sum, item) => sum + item.refs, 0) };
}

/**
 * A key per request object (a new number for each new one), so a dialog or menu mounts afresh per
 * request.
 */
export function requestKeys(): (request: object) => number {
  const keys = new WeakMap<object, number>();
  let last = 0;
  return (request) => {
    let key = keys.get(request);
    if (key === undefined) {
      last += 1;
      key = last;
      keys.set(request, key);
    }
    return key;
  };
}
