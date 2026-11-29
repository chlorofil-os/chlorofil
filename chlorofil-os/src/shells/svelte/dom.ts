/**
 * DOM helpers of the Svelte shell's templates (decision 222): an inline style record as
 * the `style` attribute's text, and `portal`, the attachment that moves the element it is on into
 * an element a card view handed over (`ctx.mountLayout`, `ctx.renderTile`,
 * `ctx.mountChildIcons`), as Vue's `Teleport` and React's `createPortal` do; the element goes
 * with its block.
 */
import type { Attachment } from "svelte/attachments";

/** `style` as an attribute value (`name: value; …`), custom properties included. */
export function styleText(style: Readonly<Record<string, string>> | undefined): string {
  if (!style) return "";
  return Object.entries(style)
    .map(([name, value]) => `${name.startsWith("--") ? name : kebab(name)}: ${value}`)
    .join("; ");
}

/** A camelCase style property as CSS spells it (`gridColumn` → `grid-column`). */
function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Moves the element into `target` while it is mounted. */
export function portal(target: HTMLElement): Attachment<HTMLElement> {
  return (element) => {
    target.append(element);
    return () => element.remove();
  };
}
