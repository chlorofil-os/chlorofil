/**
 * Model-provider tool-name mapping (spec 07-commands §3): registry names use dots, which some model
 * APIs reject, so names go out with `.` → `__` and come back with `__` → `.`. Reversible because
 * the registry refuses `__` in a name.
 */

/** `workspace.card.create` → `workspace__card__create`. */
export function toModelName(name: string): string {
  return name.replaceAll(".", "__");
}

/** `workspace__card__create` → `workspace.card.create`. */
export function fromModelName(name: string): string {
  return name.replaceAll("__", ".");
}
