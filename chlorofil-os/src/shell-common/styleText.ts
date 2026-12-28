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
