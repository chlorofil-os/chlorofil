import { noChange } from "lit";
import { type ElementPart, type PartInfo, PartType } from "lit/directive.js";
import { AsyncDirective, directive } from "lit/async-directive.js";
import type { CardId } from "@/core";
import { cardMenuEvents, type ContextMenuEvents } from "@/shell-common/contextMenu";
import type { LitShell } from "./shell";

/** Listens on its element while it is connected; the card id is the latest the template gave. */
class CardMenuTriggersDirective extends AsyncDirective {
  private el: HTMLElement | undefined;
  private id: CardId = "";
  private only: "contextmenu" | undefined;
  private events: ContextMenuEvents | undefined;
  private listeners: AbortController | undefined;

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
    this.id = id;
    if (!this.el && part.element instanceof HTMLElement) {
      this.el = part.element;
      this.only = only;
      this.events = cardMenuEvents(shell.actions, () => this.id);
    }
    this.attach();
    return noChange;
  }

  private attach(): void {
    const { el, events } = this;
    if (this.listeners || !el || !events) return;
    this.listeners = new AbortController();
    const { signal } = this.listeners;
    el.addEventListener("contextmenu", events.contextmenu, { signal });
    if (this.only) return;
    el.addEventListener("keydown", events.keydown, { signal });
    el.addEventListener("pointerdown", events.pointerdown, { signal });
    el.addEventListener("pointermove", events.pointermove, { signal });
    el.addEventListener("pointerup", events.pointerup, { signal });
    el.addEventListener("pointercancel", events.pointercancel, { signal });
    el.addEventListener("click", events.clickCapture, { signal, capture: true });
  }

  protected override disconnected(): void {
    this.events?.pointercancel();
    this.listeners?.abort();
    this.listeners = undefined;
  }

  protected override reconnected(): void {
    this.attach();
  }
}

/**
 * `cardMenuTriggers(shell, id, only?)`: opens a card's menu from right-click, keyboard and
 * long-press (spec 05-shell §3). `only: "contextmenu"` attaches the right-click alone (a title
 * bar).
 */
export const cardMenuTriggers = directive(CardMenuTriggersDirective);
