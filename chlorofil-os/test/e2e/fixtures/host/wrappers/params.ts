/**
 * What the wrappers' demo pages share (decision 238; dev server only): each page mounts the Web
 * Components shell through its framework's wrapper (src/wrappers) with the inputs of the URL, as
 * ../elements.ts sets them on `<chlorofil-workspace>`. Each event a wrapper hands its page is kept in
 * `window.__chlorofilWrapper.events` for the `wrappers` suite. `?cardSheet` passes
 * `options.cardStyleSheets` one sheet (decision 278), kept as `window.__chlorofilWrapper.cardSheet`.
 */
import { registerBuiltInCardTypes } from "@/builtins";
import type { ThemeChangeDetail } from "@/core";
import { motionScaleAsked, optionsAsked } from "@/devParams";
import type { WorkspaceEventKey, WorkspaceInputs } from "@/wrappers/workspace";
import { iconResolver, preparePage } from "../page";
import { registerFixtureTypes } from "../types";

export { rootElement } from "../page";

/** The wrapper's framework and the events it handed the page, oldest first. */
export interface WrapperRecord {
  readonly framework: string;
  readonly events: { readonly key: WorkspaceEventKey; readonly detail: unknown }[];
  readonly cardSheet?: CSSStyleSheet;
}

/** The `?cardSheet` stylesheet: a custom property on every stage `<main>`. */
function cardSheetAsked(query: URLSearchParams): CSSStyleSheet | undefined {
  if (!query.has("cardSheet")) return undefined;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync("main[data-chlorofil-card] { --wrapper-card-sheet: applied; }");
  return sheet;
}

declare global {
  interface Window {
    __chlorofilWrapper?: WrapperRecord;
  }
}

/**
 * Clears or loads the stored workspace as asked, registers the built-in and fixture card types
 * and starts `window.__chlorofilWrapper` for `framework`; then the wrapper's inputs from the URL.
 */
export async function prepareWrapperPage(framework: string): Promise<WorkspaceInputs> {
  await preparePage();
  registerBuiltInCardTypes();
  registerFixtureTypes();
  const query = new URLSearchParams(location.search);
  const cardSheet = cardSheetAsked(query);
  window.__chlorofilWrapper = { framework, events: [], ...(cardSheet ? { cardSheet } : {}) };
  const layout = query.get("layout");
  const motionScale = motionScaleAsked();
  const options = {
    ...optionsAsked(),
    ...(cardSheet ? { cardStyleSheets: [cardSheet] } : {}),
  };
  return {
    ...(query.get("routing") === "none" ? { routing: "none" as const } : {}),
    ...(layout === "classic" || layout === "cards" ? { layout } : {}),
    ...(motionScale !== undefined ? { motionScale } : {}),
    ...(Object.keys(options).length > 0 ? { options } : {}),
    iconResolver,
  };
}

/** Keeps a wrapper event in `window.__chlorofilWrapper.events`. */
export function recordEvent(key: WorkspaceEventKey, detail: unknown): void {
  window.__chlorofilWrapper?.events.push({ key, detail });
}

/**
 * The theme-change handler: kept, and `html.dark` set from its mode (spec 09-architecture §5.4).
 */
export function followTheme(detail: ThemeChangeDetail): void {
  recordEvent("themeChange", detail);
  document.documentElement.classList.toggle("dark", detail.mode === "dark");
}
