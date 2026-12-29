/**
 * Shell key controller (spec 05-shell §2.4 rule 4): the shell's only `keydown` listener, on
 * `window`, bubble phase. Card views, editors, menus and modals see a key first and claim it with
 * `preventDefault()`; this controller acts only on what nobody claimed, and only through the
 * command registry.
 */
import type { CommandRegistry } from "../commandTypes";
import type { JsonObject } from "../jsonSchema";
import { type CardId, liveChildren, type WorkspaceState } from "../model";
import type { Refusal } from "../refusal";
import { selectParent } from "../selectors";
import { CARD_ATTR, DOCK_ATTR, SIZE_ATTR } from "../view";

export type ShortcutGroup = "navigation" | "editing" | "panels";

/** A binding's name: its label key in `ShellStrings.shortcutLabels`. */
export type ShortcutName =
  | "togglePanel"
  | "switcher"
  | "clearSelection"
  | "closePanel"
  | "zoomOut"
  | "parent"
  | "previousSibling"
  | "nextSibling"
  | "back"
  | "forward"
  | "undo"
  | "redo"
  | "duplicate"
  | "moveBefore"
  | "moveAfter"
  | "shortcuts";

export interface KeyBinding {
  /** The shortcut list's row: its label and group. */
  readonly name: ShortcutName;
  readonly group: ShortcutGroup;
  /** `KeyboardEvent.key`, compared case-insensitively. */
  readonly key?: string;
  /**
   * `KeyboardEvent.code`: punctuation is matched by position, so macOS Option characters and non-US
   * layouts still match.
   */
  readonly code?: string;
  /** Ctrl/Cmd: Cmd on macOS and iOS, Ctrl elsewhere. */
  readonly mod?: true;
  readonly alt?: true;
  readonly shift?: true;
  /** Also acts when the key comes from an editable target. */
  readonly global?: true;
  /**
   * A single printable character (`?`): acts only while single-key shortcuts are on (WCAG 2.1.4).
   */
  readonly singleKey?: true;
  readonly tool: string;
  readonly args?: JsonObject;
  /** Guard; the first binding for a key whose `when` passes (or has none) wins. */
  readonly when?: (context: KeyContext) => boolean;
  /**
   * A `canCall` refusal the user must hear about: the key is consumed and the tool called anyway,
   * so its refusal reaches the shell as a result (undo's "Changed since").
   */
  readonly reportRefusal?: (refusal: Refusal) => boolean;
  /** A `canCall` refusal that consumes the key without a call. */
  readonly swallow?: (refusal: Refusal) => boolean;
  /**
   * A tile key: acts only while keyboard focus is on or inside a tile (not the stage), with the
   * arguments built for that tile's card; undefined = no action, null = the key is consumed without
   * a call (its control is off for the card's type).
   */
  readonly tile?: (cardId: CardId, state: WorkspaceState) => JsonObject | null | undefined;
}

/** `workspace.card.move` one place along the card's siblings, if there is one. */
function stepArgs(state: WorkspaceState, cardId: CardId, offset: number): JsonObject | undefined {
  const parent = selectParent(state.tree, cardId);
  if (!parent) return undefined;
  const live = liveChildren(parent);
  const index = live.findIndex((c) => c.id === cardId) + offset;
  return index < 0 || index >= live.length ? undefined : { cardId, newParentId: parent.id, index };
}

/** A reorder refusal the user hears: the card or its parent is locked in place. */
const reorderRefused = (refusal: Refusal) =>
  refusal.code === "notMovable" || refusal.code === "childrenLocked";

/** What a binding's guard may ask about the shell. */
export interface KeyContext {
  /** The navigation panel is an open or peeking overlay. */
  readonly panelFloating: boolean;
  /** The key comes from inside the dock: it never moves the stage. */
  readonly inDock: boolean;
  /** Cards are multi-selected: Escape clears them first. */
  readonly selecting: boolean;
}

/**
 * The keymap is data; the shortcuts card lists it by `name` and `group`, so the list cannot drift
 * from it (spec 05-shell §6.2). Modifiers must match exactly: Alt+↑ is not ↑. Escape clears a
 * multi-selection first, then closes the overlay panel, then zooms out. Undo and redo run outside
 * editable targets only; inside them the browser's own text undo and redo run. A card that may not
 * be copied still consumes Ctrl/Cmd+D, so the browser's bookmark dialog never opens from a tile.
 */
export const KEYMAP: readonly KeyBinding[] = [
  {
    name: "togglePanel",
    group: "panels",
    code: "Backslash",
    mod: true,
    global: true,
    tool: "ui.panel.toggle",
  },
  {
    name: "switcher",
    group: "navigation",
    key: "k",
    mod: true,
    global: true,
    tool: "ui.switcher.open",
  },
  {
    name: "shortcuts",
    group: "panels",
    code: "Slash",
    mod: true,
    global: true,
    tool: "ui.shortcuts.open",
  },
  {
    name: "shortcuts",
    group: "panels",
    key: "?",
    shift: true,
    singleKey: true,
    tool: "ui.shortcuts.open",
  },
  {
    name: "clearSelection",
    group: "navigation",
    key: "Escape",
    tool: "ui.selection.clear",
    when: (context) => context.selecting,
  },
  {
    name: "closePanel",
    group: "panels",
    key: "Escape",
    tool: "ui.panel.toggle",
    args: { open: false },
    when: (context) => context.panelFloating,
  },
  {
    name: "zoomOut",
    group: "navigation",
    key: "Escape",
    tool: "workspace.nav.zoomOut",
    when: (context) => !context.inDock,
  },
  {
    name: "parent",
    group: "navigation",
    key: "ArrowUp",
    alt: true,
    tool: "workspace.nav.zoomOut",
    when: (context) => !context.inDock,
  },
  {
    name: "previousSibling",
    group: "navigation",
    code: "Comma",
    alt: true,
    tool: "workspace.nav.sibling",
    args: { offset: -1 },
  },
  {
    name: "nextSibling",
    group: "navigation",
    code: "Period",
    alt: true,
    tool: "workspace.nav.sibling",
    args: { offset: 1 },
  },
  { name: "back", group: "navigation", code: "BracketLeft", mod: true, tool: "workspace.nav.back" },
  {
    name: "forward",
    group: "navigation",
    code: "BracketRight",
    mod: true,
    tool: "workspace.nav.forward",
  },
  {
    name: "undo",
    group: "editing",
    key: "z",
    mod: true,
    tool: "workspace.undo",
    reportRefusal: (refusal) => refusal.code === "changedSince",
  },
  {
    name: "redo",
    group: "editing",
    key: "z",
    mod: true,
    shift: true,
    tool: "workspace.redo",
    reportRefusal: (refusal) => refusal.code === "changedSince",
  },
  {
    name: "duplicate",
    group: "editing",
    key: "d",
    mod: true,
    tool: "workspace.card.copy",
    tile: (cardId) => ({ cardId }),
    swallow: (refusal) => refusal.code === "notCopyable",
  },
  {
    name: "moveBefore",
    group: "editing",
    key: "ArrowLeft",
    alt: true,
    shift: true,
    tool: "workspace.card.move",
    tile: (cardId, state) => stepArgs(state, cardId, -1),
    reportRefusal: reorderRefused,
  },
  {
    name: "moveAfter",
    group: "editing",
    key: "ArrowRight",
    alt: true,
    shift: true,
    tool: "workspace.card.move",
    tile: (cardId, state) => stepArgs(state, cardId, 1),
    reportRefusal: reorderRefused,
  },
];

/**
 * macOS and iOS, where "Ctrl/Cmd" is Cmd. Client Hints ("macOS", "iOS") win where the browser has
 * them, so a spoofed user agent (DevTools device mode, extensions) does not flip the modifier.
 * iPadOS in desktop mode reports "Macintosh".
 */
export function isApplePlatform(): boolean {
  const nav: Navigator & { userAgentData?: { platform?: string } } = navigator;
  const hinted = nav.userAgentData?.platform;
  if (hinted) return /^(macos|ios)$/i.test(hinted);
  return /\b(macintosh|mac os x|iphone|ipad|ipod)\b/i.test(nav.userAgent);
}

/**
 * Exact modifiers. "Ctrl/Cmd" is Cmd on Apple platforms and Ctrl elsewhere, never either: Ctrl+K is
 * "delete to end of line" in macOS text fields, and Win/Super chords belong to the OS on Windows
 * and Linux.
 */
function matches(binding: KeyBinding, event: KeyboardEvent, apple: boolean): boolean {
  const mod = apple ? event.metaKey : event.ctrlKey;
  const other = apple ? event.ctrlKey : event.metaKey;
  if (other || !!binding.mod !== mod) return false;
  if (!!binding.alt !== event.altKey || !!binding.shift !== event.shiftKey) return false;
  return binding.code !== undefined
    ? binding.code === event.code
    : binding.key?.toLowerCase() === event.key.toLowerCase();
}

function isEditable(target: EventTarget | undefined): boolean {
  if (!target || !(target instanceof Element)) return false;
  if (target.matches("input, textarea, select")) return true;
  return (
    (target instanceof HTMLElement && target.isContentEditable) ||
    !!target.closest('[contenteditable]:not([contenteditable="false"])')
  );
}

/**
 * The card of the tile the event comes from: the nearest card frame on its path (a view container,
 * which has a size, does not count), unless that frame is the stage's.
 */
function tileCard(event: KeyboardEvent, focusId: CardId): CardId | undefined {
  for (const target of event.composedPath()) {
    if (!(target instanceof Element) || target.hasAttribute(SIZE_ATTR)) continue;
    const id = target.getAttribute(CARD_ATTR);
    if (id) return id === focusId ? undefined : id;
  }
  return undefined;
}

export interface KeyControllerOptions {
  /** The navigation panel is an open or peeking overlay. */
  panelFloating?: () => boolean;
  /** Tile keys do nothing without it. */
  state?: () => WorkspaceState;
  /**
   * Runs `workspace.nav.zoomOut` the shell's way, as its zoom view transition; without it the key
   * calls the tool.
   */
  zoomOut?: () => void;
}

/**
 * Ignores keys while a modal is open, even if focus slipped out of it, and held repeats (a held
 * Escape must not walk up to root). Reads `composedPath()[0]`, not `target`: shadow-root events are
 * retargeted to the host.
 */
export function createKeyController(
  registry: CommandRegistry,
  { panelFloating = () => false, state, zoomOut }: KeyControllerOptions = {},
): () => void {
  const apple = isApplePlatform();
  /** A tile binding's arguments for this event; undefined when it does not apply. */
  const tileArgs = (binding: KeyBinding, event: KeyboardEvent): JsonObject | null | undefined => {
    const current = state?.();
    const cardId = current && tileCard(event, current.ui.focusId);
    return cardId === undefined || !current ? undefined : binding.tile?.(cardId, current);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (document.querySelector('[aria-modal="true"]')) return;
    if (event.repeat) return;
    const path = event.composedPath();
    const editable = isEditable(path[0]);
    const inDock = path.some((t) => t instanceof Element && t.hasAttribute(DOCK_ATTR));
    const selecting = (state?.().ui.selection?.length ?? 0) > 0;
    const context: KeyContext = { panelFloating: panelFloating(), inDock, selecting };
    for (const binding of KEYMAP) {
      if (!matches(binding, event, apple) || (binding.global !== true && editable)) continue;
      if (binding.singleKey && state?.().ui.singleKeys === false) continue;
      if (binding.when && !binding.when(context)) continue;
      const args = binding.tile ? tileArgs(binding, event) : (binding.args ?? {});
      if (args === undefined) continue;
      if (args === null) event.preventDefault();
      else run(binding, args, event);
      return;
    }
  };
  /** A binding whose tool cannot run leaves the key unclaimed. */
  const run = (binding: KeyBinding, args: JsonObject, event: KeyboardEvent) => {
    const allowed = registry.checkCall(binding.tool, args, "ui");
    if (allowed !== true && binding.swallow?.(allowed)) {
      event.preventDefault();
      return;
    }
    if (allowed !== true && !binding.reportRefusal?.(allowed)) return;
    event.preventDefault();
    if (allowed === true && zoomOut && binding.tool === "workspace.nav.zoomOut") zoomOut();
    else void registry.callTool(binding.tool, args, "ui");
  };
  window.addEventListener("keydown", onKeyDown);
  return () => window.removeEventListener("keydown", onKeyDown);
}
