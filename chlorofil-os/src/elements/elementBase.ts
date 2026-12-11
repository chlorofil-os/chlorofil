/**
 * The base class of the shell's custom elements: `HTMLElement`, or `Object` where there is none
 * (the package imported in Node, as a headless host does for the built-in type definitions), so
 * loading the module defines the classes without a DOM. They are registered and constructed in a
 * browser only.
 */
export const ElementBase: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (Object as unknown as typeof HTMLElement) : HTMLElement;
