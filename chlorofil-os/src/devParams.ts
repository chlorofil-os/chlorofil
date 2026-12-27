/**
 * The dev-server URL parameters of the host pages (src/main.tsx, test/e2e/fixtures/host/elements.html):
 * `?reset`, `?workspace=<name>`, `?maxLoaded=<n>`, `?rootTypes=`, `?flags=`, `?chrome=`,
 * `?motion=`, `?tiles=`, `?confirm=`, `?webmcpTools=`, `?strings=`, `?locale=` and `?dock=` (docs/dev-reference.md
 * "Dev-build URL params").
 * None does anything in a production build.
 */
import { isAutoAllowPolicy } from "./core/callerPolicy";
import type { AutoAllowPolicy } from "./core/commandTypes";
import type { WebMcpToolsOptions } from "./core/browser/webmcpTools";
import { type Flags, parseFlags } from "./core/flags";
import { DEFAULT_CARD_TYPE } from "./core/model";
import { importedUi, parseExportFile } from "./core/exportImport";
import { loadJson } from "./core/browser/runtimeConfig";
import { createLocalWorkspaceDirectory } from "./core/browser/workspaces";
import { initialState } from "./core/workspace";
import type { ShellChrome, ShellDock, ShellStrings } from "./shell-common/strings";
import type { TileOptions } from "./core/tiles";
import { isPlainObject } from "./core/jsonSchema";

/**
 * Dev builds only, `?reset`: drops every `chlorofil:*` localStorage key (workspace, audit log,
 * sync caches) before the boot, which then starts a fresh workspace; removes the parameter and the
 * hash, whose card ids are gone, and keeps the other parameters (e.g. `?assistant=dev`).
 */
export function resetIfAsked(): void {
  const url = new URL(location.href);
  if (!import.meta.env.DEV || !url.searchParams.has("reset")) return;
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("chlorofil:")) localStorage.removeItem(key);
    }
  } catch (error) {
    console.warn("ChloroFilOS: stored workspace not cleared.", error);
  }
  url.searchParams.delete("reset");
  url.hash = "";
  history.replaceState(null, "", url);
}

/**
 * Dev builds only, `?workspace=<name>`: replaces the active local workspace (the first one
 * created when the directory is empty, decision 250) with the export file
 * `/test/e2e/out/workspaces/<name>.json` (`npm run gen:workspace`) before the boot, checked as the
 * import checks it (spec 06-persistence-sync §3), with the UI state an import starts with and the
 * audit log cleared. Removes the parameter and the hash and keeps the other parameters (e.g.
 * `?assistant=dev`). A missing or invalid file is a console warning; the boot then loads what is
 * stored.
 */
export async function loadWorkspaceIfAsked(): Promise<void> {
  const url = new URL(location.href);
  const name = url.searchParams.get("workspace");
  if (!import.meta.env.DEV || name === null) return;
  url.searchParams.delete("workspace");
  url.hash = "";
  history.replaceState(null, "", url);
  try {
    if (!/^[\w-]+$/.test(name)) throw new Error("the name may hold only letters, digits, _ and -");
    const file = await loadJson(`/test/e2e/out/workspaces/${name}.json`);
    if (file === null) throw new Error("file missing or not JSON");
    const parsed = parseExportFile(file, DEFAULT_CARD_TYPE);
    if (!parsed.ok) throw new Error(parsed.error);
    const directory = createLocalWorkspaceDirectory();
    const entries = await directory.list();
    const last = directory.lastActive();
    const id =
      entries.find((entry) => entry.id === last)?.id ??
      entries[0]?.id ??
      (await directory.create()).id;
    directory.setLastActive(id, new Date().toISOString());
    const { workspace, audit } = directory.adapterFor(id);
    const stored = await workspace.load();
    const ui = importedUi(stored?.ui ?? initialState.ui);
    await workspace.save({ tree: parsed.tree, ui });
    audit.clear();
  } catch (error) {
    console.warn("ChloroFilOS: workspace not loaded.", name, error);
  }
}

/**
 * Dev builds only, `?maxLoaded=<n>`: the mount option `maxLoaded` (decision 250), a positive
 * integer; undefined without it or when it is not one.
 */
export function maxLoadedAsked(): number | undefined {
  const value = new URLSearchParams(location.search).get("maxLoaded");
  if (!import.meta.env.DEV || value === null) return undefined;
  const maxLoaded = Number(value);
  return Number.isInteger(maxLoaded) && maxLoaded > 0 ? maxLoaded : undefined;
}

/**
 * Dev builds only, `?rootTypes=<type>,<type>`: the mount option `rootTypes` (decision 298).
 * Undefined without the parameter or with no type in it.
 */
export function rootTypesAsked(): readonly string[] | undefined {
  const value = new URLSearchParams(location.search).get("rootTypes");
  if (!import.meta.env.DEV || value === null) return undefined;
  const rootTypes = value
    .split(",")
    .map((type) => type.trim())
    .filter(Boolean);
  return rootTypes.length > 0 ? rootTypes : undefined;
}

/**
 * Dev builds only, `?flags=<name>,<name>`: the feature flags (`core/flags.ts`) the
 * host page turns on, e.g. `?flags=external.webmcp,iframe.appTools`; unknown names are ignored.
 * Undefined without the parameter.
 */
export function flagsAsked(): Partial<Flags> | undefined {
  const value = new URLSearchParams(location.search).get("flags");
  return import.meta.env.DEV && value !== null ? parseFlags(value) : undefined;
}

/** The `ShellChrome` switches `?chrome=` may name. */
const CHROME_SWITCHES = ["numbers", "cardIds", "cardIdLine", "crumbTrail", "openGlyph"] as const;

/**
 * Dev builds only, `?chrome=<name>,<name>`: the `ShellChrome` switches the host page turns on, e.g.
 * `?chrome=cardIdLine`; a name prefixed `-` turns it off (`?chrome=-crumbTrail`), unknown names are
 * ignored. Undefined without the parameter.
 */
export function chromeAsked(): ShellChrome | undefined {
  const value = new URLSearchParams(location.search).get("chrome");
  if (!import.meta.env.DEV || value === null) return undefined;
  const chrome: Record<string, boolean> = {};
  for (const raw of value.split(",")) {
    const name = raw.trim().replace(/^-/, "");
    if ((CHROME_SWITCHES as readonly string[]).includes(name))
      chrome[name] = !raw.trim().startsWith("-");
  }
  return chrome;
}

/**
 * Dev builds only, `?motion=<n>`: the motion scale (decision 207) the host page sets, the React
 * host as the `motionScale` mount option, the Web Components host as the `motion-scale`
 * attribute. Undefined without the parameter or when it is not a number.
 */
export function motionScaleAsked(): number | undefined {
  const value = new URLSearchParams(location.search).get("motion");
  if (!import.meta.env.DEV || value === null || value.trim() === "") return undefined;
  const scale = Number(value);
  return Number.isFinite(scale) ? scale : undefined;
}

/**
 * Dev builds only, `?locale=<bcp47>`: the mount option `locale` (decision 221) the host page sets,
 * e.g. `?locale=de-DE`. Undefined without the parameter.
 */
export function localeAsked(): string | undefined {
  const value = new URLSearchParams(location.search).get("locale");
  if (!import.meta.env.DEV || value === null || value.trim() === "") return undefined;
  return value.trim();
}

/**
 * Dev builds only, `?strings=<json>`: wording overrides (`ShellStrings`, spec 05-shell §1.2) the
 * host page passes as the mount option `strings`, e.g. `?strings={"binDelete":"Remove",
 * "typeNames":{"note":"Memo"}}`, to check an app's wording or a translation. Undefined without the
 * parameter, or a console warning and undefined when it is not a JSON object.
 */
export function stringsAsked(): Partial<ShellStrings> | undefined {
  const value = new URLSearchParams(location.search).get("strings");
  if (!import.meta.env.DEV || value === null) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (isPlainObject(parsed)) return parsed;
  console.warn("ChloroFilOS: ?strings= is not a JSON object.", value);
  return undefined;
}

/**
 * Dev builds only, `?tiles=<json>`: the mount option `tiles` (decision 212) the host page sets,
 * e.g. `?tiles={"packing":"dense","maxCols":4}`; the shells resolve it as they would the option.
 * Undefined without the parameter, or a console warning and undefined when it is not a JSON object.
 */
export function tilesAsked(): TileOptions | undefined {
  const value = new URLSearchParams(location.search).get("tiles");
  if (!import.meta.env.DEV || value === null) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (isPlainObject(parsed)) return parsed;
  console.warn("ChloroFilOS: ?tiles= is not a JSON object.", value);
  return undefined;
}

/**
 * Dev builds only, `?confirm=<json>`: the mount option `confirm` (decision 265) the host page
 * sets, e.g. `?confirm={"allow":[{"caller":"external","tools":"*"}]}`. Undefined without the
 * parameter, or one console warning and undefined when its shape is invalid.
 */
export function confirmAsked(): AutoAllowPolicy | undefined {
  const value = new URLSearchParams(location.search).get("confirm");
  if (!import.meta.env.DEV || value === null) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (isAutoAllowPolicy(parsed)) return parsed;
  console.warn("ChloroFilOS: ?confirm= is not a valid auto-allow policy.", value);
  return undefined;
}

/**
 * Dev builds only, `?dock=bottom` or `?dock=<json>`: the mount option `dock` (decision 239) the
 * host page sets. Undefined without the parameter, or a console warning and undefined when
 * invalid.
 */
export function dockAsked(): ShellDock | undefined {
  const value = new URLSearchParams(location.search).get("dock");
  if (!import.meta.env.DEV || value === null) return undefined;
  const trimmed = value.trim();
  if (trimmed === "bottom") return { bottom: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    parsed = undefined;
  }
  if (isPlainObject(parsed)) {
    const bottom = parsed["bottom"];
    if (bottom === undefined) return {};
    if (typeof bottom === "boolean") return { bottom };
  }
  console.warn("ChloroFilOS: ?dock= is neither 'bottom' nor a JSON object.", value);
  return undefined;
}

/**
 * Dev builds only, `?webmcpTools=<origin>,<origin>`: the mount option `webmcpTools` (decision 308)
 * with those `fromOrigins`. Undefined without the parameter or with no origin in it.
 */
export function webmcpToolsAsked(): WebMcpToolsOptions | undefined {
  const value = new URLSearchParams(location.search).get("webmcpTools");
  if (!import.meta.env.DEV || value === null) return undefined;
  const fromOrigins = value
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  return fromOrigins.length > 0 ? { fromOrigins } : undefined;
}
