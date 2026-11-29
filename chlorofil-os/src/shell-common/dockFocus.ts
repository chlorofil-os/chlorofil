/**
 * Keyboard focus around the dock (spec 05-shell §1.4), for every shell: into the dock when the user
 * switches to it, and to a card's tile on the stage after it was undocked.
 */
import { type CardId, type CommandRegistry, DOCK_ATTR, isPlainObject } from "@/core";

/**
 * On the element of a docked card's view that takes keyboard focus when the user switches to the
 * dock (spec 05-shell §1.4), e.g. the assistant's composer; without one the dock's H2 takes it.
 */
export const DOCK_FOCUS_ATTR = "data-dock-focus";

/** How long a lazy view has to mount its `DOCK_FOCUS_ATTR` element. */
const VIEW_WAIT_MS = 3000;

/**
 * Keyboard focus into the dock (spec 05-shell §1.4): its H2 first, then the view's
 * `DOCK_FOCUS_ATTR` element once it is there (a lazy view mounts later), and again on the element
 * of a view that mounted anew and took the focused one out of the document (React's StrictMode
 * runs a mount's effects twice in dev, possibly frames after the first mount), for
 * `VIEW_WAIT_MS`, as long as focus has not moved on: off the element put in focus, or off a
 * `DOCK_FOCUS_ATTR` element still in the document. Starts two frames later, after the opener's
 * own focus handling (a switcher or panel row puts focus on the stage H1 in the next frame). Never
 * while a modal dialog is open. `root`: the document, or a shell's shadow root; `id`: the docked
 * card whose dock takes it, in a shell with two slots (decision 239), else the first dock.
 */
export function focusDock(root: Document | ShadowRoot = document, id?: CardId): void {
  const end = performance.now() + VIEW_WAIT_MS;
  let heading: HTMLElement | null = null;
  let held: HTMLElement | null = null;
  const step = () => {
    if (document.querySelector('[aria-modal="true"]')) return;
    const dock = root.querySelector<HTMLElement>(
      id === undefined ? `[${DOCK_ATTR}]` : `[${DOCK_ATTR}="${CSS.escape(id)}"]`,
    );
    if (!dock) return;
    const target = dock.querySelector<HTMLElement>(`[${DOCK_FOCUS_ATTR}]:not(:disabled)`);
    const active = root.activeElement;
    const nowhere = active === null || active === document.body;
    const free = !held || active === held || (nowhere && (held === heading || !held.isConnected));
    if (!free) return;
    if (target && active !== target) {
      target.focus();
      held = target;
    } else if (!target && !held) {
      heading = dock.querySelector<HTMLElement>("h2");
      heading?.focus({ preventScroll: true });
      held = heading;
    }
    if (performance.now() < end) requestAnimationFrame(step);
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}

/**
 * Keyboard focus to a card's tile on the stage, e.g. after it was undocked (spec 05-shell §1.4), as
 * soon as the stage has rendered it (a few frames at most), after the stage's own focus handling
 * of the zoom. `find` is the shell's lookup of the tile in its own markup.
 */
export function focusStageTile(find: () => HTMLElement | null): void {
  let frames = 5;
  const step = () => {
    const tile = find();
    if (tile) tile.focus();
    else if (--frames > 0) requestAnimationFrame(step);
  };
  requestAnimationFrame(() => requestAnimationFrame(step));
}

/** The card's id from a `ui.card.undock` or docked `workspace.nav.*` result. */
function undockedId(content: unknown): string | undefined {
  return isPlainObject(content) && typeof content["id"] === "string" ? content["id"] : undefined;
}

/**
 * Keyboard focus around the dock after a `ui` call: opening the docked card
 * (`workspace.nav.focus` / `workspace.nav.sibling` answering `docked`) and `ui.assistant.open`
 * run `intoDock`; `ui.card.undock` (button, menu, palette) runs `toTile` with the card, whose tile
 * is now on its parent on the stage. Returns the stop.
 */
export function watchDockFocus(
  registry: CommandRegistry,
  intoDock: (id?: CardId) => void,
  toTile: (id: CardId) => void,
): () => void {
  return registry.onToolCalled(({ detail, result }) => {
    if (detail.caller !== "ui" || detail.isError) return;
    const content = result.structuredContent;
    if (detail.tool === "ui.assistant.open") intoDock(undockedId(content));
    else if (detail.tool === "workspace.nav.focus" || detail.tool === "workspace.nav.sibling") {
      if (isPlainObject(content) && content["docked"] === true) intoDock(undockedId(content));
    } else if (detail.tool === "ui.card.undock") {
      const id = undockedId(content);
      if (id !== undefined) toTile(id);
    }
  });
}
