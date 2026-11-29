/**
 * The Lit shell's element base and DOM directives:
 * `ShellElement`, a light-DOM `LitElement` (no shadow root, no `static styles`) laid out as
 * `display: contents`, so the DOM contract's parent and child elements (spec 10-shell-conformance
 * §3) stay what the other shells render, and registered while connected so `flushShell` can wait
 * for every pending update; `defineShellElement`, which registers a `chlorofil-lit-*` tag once;
 * `flushShell`, the shell model's `flush`: resolves once no shell element has an update pending
 * (Lit updates children after their parents, so one `updateComplete` is not "rendered"); `icon`, an
 * icon (DS §3.8) drawn into its element only when its glyph, size, class or resolver changes
 *; and `movedInto`, which moves its element into an element a card view handed over
 * (`ctx.mountLayout`, `ctx.mountChildIcons`) and removes it when its part goes, as the Solid
 * shell's `MovedInto`: the template keeps a stable outer wrapper, so Lit never ends a part on a
 * moved node.
 */
import { LitElement, noChange, nothing } from "lit";
import { type ElementPart, type PartInfo, PartType } from "lit/directive.js";
import { AsyncDirective, directive } from "lit/async-directive.js";
import type { IconRef } from "@/core";
import { iconElement, type IconResolver } from "@/shell-common/dom";

const live = new Set<ShellElement>();

/**
 * A light-DOM Lit element of the shell, `display: contents`, known to `flushShell` while connected.
 */
export class ShellElement extends LitElement {
  /** Light DOM: the page's Tailwind stylesheet applies. */
  protected override createRenderRoot(): HTMLElement {
    return this;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    live.add(this);
    if (!this.classList.contains("contents")) this.classList.add("contents");
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    live.delete(this);
  }
}

/** Registers `tag` as `ctor` unless a tag of that name is defined already. */
export function defineShellElement(tag: string, ctor: CustomElementConstructor): void {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

/** Resolves once every connected shell element has rendered its pending updates. */
export async function flushShell(): Promise<void> {
  for (;;) {
    const pending = [...live].filter((el) => el.isUpdatePending);
    if (pending.length === 0) return;
    await Promise.all(pending.map((el) => el.updateComplete));
  }
}

/** The icon an element shows, as the key of what was drawn last. */
const drawn = new WeakMap<Element, { key: string; resolver: IconResolver | undefined }>();

/**
 * Draws an icon into its element (`<span aria-hidden="true" class="contents">`), redrawn on a
 * change only.
 */
class IconDirective extends AsyncDirective {
  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("icon() is an element directive");
  }

  override render(...values: [IconRef, number, string, IconResolver?]): unknown {
    void values;
    return noChange;
  }

  override update(
    part: ElementPart,
    [icon, px, cls, resolver]: [IconRef, number, string, IconResolver | undefined],
  ): unknown {
    const key = `${"svg" in icon ? `svg:${icon.svg}` : icon.name}|${px}|${cls}`;
    const el = part.element;
    const last = drawn.get(el);
    if (last?.key !== key || last.resolver !== resolver) {
      drawn.set(el, { key, resolver });
      el.replaceChildren(iconElement(icon, resolver, px, cls));
    }
    return noChange;
  }
}

/** `icon(ref, px, class, resolver)` on a `<span aria-hidden="true" class="contents">`. */
export const icon = directive(IconDirective);

/** What `movedInto` runs as its part is cleared, before the move back out: an exit copy's play. */
export type MovedLeave = (el: Element) => (() => void) | null | undefined;

/**
 * Moves its element into `target` (read once) and removes it there when its part is cleared;
 * `leave` (read once) runs at the clear while the element is still on the page, and what it
 * returns runs after the removal.
 */
class MovedIntoDirective extends AsyncDirective {
  private el: Element | undefined;
  private leave: MovedLeave | undefined;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("movedInto() is an element directive");
  }

  override render(...values: [HTMLElement, MovedLeave?]): unknown {
    void values;
    return nothing;
  }

  override update(part: ElementPart, [target, leave]: [HTMLElement, MovedLeave?]): unknown {
    if (!this.el) {
      const el = part.element;
      this.el = el;
      this.leave = leave;
      queueMicrotask(() => {
        if (this.isConnected) target.append(el);
      });
    }
    return noChange;
  }

  protected override disconnected(): void {
    const el = this.el;
    const play = el && this.leave ? this.leave(el) : undefined;
    queueMicrotask(() => {
      if (this.isConnected) return;
      el?.remove();
      play?.();
    });
  }
}

/** `movedInto(target, leave?)` on the inner of two `contents` wrappers. */
export const movedInto = directive(MovedIntoDirective);

/** `style` as an attribute value (`name: value; …`), custom properties included. */
export function styleText(style: Readonly<Record<string, string>> | undefined): string {
  if (!style) return "";
  return Object.entries(style)
    .map(
      ([name, value]) =>
        `${name.startsWith("--") ? name : name.replace(/[A-Z]/g, (l) => `-${l.toLowerCase()}`)}: ${value}`,
    )
    .join("; ");
}

/** The attribute names an element got from `attrs` last. */
const given = new WeakMap<Element, readonly string[]>();

/**
 * Sets a record of attributes on its element, removing the ones the last record had and this lacks.
 */
class AttrsDirective extends AsyncDirective {
  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("attrs() is an element directive");
  }

  override render(...values: [Readonly<Record<string, string>>]): unknown {
    void values;
    return noChange;
  }

  override update(part: ElementPart, [record]: [Readonly<Record<string, string>>]): unknown {
    const el = part.element;
    for (const name of given.get(el) ?? []) {
      if (!(name in record)) el.removeAttribute(name);
    }
    for (const [name, value] of Object.entries(record)) {
      if (el.getAttribute(name) !== value) el.setAttribute(name, value);
    }
    given.set(el, Object.keys(record));
    return noChange;
  }
}

/** `attrs(record)`: attributes whose names are not known to the template. */
export const attrs = directive(AttrsDirective);

/**
 * Sets `element.textContent` directly so template line breaks add no leading/trailing whitespace.
 */
class TextDirective extends AsyncDirective {
  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error("text() is an element directive");
  }

  override render(...values: [string]): unknown {
    void values;
    return noChange;
  }

  override update(part: ElementPart, [value]: [string]): unknown {
    if (part.element.textContent !== value) part.element.textContent = value;
    return noChange;
  }
}

/** `text(value)`: exact `textContent` on an empty element, immune to formatter wrapping. */
export const text = directive(TextDirective);

let uniqueIds = 0;

/** A page-unique element id (the Solid shell's `createUniqueId`). */
export function uniqueId(): string {
  uniqueIds += 1;
  return `chlorofil-lit-${String(uniqueIds)}`;
}
