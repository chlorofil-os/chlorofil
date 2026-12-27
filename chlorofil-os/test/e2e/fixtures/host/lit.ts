/**
 * The Lit shell's e2e host page (lit.html, dev server only; decisions 222, 228, spec
 * 10-shell-conformance §1): `mountChlorofilLit` filling the viewport with the built-in card
 * types and, after them, the fixture types (`types.ts`), as the React host page (src/main.tsx)
 * mounts the React shell: the same dev-build URL parameters (src/devParams.ts: `?reset`,
 * `?workspace`, `?maxLoaded`, `?flags`, `?chrome`, `?motion`, `?tiles`, `?strings`, `?locale`)
 * as the same options, `?backend=<base URL>&ws=<workspace id>[&token=<bearer
 * token>][&poll=<seconds>]` the `backend` option as on the Web Components host page, and
 * `window.__chlorofil` from the mount runtime. The icons are the static SVG markup of
 * `iconMarkup.ts` (`iconResolver`), as on the Web Components host page. `litQuiet` comes first: the
 * dev server's Lit build would warn "Lit is in dev mode" on every page load, which the shell
 * suites' console checks count.
 */
import "./demo/litQuiet";
import {
  chromeAsked,
  confirmAsked,
  dockAsked,
  flagsAsked,
  loadWorkspaceIfAsked,
  localeAsked,
  motionScaleAsked,
  resetIfAsked,
  stringsAsked,
  tilesAsked,
  maxLoadedAsked,
  rootTypesAsked,
  webmcpToolsAsked,
} from "@/devParams";
import { mountChlorofilLit } from "@/shells/lit/mount";
import "@/index.css";
import { ICON_MARKUP } from "./iconMarkup";
import { registerFixtureTypes } from "./types";

const container = document.getElementById("root");
if (!container) throw new Error("lit.html has no #root element");

resetIfAsked();
await loadWorkspaceIfAsked();
const maxLoaded = maxLoadedAsked();
const rootTypes = rootTypesAsked();
const flags = flagsAsked();
const chrome = chromeAsked();
const motionScale = motionScaleAsked();
const tiles = tilesAsked();
const confirm = confirmAsked();
const webmcpTools = webmcpToolsAsked();
const strings = stringsAsked();
const locale = localeAsked();
const dock = dockAsked();
const query = new URLSearchParams(location.search);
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
mountChlorofilLit(container, {
  ...(maxLoaded !== undefined ? { maxLoaded } : {}),
  ...(rootTypes ? { rootTypes } : {}),
  ...(flags ? { flags } : {}),
  ...(chrome ? { chrome } : {}),
  ...(motionScale !== undefined ? { motionScale } : {}),
  ...(tiles ? { tiles } : {}),
  ...(confirm ? { confirm } : {}),
  ...(webmcpTools ? { webmcpTools } : {}),
  ...(strings ? { strings } : {}),
  ...(locale ? { locale } : {}),
  ...(dock ? { dock } : {}),
  ...(backend ? { backend } : {}),
  iconResolver: (name) => ICON_MARKUP[name] ?? "",
});
registerFixtureTypes();
