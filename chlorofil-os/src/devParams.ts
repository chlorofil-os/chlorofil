/**
 * The dev-server URL parameters every host page reads (src/main.tsx, test/e2e/fixtures/host;
 * docs/dev-reference.md "Dev-build URL params"). None does anything in a production build; an
 * `…Asked` function returns undefined without its parameter or when the value is invalid.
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
import type { MountOptions } from "./shell-common/mountRuntime";
import type { ShellChrome, ShellDock, ShellStrings, ShellTransfer } from "./shell-common/strings";
import type { TileOptions } from "./core/tiles";
import { isPlainObject } from "./core/jsonSchema";

/**
 * `?reset`: drops every `chlorofil:*` localStorage key (workspace, audit log,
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
 * `?workspace=<name>`: replaces the active local workspace (the first one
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

/** The parameter `name` of a dev build's URL; null without it. */
function param(name: string): string | null {
  return import.meta.env.DEV ? new URLSearchParams(location.search).get(name) : null;
}

/** `?<name>=<item>,<item>`: the items; undefined with none. */
function listAsked(name: string): readonly string[] | undefined {
  const items = (param(name) ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

/** `?<name>=<json>`: the value `valid` accepts, else a console warning ending in `problem`. */
function jsonAsked<T>(
  name: string,
  valid: (value: unknown) => value is T,
  problem: string,
): T | undefined {
  const value = param(name);
  if (value === null) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (valid(parsed)) return parsed;
  console.warn(`ChloroFilOS: ?${name}= ${problem}.`, value);
  return undefined;
}

/** `?maxLoaded=<n>`: the mount option `maxLoaded` (decision 250), a positive integer. */
function maxLoadedAsked(): number | undefined {
  const maxLoaded = Number(param("maxLoaded"));
  return Number.isInteger(maxLoaded) && maxLoaded > 0 ? maxLoaded : undefined;
}

/** `?rootTypes=<type>,<type>`: the mount option `rootTypes` (decision 298). */
function rootTypesAsked(): readonly string[] | undefined {
  return listAsked("rootTypes");
}

/**
 * `?flags=<name>,<name>`: the feature flags (`core/flags.ts`) the host page turns on, e.g.
 * `?flags=external.webmcp,iframe.appTools`; unknown names are ignored.
 */
function flagsAsked(): Partial<Flags> | undefined {
  const value = param("flags");
  return value === null ? undefined : parseFlags(value);
}

/** The `ShellChrome` switches `?chrome=` may name. */
const CHROME_SWITCHES = [
  "numbers",
  "cardIds",
  "cardIdLine",
  "crumbTrail",
  "recent",
  "openGlyph",
] as const;

/**
 * `?chrome=<name>,<name>`: the `ShellChrome` switches the host page turns on, e.g.
 * `?chrome=cardIdLine`; a name prefixed `-` turns it off (`?chrome=-crumbTrail`), unknown names are
 * ignored.
 */
function chromeAsked(): ShellChrome | undefined {
  const value = param("chrome");
  if (value === null) return undefined;
  const chrome: Record<string, boolean> = {};
  for (const raw of value.split(",")) {
    const name = raw.trim().replace(/^-/, "");
    if ((CHROME_SWITCHES as readonly string[]).includes(name))
      chrome[name] = !raw.trim().startsWith("-");
  }
  return chrome;
}

/**
 * `?motion=<n>`: the motion scale (decision 207) the host page sets, the React host as the
 * `motionScale` mount option, the Web Components host as the `motion-scale` attribute.
 */
export function motionScaleAsked(): number | undefined {
  const value = param("motion");
  if (value === null || value.trim() === "") return undefined;
  const scale = Number(value);
  return Number.isFinite(scale) ? scale : undefined;
}

/** `?locale=<bcp47>`: the mount option `locale` (decision 221), e.g. `?locale=de-DE`. */
function localeAsked(): string | undefined {
  const locale = param("locale")?.trim();
  return locale === "" ? undefined : locale;
}

/**
 * `?strings=<json>`: wording overrides (`ShellStrings`, spec 05-shell §1.2) the host page passes as
 * the mount option `strings`, e.g. `?strings={"binDelete":"Remove","typeNames":{"note":"Memo"}}`.
 */
function stringsAsked(): Partial<ShellStrings> | undefined {
  return jsonAsked("strings", isPlainObject, "is not a JSON object");
}

/** `?tiles=<json>`: the mount option `tiles` (decision 212), e.g. `?tiles={"maxCols":4}`. */
function tilesAsked(): TileOptions | undefined {
  return jsonAsked("tiles", isPlainObject, "is not a JSON object");
}

/**
 * `?confirm=<json>`: the mount option `confirm` (decision 265), e.g.
 * `?confirm={"allow":[{"caller":"external","tools":"*"}]}`.
 */
function confirmAsked(): AutoAllowPolicy | undefined {
  return jsonAsked("confirm", isAutoAllowPolicy, "is not a valid auto-allow policy");
}

const isDock = (value: unknown): value is ShellDock =>
  isPlainObject(value) &&
  ["bottom", "placeholder"].every((key) => ["undefined", "boolean"].includes(typeof value[key]));

/** `?dock=bottom` or `?dock=<json>`: the mount option `dock` (decision 239). */
function dockAsked(): ShellDock | undefined {
  if (param("dock")?.trim() === "bottom") return { bottom: true };
  return jsonAsked("dock", isDock, "is neither 'bottom' nor a JSON object");
}

const isTransfer = (value: unknown): value is ShellTransfer =>
  isPlainObject(value) &&
  ["import", "export"].every((key) => ["undefined", "boolean"].includes(typeof value[key]));

/** `?transfer=<json>`: the mount option `transfer` (decision 325), e.g. `?transfer={"import":false}`. */
function transferAsked(): ShellTransfer | undefined {
  return jsonAsked("transfer", isTransfer, "is not a JSON object of booleans");
}

/**
 * `?manages=false`: the local directory as an app's own that does not let users manage workspaces
 * (decision 324), as the mount option `directory`.
 */
function directoryAsked(): Pick<MountOptions, "directory"> {
  if (param("manages") !== "false") return {};
  return { directory: { ...createLocalWorkspaceDirectory(), manages: () => false } };
}

/**
 * `?builtInTypes=<type>,<type>`: the mount option `builtInTypes: false`, with only these built-in
 * types, which the host page registers before the mount (decision 323), e.g.
 * `?builtInTypes=container,note,link`.
 */
export function builtInTypesAsked(): readonly string[] | undefined {
  return listAsked("builtInTypes");
}

/** `?webmcpTools=<origin>,<origin>`: the mount option `webmcpTools` (decision 308), its `fromOrigins`. */
function webmcpToolsAsked(): WebMcpToolsOptions | undefined {
  const fromOrigins = listAsked("webmcpTools");
  return fromOrigins && { fromOrigins };
}

/** The mount options the parameters above ask for. */
export function optionsAsked(): MountOptions {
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
  const transfer = transferAsked();
  return {
    ...directoryAsked(),
    ...(builtInTypesAsked() ? { builtInTypes: false } : {}),
    ...(maxLoaded === undefined ? {} : { maxLoaded }),
    ...(rootTypes ? { rootTypes } : {}),
    ...(flags ? { flags } : {}),
    ...(chrome ? { chrome } : {}),
    ...(motionScale === undefined ? {} : { motionScale }),
    ...(tiles ? { tiles } : {}),
    ...(confirm ? { confirm } : {}),
    ...(webmcpTools ? { webmcpTools } : {}),
    ...(strings ? { strings } : {}),
    ...(locale ? { locale } : {}),
    ...(dock ? { dock } : {}),
    ...(transfer ? { transfer } : {}),
  };
}
