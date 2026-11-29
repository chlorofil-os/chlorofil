/**
 * Drag and drop and tile motion in the Lit shell (spec 03-views §4, plan decisions 94, 95,
 * 192–194, 197, 210), as the Solid shell's drag.ts, motion.ts, `ReorderLine` and
 * `TrashDropOverlay`: element directives that put the drag controller's handlers (shell-common
 * dragController.ts) on a tile, crumb, stage body or dock body as native listeners, attached once
 * per card and target (a re-render never re-attaches); `markOf`, what a tile shows of
 * the drag snapshot its owner reads; `exitCopy`, which holds a leaving tile's exit copy while its
 * part is cleared and the tile is still on the page (shell-common/cardMotion.ts `holdExit`);
 * `trashOverlay`, the trash's drop highlight; and `<chlorofil-lit-reorder-line>`, the one reorder
 * line, painted from the controller's `line` without a re-render. The session, the drop rules,
 * the line's place and the snap-back are the controller's.
 */
import { html, noChange, type TemplateResult } from "lit";
import { type ElementPart, type PartInfo, PartType } from "lit/directive.js";
import { AsyncDirective, directive } from "lit/async-directive.js";
import { type CardId, selectDockSlot } from "@/core";
import { ControllerState } from "@/bindings/lit";
import { listenDrag } from "@/shell-common/cardDrag";
import { holdExit } from "@/shell-common/cardMotion";
import { trashTint } from "@/shell-common/classes";
import { dropMark, type DragSnapshot } from "@/shell-common/dragController";
import type { DropAxis, DropTarget } from "@/shell-common/drop";
import { paintLine, REORDER_LINE_ATTR, reorderLineClass } from "@/shell-common/reorderLine";
import { attrs, ShellElement } from "./element";
import type { LitShell } from "./shell";

/** What a tile, icon cell or row shows of a drag. */
export interface DragMark {
  /** It is the card being dragged (`data-dragging`, faded). */
  readonly dragging: boolean;
  /** A drop would nest into it. */
  readonly nesting: boolean;
  /** A drop would move the dragged card to it, the trash. */
  readonly trashing: boolean;
}

/** No drag. */
export const NO_MARK: DragMark = { dragging: false, nesting: false, trashing: false };

/** What card `id`'s tile shows of `drag`. */
export function markOf(drag: DragSnapshot | undefined, id: CardId): DragMark {
  if (!drag || (drag.source === null && drag.nest === null)) return NO_MARK;
  const mark = dropMark(drag, id);
  return { dragging: drag.source === id, nesting: mark === "nest", trashing: mark === "trash" };
}

/** The drag snapshot as `host`'s state: the host updates on every change of it. */
export function dragState(
  host: ShellElement,
  shell: LitShell,
): ControllerState<DragSnapshot, DragSnapshot> {
  return new ControllerState(host, shell.drag);
}

/** The trash's drop highlight over a `relative` parent (DS §3.11), its label for assistive tech. */
export function trashOverlay(label: string): TemplateResult {
  return html`<span role="status" class=${trashTint}><span class="sr-only">${label}</span></span>`;
}

/** Listeners kept on one element: attached once per key, again when the key changes. */
abstract class ListenDirective extends AsyncDirective {
  protected el: HTMLElement | undefined;
  private key: string | undefined;
  private stop: (() => void) | undefined;
  private attachNow: (() => () => void) | undefined;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("a drag directive is an element directive");
  }

  /** Puts `attach`'s listeners on the element unless they are on it for `key` already. */
  protected listen(part: ElementPart, key: string, attach: () => () => void): void {
    const el = part.element;
    if (!(el instanceof HTMLElement)) return;
    this.attachNow = attach;
    if (this.el === el && this.key === key && this.stop) return;
    this.stop?.();
    this.el = el;
    this.key = key;
    this.stop = attach();
  }

  protected override disconnected(): void {
    this.stop?.();
    this.stop = undefined;
  }

  protected override reconnected(): void {
    if (this.attachNow) this.stop = this.attachNow();
  }
}

/** A crumb, the stage body or the dock body of `id`: appends into it (`intoProps`). */
class DropIntoDirective extends ListenDirective {
  override render(...values: [LitShell, CardId, Exclude<DropTarget, "tile">]): unknown {
    void values;
    return noChange;
  }

  override update(
    part: ElementPart,
    [shell, id, target]: [LitShell, CardId, Exclude<DropTarget, "tile">],
  ): unknown {
    this.listen(part, `${id}\u0000${target}`, () =>
      listenDrag(part.element as HTMLElement, shell.drag.intoProps(id, target)),
    );
    return noChange;
  }
}

/** `dropInto(shell, id, target)` on a crumb, the stage body or the dock body. */
export const dropInto = directive(DropIntoDirective);

/**
 * The crumb of `id` while `focusId` is on the stage: appends into it and, unless it is the stage's
 * card, springs to it after a rest (decision 192) through the shell's zoom.
 */
class CrumbDropDirective extends ListenDirective {
  override render(...values: [LitShell, CardId, CardId | undefined]): unknown {
    void values;
    return noChange;
  }

  override update(
    part: ElementPart,
    [shell, id, focusId]: [LitShell, CardId, CardId | undefined],
  ): unknown {
    this.listen(part, `${id}\u0000${focusId ?? ""}`, () =>
      listenDrag(
        part.element as HTMLElement,
        shell.drag.crumbProps(id, focusId, shell.actions.navigate),
      ),
    );
    return noChange;
  }
}

/** `crumbDrop(shell, id, focusId)` on a crumb. */
export const crumbDrop = directive(CrumbDropDirective);

/** How a tile takes part in a drag. */
export interface TileDragOptions {
  /** Its edge zones split along `x` (tiles, icon cells) or `y` (rows). */
  readonly axis?: DropAxis;
  /** Whether it may be a drag source at all (the docked card's tile is a target only). */
  readonly source?: boolean;
}

/**
 * Card `id`'s thumbnail, icon cell, placeholder tile or preview row (spec 03-views §4): a drop
 * target whose edges along `axis` reorder and whose middle nests, and with `source` a drag source
 * while `canDrag` lets the card move or copy (`draggable`, set on every render of its owner, read
 * again at `dragstart`). A press that begins on the title box or an input (`input,
 * [data-no-drag]`) never starts a drag. The docked card's tile is a target only: a drag started
 * on it is stopped, so it drags no enclosing tile either.
 */
class TileDragDirective extends ListenDirective {
  private shell: LitShell | undefined;
  private id: CardId = "";
  private source = true;
  private pressOnNoDrag = false;

  override render(...values: [LitShell, CardId, TileDragOptions?]): unknown {
    void values;
    return noChange;
  }

  private docked(): boolean {
    const state = this.shell?.context.store.getState();
    return !!state && selectDockSlot(state, this.id) !== undefined;
  }

  private movable(): boolean {
    const shell = this.shell;
    return !!shell && this.source && !this.docked() && shell.drag.canDrag(this.id);
  }

  override update(
    part: ElementPart,
    [shell, id, options = {}]: [LitShell, CardId, TileDragOptions?],
  ): unknown {
    this.shell = shell;
    this.id = id;
    this.source = options.source ?? true;
    const axis = options.axis ?? "x";
    const el = part.element as HTMLElement;
    if (this.source) {
      const draggable = this.movable() ? "true" : "false";
      if (el.getAttribute("draggable") !== draggable) el.setAttribute("draggable", draggable);
    }
    this.listen(part, `${id}\u0000${axis}\u0000${String(this.source)}`, () => {
      const offTarget = listenDrag(el, shell.drag.tileProps(id, axis));
      const handlers = shell.drag.sourceProps(id);
      const down = (event: PointerEvent) => {
        const at = event.composedPath()[0];
        this.pressOnNoDrag = at instanceof Element && at.closest("input, [data-no-drag]") !== null;
      };
      const start = (event: DragEvent) => {
        if (this.source && this.docked()) {
          event.stopPropagation();
          event.preventDefault();
          return;
        }
        if (!this.movable()) return;
        if (this.pressOnNoDrag) {
          event.preventDefault();
          return;
        }
        handlers.onDragStart(event);
      };
      const end = (event: DragEvent) => {
        if (this.movable()) handlers.onDragEnd(event);
      };
      el.addEventListener("pointerdown", down, true);
      el.addEventListener("dragstart", start);
      el.addEventListener("dragend", end);
      return () => {
        offTarget();
        el.removeEventListener("pointerdown", down, true);
        el.removeEventListener("dragstart", start);
        el.removeEventListener("dragend", end);
      };
    });
    return noChange;
  }
}

/** `tileDrag(shell, id, options?)` on a tile, icon cell or row. */
export const tileDrag = directive(TileDragDirective);

/**
 * Holds the exit copy of its element as its part is cleared (decision 197): Lit clears a removed
 * item's parts before it takes the nodes out, so the copy is taken while the tile and its views
 * are still on the page; an element already off the page (its owner moved or removed) holds none.
 */
class ExitCopyDirective extends AsyncDirective {
  private el: HTMLElement | undefined;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("exitCopy() is an element directive");
  }

  override render(): unknown {
    return noChange;
  }

  override update(part: ElementPart): unknown {
    if (part.element instanceof HTMLElement) this.el = part.element;
    return noChange;
  }

  protected override disconnected(): void {
    if (this.el?.isConnected) holdExit(this.el);
  }
}

/** `exitCopy()` on a tile frame. */
export const exitCopy = directive(ExitCopyDirective);

/** The manual popover and its test marker. */
const LINE_ATTRS = { popover: "manual", [REORDER_LINE_ATTR]: "" };

/** The reorder line of a card drag (decision 210), `<chlorofil-lit-reorder-line>`. */
export class LitReorderLine extends ShellElement {
  static override properties = { shell: { attribute: false } };

  declare shell: LitShell;
  private off: (() => void) | undefined;

  private line(): HTMLElement | null {
    return this.querySelector<HTMLElement>(`:scope > [${REORDER_LINE_ATTR}]`);
  }

  protected override firstUpdated(): void {
    this.follow();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this.hasUpdated) this.follow();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.off?.();
    this.off = undefined;
    const el = this.line();
    if (el) paintLine(el, null);
  }

  private follow(): void {
    if (this.off) return;
    const { drag } = this.shell;
    let last = drag.snapshot().line;
    const el = this.line();
    if (el) paintLine(el, last);
    this.off = drag.subscribe(() => {
      const next = drag.snapshot().line;
      if (next === last) return;
      last = next;
      const node = this.line();
      if (node) paintLine(node, next);
    });
  }

  protected override render(): TemplateResult {
    return html`<div aria-hidden="true" ${attrs(LINE_ATTRS)} class=${reorderLineClass}></div>`;
  }
}
