/**
 * Styling of the Web Components shell (spec 05-shell §9, 09-architecture §5). Document styles do
 * not reach into a shadow root, so every shadow root of the shell adopts one constructable
 * stylesheet: the app's stylesheet compiled from the `chlorofil` preset (its `content` covers
 * `src/elements`), without its token blocks. Token values are inherited custom properties: the host
 * page sets them (the default `index.css` tokens, or a pasted shadcn theme on `:root` and `.dark`).
 * The `dark` class is read from the host document's `<html>` and mirrored onto each shadow tree's
 * frame, so `dark:` variants match inside it, and each frame carries `controlScheme` so native
 * controls follow the theme even when the host page sets no `color-scheme`. While the class flips,
 * every frame carries `quietThemeChange` for one frame, so colours switch without transitions (spec
 * 05-shell §6.3). No hand-written CSS.
 */
import compiled from "@/index.css?inline";
import { controlScheme, quietThemeChange } from "@/shell-common/classes";

/** The token blocks of index.css (spec 05-shell §8): the host's own apply through inheritance. */
const TOKEN_SELECTORS = new Set([":root", ".dark"]);

let sheet: CSSStyleSheet | undefined;

/** The shared stylesheet, built on first use. */
export function shellSheet(): CSSStyleSheet {
  if (sheet) return sheet;
  const made = new CSSStyleSheet();
  made.replaceSync(compiled);
  for (let i = made.cssRules.length - 1; i >= 0; i--) {
    const rule = made.cssRules[i];
    if (rule instanceof CSSStyleRule && TOKEN_SELECTORS.has(rule.selectorText)) made.deleteRule(i);
  }
  sheet = made;
  return made;
}

const DARK = "dark";
const frames = new Set<Element>();
let observer: MutationObserver | undefined;

function hostIsDark(): boolean {
  return document.documentElement.classList.contains(DARK);
}

const QUIET = quietThemeChange.split(" ");
let quietFrame = 0;

/**
 * Mirrors the host's `dark` class onto every frame when it changed, all of them quiet (no
 * transitions) until the next animation frame.
 */
function flip(): void {
  const dark = hostIsDark();
  if ([...frames].every((each) => each.classList.contains(DARK) === dark)) return;
  cancelAnimationFrame(quietFrame);
  for (const each of frames) {
    each.classList.add(...QUIET);
    each.classList.toggle(DARK, dark);
  }
  void document.documentElement.offsetWidth;
  quietFrame = requestAnimationFrame(() => {
    for (const each of frames) each.classList.remove(...QUIET);
  });
}

/**
 * Adopts the shared stylesheet in `root`, then the app's `cardSheets` (decision 278, spec
 * 09-architecture §5.4), and keeps `frame`'s `dark` class equal to the host document's; returns
 * the function that stops the mirroring. One observer serves every frame.
 */
export function adoptShellStyles(
  root: ShadowRoot,
  frame: Element,
  cardSheets: readonly CSSStyleSheet[] = [],
): () => void {
  root.adoptedStyleSheets = [shellSheet(), ...cardSheets];
  frame.classList.add(...controlScheme.split(" "));
  frame.classList.toggle(DARK, hostIsDark());
  frames.add(frame);
  observer ??= new MutationObserver(flip);
  if (frames.size === 1) {
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  }
  return () => {
    frames.delete(frame);
    if (frames.size === 0) observer?.disconnect();
  };
}

/**
 * Whether `root` adopted the shell's stylesheet (a tooltip can join it, shell-common/tooltips.ts).
 */
export function shellStyled(root: ShadowRoot): boolean {
  return root.adoptedStyleSheets.includes(shellSheet());
}
