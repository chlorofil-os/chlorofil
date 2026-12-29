import type { Attachment } from "svelte/attachments";

/**
 * Moves the element into `target`, an element a card view handed over, while it is mounted; the element goes with its
 * block.
 */
export function portal(target: HTMLElement): Attachment<HTMLElement> {
  return (element) => {
    target.append(element);
    return () => element.remove();
  };
}
