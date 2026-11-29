/**
 * The Lit shell's card-menu entry points (spec 05-shell §3), as the Solid shell's toolbar.ts
 * `contextMenuHandlers`: `cardMenuTriggers(shell, id, only?)`, an element directive that attaches
 * every entry point of one element natively while it is connected (right-click at the pointer,
 * Shift+F10 or the ContextMenu key while it or a descendant has focus, long-press with the click
 * after it swallowed and its native `contextmenu` ignored); `only: "contextmenu"` attaches the
 * right-click alone (the stage title bar). Text fields and the breadcrumb keep the browser's menu.
 * The element is the opener, where focus returns. The card id is read at each event (the latest
 * the template gave). Also the one card menu's id.
 */
import { noChange } from "lit";
import { type ElementPart, type PartInfo, PartType } from "lit/directive.js";
import { AsyncDirective, directive } from "lit/async-directive.js";
import type { CardId } from "@/core";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { createLongPress, type LongPress, type PressPoint } from "@/shell-common/menuController";
import type { LitShell } from "./shell";

/**
 * The id of the one card menu (spec 05-shell §3): `aria-controls` of every `⋮` while it is open.
 */
export const CARD_MENU_ID = "chlorofil-card-menu";

/** Native listeners of one element: event name, handler, capture. */
type Listeners = readonly (readonly [string, (event: Event) => void, boolean])[];

/** Attaches a card's menu entry points to its element (see the file header). */
class CardMenuTriggersDirective extends AsyncDirective {
  private el: HTMLElement | undefined;
  private shell: LitShell | undefined;
  private id: CardId = "";
  private only: "contextmenu" | undefined;
  private press: LongPress | undefined;
  private listeners: Listeners = [];
  private attached = false;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT)
      throw new Error("cardMenuTriggers() is an element directive");
  }

  override render(...values: [LitShell, CardId, "contextmenu"?]): unknown {
    void values;
    return noChange;
  }

  override update(
    part: ElementPart,
    [shell, id, only]: [LitShell, CardId, "contextmenu"?],
  ): unknown {
    this.shell = shell;
    this.id = id;
    if (!this.el && part.element instanceof HTMLElement) {
      this.el = part.element;
      this.only = only;
      this.listeners = this.make();
    }
    this.attach();
    return noChange;
  }

  private open(at?: PressPoint): void {
    const el = this.el;
    if (!el || !this.shell) return;
    this.shell.actions.openMenu({
      cardId: this.id,
      opener: el,
      trigger: "context",
      ...(at ? { at } : {}),
    });
  }

  private make(): Listeners {
    const press = createLongPress({
      onLongPress: (at) => {
        this.open(at);
      },
    });
    this.press = press;
    const contextmenu = (event: Event) => {
      if (!(event instanceof MouseEvent)) return;
      if (press.contextMenu()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (keepsNativeContextMenu(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      this.open(event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined);
    };
    if (this.only === "contextmenu") return [["contextmenu", contextmenu, false]];
    return [
      ["contextmenu", contextmenu, false],
      [
        "keydown",
        (event) => {
          if (!(event instanceof KeyboardEvent)) return;
          if (!isContextMenuKey(event) || keepsNativeContextMenu(event.target)) return;
          event.preventDefault();
          event.stopPropagation();
          this.open();
        },
        false,
      ],
      [
        "pointerdown",
        (event) => {
          if (!(event instanceof PointerEvent)) return;
          press.down(
            {
              pointerId: event.pointerId,
              pointerType: event.pointerType,
              x: event.clientX,
              y: event.clientY,
            },
            event,
          );
        },
        false,
      ],
      [
        "pointermove",
        (event) => {
          if (!(event instanceof PointerEvent)) return;
          press.move({ pointerId: event.pointerId, x: event.clientX, y: event.clientY });
        },
        false,
      ],
      ["pointerup", () => press.end(), false],
      ["pointercancel", () => press.end(), false],
      [
        "click",
        (event) => {
          if (!press.click()) return;
          event.preventDefault();
          event.stopPropagation();
        },
        true,
      ],
    ];
  }

  private attach(): void {
    if (this.attached || !this.el) return;
    this.attached = true;
    for (const [name, run, capture] of this.listeners) {
      this.el.addEventListener(name, run, capture);
    }
  }

  protected override disconnected(): void {
    if (!this.attached || !this.el) return;
    this.attached = false;
    this.press?.end();
    for (const [name, run, capture] of this.listeners) {
      this.el.removeEventListener(name, run, capture);
    }
  }

  protected override reconnected(): void {
    this.attach();
  }
}

/** `cardMenuTriggers(shell, id, only?)` on the element whose card menu it opens. */
export const cardMenuTriggers = directive(CardMenuTriggersDirective);
