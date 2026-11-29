/**
 * Revealing a card just added (spec 05-shell §4.2): which `ui` calls add a card that takes focus
 * like Plus's, and the card a rename may be asked for before its title is on screen.
 * Framework-free; each shell moves focus in its own DOM.
 */
import { type CardId, selectParent, type WorkspaceState } from "@/core";

/** Tools whose `ui` call adds a card that takes focus like Plus's (spec 05-shell §4.2). */
export const ADDING_TOOLS: ReadonlySet<string> = new Set([
  "workspace.card.create",
  "workspace.template.use",
]);

/**
 * The card a `ui` create or template use just added, until the next frame reveals it (spec 05-shell
 * §4.2): `rename` when a `ui.card.beginRename` for it arrived before its title was on screen
 * (`ctx.addChild` with `rename`, spec 03-views §1; accepted only for a child of the stage card,
 * whose tile is expected).
 */
export interface NewCard {
  readonly id: CardId;
  rename: boolean;
}

/** `added` when it is card `id` and a child of the stage card, else undefined. */
export function pendingNewCard(
  state: WorkspaceState,
  added: NewCard | null,
  id: CardId,
): NewCard | undefined {
  return added?.id === id && selectParent(state.tree, id)?.id === state.ui.focusId
    ? added
    : undefined;
}

/**
 * The leaf a `workspace.nav.focus` result asks the shell to reveal (spec 05-shell §2.10, decision
 * 156): its parent is on the stage; the shell scrolls the leaf's row into view and focuses it.
 */
export function revealOf(result: { readonly structuredContent?: unknown }): CardId | undefined {
  const content = result.structuredContent;
  if (typeof content !== "object" || content === null) return undefined;
  const reveal = (content as { readonly reveal?: unknown }).reveal;
  return typeof reveal === "string" ? reveal : undefined;
}

/** The selector of a layout item's frame (spec 03-views §3): what a reveal focuses. */
export function layoutItemSelector(id: CardId): string {
  return `[data-layout-item="${CSS.escape(id)}"]`;
}

/**
 * Scrolls the layout item of `id` into view and focuses it (spec 05-shell §2.10), searching `roots`
 * (the document, or the stage's shadow root) once the stage has rendered: two frames on, then each
 * frame for up to 20 frames until it is there. Returns the cancel.
 */
export function revealItem(roots: () => readonly ParentNode[], id: CardId): () => void {
  let frame = 0;
  let tries = 0;
  const attempt = () => {
    const item = roots()
      .map((root) => root.querySelector<HTMLElement>(layoutItemSelector(id)))
      .find((el) => el !== null);
    if (item) {
      item.scrollIntoView({ block: "nearest" });
      item.focus({ preventScroll: true });
      return;
    }
    tries += 1;
    if (tries < 20) frame = requestAnimationFrame(attempt);
  };
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(attempt);
  });
  return () => cancelAnimationFrame(frame);
}
