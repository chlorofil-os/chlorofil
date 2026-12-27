/**
 * The framework's dev and e2e host page (index.html, plan decision 147): the React shell with the
 * default options, dev builds' `?maxLoaded=` adding `maxLoaded`, `?flags=` adding `flags`,
 * `?chrome=` adding `chrome`, `?motion=` adding `motionScale`, `?tiles=` adding `tiles`,
 * `?strings=` adding `strings`, `?locale=` adding `locale` and `?dock=bottom` adding `dock`
 * (devParams.ts). Dev builds also
 * register the e2e fixture card types (test/e2e/fixtures/host/types.ts) after the built-in ones; a
 * production build drops that import with the dead branch. Not a product.
 */
import {
  chromeAsked,
  confirmAsked,
  dockAsked,
  flagsAsked,
  loadWorkspaceIfAsked,
  motionScaleAsked,
  localeAsked,
  resetIfAsked,
  stringsAsked,
  tilesAsked,
  maxLoadedAsked,
  rootTypesAsked,
  webmcpToolsAsked,
} from "./devParams";
import { mountChlorofil } from "./mount";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("index.html has no #root element");

resetIfAsked();
await loadWorkspaceIfAsked();
const fixtures = import.meta.env.DEV ? await import("../test/e2e/fixtures/host/types") : undefined;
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
const options = {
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
};
mountChlorofil(container, options);
fixtures?.registerFixtureTypes();
