/**
 * What the native wrappers' demo pages share (decision 238, phase F4; dev server only): each page
 * (`vue.html`, `svelte.html`, `solid.html`, `lit.html` here) mounts the Web Components shell
 * through its framework's wrapper (src/wrappers) as the Web Components host page (../elements.ts)
 * mounts `<chlorofil-workspace>`: the built-in and fixture card types registered first, the same
 * dev-build URL parameters (`?reset`, `?workspace`, `?workspaces`, `?flags`, `?chrome`, `?motion`,
 * `?tiles`, `?strings`, `?locale`, `?routing=none`, `?layout=`) as the same inputs, the icons of
 * `iconMarkup.ts`, and `html.dark` following the theme-change event. Each event a wrapper hands its
 * page is kept in `window.__chlorofilWrapper.events` (camelCase name and `detail`), for the
 * `wrappers` suite. `?cardSheet` passes `options.cardStyleSheets` one sheet (decision 278), kept as
 * `window.__chlorofilWrapper.cardSheet`, that sets `--wrapper-card-sheet: applied` on every stage
 * `<main>`.
 */
import { registerBuiltInCardTypes } from "@/builtins";
import type { ThemeChangeDetail } from "@/core";
import {
  chromeAsked,
  confirmAsked,
  flagsAsked,
  loadWorkspaceIfAsked,
  localeAsked,
  motionScaleAsked,
  resetIfAsked,
  stringsAsked,
  tilesAsked,
  workspacesAsked,
  webmcpToolsAsked,
} from "@/devParams";
import type { WorkspaceEventKey, WorkspaceInputs } from "@/wrappers/workspace";
import { ICON_MARKUP } from "../iconMarkup";
import { registerFixtureTypes } from "../types";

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
  resetIfAsked();
  await loadWorkspaceIfAsked();
  registerBuiltInCardTypes();
  registerFixtureTypes();
  const query = new URLSearchParams(location.search);
  const cardSheet = cardSheetAsked(query);
  window.__chlorofilWrapper = { framework, events: [], ...(cardSheet ? { cardSheet } : {}) };
  const layout = query.get("layout");
  const motionScale = motionScaleAsked();
  const workspaces = workspacesAsked();
  const flags = flagsAsked();
  const chrome = chromeAsked();
  const tiles = tilesAsked();
  const confirm = confirmAsked();
  const webmcpTools = webmcpToolsAsked();
  const strings = stringsAsked();
  const locale = localeAsked();
  const options = {
    ...(typeof workspaces === "object" ? { workspaces } : {}),
    ...(flags ? { flags } : {}),
    ...(chrome ? { chrome } : {}),
    ...(tiles ? { tiles } : {}),
    ...(confirm ? { confirm } : {}),
    ...(webmcpTools ? { webmcpTools } : {}),
    ...(strings ? { strings } : {}),
    ...(locale ? { locale } : {}),
    ...(cardSheet ? { cardStyleSheets: [cardSheet] } : {}),
  };
  return {
    ...(query.get("routing") === "none" ? { routing: "none" as const } : {}),
    ...(layout === "classic" || layout === "cards" ? { layout } : {}),
    ...(motionScale !== undefined ? { motionScale } : {}),
    ...(workspaces === true ? { workspaces: true } : {}),
    ...(Object.keys(options).length > 0 ? { options } : {}),
    iconResolver: (name: string) => ICON_MARKUP[name] ?? "",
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

/** The page's mount point, `#root`. */
export function rootElement(): HTMLElement {
  const root = document.getElementById("root");
  if (!root) throw new Error("the wrapper demo page has no #root element");
  return root;
}
