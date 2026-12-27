/**
 * The Web Components shell's e2e host page (elements.html, dev server only, plan decision 147):
 * `<chlorofil-workspace>` with the built-in card types and the fixture types (`types.ts`). As a
 * host page it supplies the icons (`iconResolver`: the lucide icons the shell and the built-in
 * types name, as static SVG markup from `iconMarkup.ts`, no React) and follows
 * `chlorofil-theme-change` on `<html>`, whose `dark` class the element reads (spec 09-architecture
 * §5). `?routing=none` sets `routing="none"`, `?layout=classic` the developer layout;
 * `?backend=<base URL>&ws=<workspace id>[&token=<bearer token>][&poll=<seconds>]` the `backend`
 * option, as the backend variant of the React host (test/e2e/setup.mjs); `?reset`, `?workspace=<name>`,
 * `?maxLoaded=<n>` (`options.maxLoaded`), `?motion=<n>` (the `motion-scale` attribute),
 * `?tiles=<json>` (`options.tiles`) and `?strings=<json>` (`options.strings`) and `?locale=`
 * (`options.locale`) as on the React host page (src/devParams.ts).
 */
import { registerBuiltInCardTypes } from "@/builtins";
import { stringProp, THEME_CHANGE_EVENT } from "@/core";
import {
  chromeAsked,
  confirmAsked,
  dockAsked,
  flagsAsked,
  loadWorkspaceIfAsked,
  motionScaleAsked,
  resetIfAsked,
  localeAsked,
  stringsAsked,
  tilesAsked,
  maxLoadedAsked,
  rootTypesAsked,
  webmcpToolsAsked,
} from "@/devParams";
import { defineChlorofilElements } from "@/elements/workspace";
import "@/index.css";
import { ICON_MARKUP } from "./iconMarkup";
import { registerFixtureTypes } from "./types";

const workspace = document.querySelector("chlorofil-workspace");
if (!workspace) throw new Error("elements.html has no <chlorofil-workspace>");
const query = new URLSearchParams(location.search);
if (query.get("routing") === "none") workspace.setAttribute("routing", "none");
const layout = query.get("layout");
if (layout) workspace.setAttribute("layout", layout);
const motionScale = motionScaleAsked();
if (motionScale !== undefined) workspace.setAttribute("motion-scale", String(motionScale));
const maxLoaded = maxLoadedAsked();
const rootTypes = rootTypesAsked();
const flags = flagsAsked();
const chrome = chromeAsked();
const dock = dockAsked();
const tiles = tilesAsked();
const confirm = confirmAsked();
const webmcpTools = webmcpToolsAsked();
const strings = stringsAsked();
const locale = localeAsked();
const backendUrl = query.get("backend");
const poll = query.get("poll");
const token = query.get("token");
const backend = backendUrl
  ? {
      baseUrl: backendUrl,
      workspaceId: query.get("ws") ?? "",
      ...(token ? { getToken: () => Promise.resolve(token) } : {}),
      ...(poll ? { pollSeconds: Number(poll) } : {}),
    }
  : undefined;
if (
  maxLoaded !== undefined ||
  rootTypes ||
  flags ||
  chrome ||
  dock ||
  tiles ||
  confirm ||
  webmcpTools ||
  strings ||
  locale ||
  backend
) {
  workspace.options = {
    ...(maxLoaded !== undefined ? { maxLoaded } : {}),
    ...(rootTypes ? { rootTypes } : {}),
    ...(flags ? { flags } : {}),
    ...(chrome ? { chrome } : {}),
    ...(dock ? { dock } : {}),
    ...(tiles ? { tiles } : {}),
    ...(confirm ? { confirm } : {}),
    ...(webmcpTools ? { webmcpTools } : {}),
    ...(strings ? { strings } : {}),
    ...(locale ? { locale } : {}),
    ...(backend ? { backend } : {}),
  };
}
workspace.iconResolver = (name) => ICON_MARKUP[name] ?? "";
workspace.addEventListener(THEME_CHANGE_EVENT, (event) => {
  const detail: unknown = event instanceof CustomEvent ? event.detail : undefined;
  document.documentElement.classList.toggle("dark", stringProp(detail, "mode") === "dark");
});
resetIfAsked();
await loadWorkspaceIfAsked();
registerBuiltInCardTypes();
registerFixtureTypes();
defineChlorofilElements();
