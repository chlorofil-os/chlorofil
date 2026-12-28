/**
 * `portal`: moves the element it is on into an element a card view handed over (`ctx.mountLayout`,
 * `ctx.renderTile`, `ctx.mountChildIcons`); the element goes with its block.
 */
import type { Attachment } from "svelte/attachments";

/** Moves the element into `target` while it is mounted. */
export function portal(target: HTMLElement): Attachment<HTMLElement> {
  return (element) => {
    target.append(element);
    return () => element.remove();
  };
}
