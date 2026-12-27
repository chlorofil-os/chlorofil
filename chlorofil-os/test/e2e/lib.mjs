/**
 * Shared helpers for the ChloroFilOS browser suites. Plain Node ESM on the `playwright` library
 * bundled with @playwright/test, run by Vitest (vitest.config.e2e.mjs). `BASE_URL` is the dev
 * server the global setup starts (setup.mjs).
 */
import { chromium } from "@playwright/test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { createServer } from "node:net";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";
import { shellHosts } from "./hosts.mjs";
import { parkPointer } from "./pointer.mjs";
import { bridgeContext, bridgePage } from "./wcBridge.mjs";
import { PASS, RUN_DIR, RUN_KEY, STARTED, say } from "./worker.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const APP = join(HERE, "..", "..");
export const REPO = join(APP, "..");
export const OUT = join(HERE, "out");
export const FIXTURES = join(HERE, "fixtures");
/** Builds made by setup.mjs before the suites start (variants, Rose theme, className story). */
export const BUILDS = join(OUT, "builds");
if (!process.env.E2E_BASE_URL)
  throw new Error("E2E_BASE_URL is not set: run the suites through `npm run test:e2e`");
/** The dev server's URL (setup.mjs; Vitest sets `BASE_URL` itself, to Vite's `base`). */
export const BASE_URL = process.env.E2E_BASE_URL;
export const BASELINE_PATH = join(FIXTURES, "baseline-storage.txt");
export const BASELINE_SHA256 = "1f4010c0f49751d725272c8dd4379f542522c67d6540f7b3d4a98ad4a1693574";
export const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

mkdirSync(OUT, { recursive: true });

/** The page path of the shell host this process runs on (`suiteShell`); `""` is the React host. */
let shellPath = "";
/** Whether this suite reaches the Web Components host through wcBridge.mjs (`suiteShell`). */
let bridged = false;

/**
 * The one shell host this suite process runs on (spec 10-shell-conformance §1, decision 228), as
 * `{ id, path }`: `shellHosts(defaults)`, so `E2E_SHELL` when set. With more than one host the
 * suite runs once per host, one after another in this process: this run takes the first and sets
 * E2E_SHELL to it, and the config's stub loads the suite again for each of the others
 * (worker.mjs `PASS`). Sets the page `appUrl` and `openStage` open.
 */
export async function suiteShell(defaults = ["react"]) {
  const [first, ...rest] = shellHosts(defaults);
  if (rest.length) {
    PASS.pending.push(...rest.map((h) => h.id));
    PASS.shell = first.id;
    process.env.E2E_SHELL = first.id;
  }
  shellPath = first.path;
  bridged = first.id === "wc" && !defaults.includes("wc");
  console.log(`INFO  shell host: ${first.id}`);
  return first;
}

/**
 * The URL of the current shell host's page (`suiteShell`) followed by `suffix` (a hash or query).
 */
export const appUrl = (suffix = "") => BASE_URL + shellPath + suffix;

export const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/** Reads the baseline as UTF-8 and verifies the input file itself before any test runs. */
export function readBaseline() {
  const buf = readFileSync(BASELINE_PATH);
  const got = sha256(buf);
  if (got !== BASELINE_SHA256)
    throw new Error(`baseline sha256 ${got} != ${BASELINE_SHA256} (${BASELINE_PATH})`);
  return buf.toString("utf8");
}

/**
 * Runs `cmd` in bash from `cwd` for a check that it prints nothing: `ok` only when stdout and
 * stderr are empty and the exit status is 0 or 1 (grep's "no match"), so a command that could not
 * run (a wrong path, a missing tool) is a failure, not "nothing found".
 */
export function printsNothing(cmd, cwd = REPO) {
  const r = spawnSync("bash", ["-c", cmd], { cwd, encoding: "utf8" });
  const out = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim();
  return {
    ok: out === "" && (r.status === 0 || r.status === 1),
    detail: out
      ? out.split("\n").slice(0, 5).join(" | ").slice(0, 400)
      : `empty (exit ${r.status})`,
  };
}

/* ------------------------------------------------------------------ reporting */

/**
 * Copies into the run folder's `<suite>/screenshots` the PNGs this suite wrote directly in
 * test/e2e/out, and prod-visual's report pages and screenshots. With `E2E_JOBS` above 1 a PNG a
 * suite running beside it wrote in that time is copied too (the names carry no suite).
 */
function keepScreenshots() {
  const recordDir = join(RUN_DIR, RUN_KEY);
  const shots = join(recordDir, "screenshots");
  for (const file of readdirSync(OUT)) {
    const path = join(OUT, file);
    if (file.endsWith(".png") && statSync(path).mtimeMs >= STARTED - 1000) {
      mkdirSync(shots, { recursive: true });
      cpSync(path, join(shots, file));
    }
  }
  const report = join(OUT, "prod-visual");
  if (RUN_KEY === "prod-visual" && existsSync(report))
    cpSync(report, join(recordDir, "prod-visual"), { recursive: true });
}

/**
 * A suite's reporter: `record` and `check` note a check's result, `finish` ends the suite. Each
 * noted check becomes a Vitest test under `suite` (its detail the failure message; `suite (host)`
 * when the suite runs once per host); the result line also goes to the run folder as
 * `<suite>.json` for the run's summary (setup.mjs).
 */
export function createReporter(suite) {
  const results = [];
  const record = (id, ok, detail = "") => {
    results.push({ id, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"}  ${id}${detail ? `  — ${detail}` : ""}`);
    return ok;
  };
  /** Runs fn; a throw, or a check that returns no result, counts as FAIL with the reason. */
  const evaluate = async (fn) => {
    try {
      const r = await fn();
      if (r === true) return { ok: true, detail: "" };
      if (r === false) return { ok: false, detail: "" };
      if (r === undefined || r === null)
        return { ok: false, detail: "the check returned no result" };
      return { ok: !!r.ok, detail: r.detail ?? "" };
    } catch (e) {
      return { ok: false, detail: `threw: ${String(e?.message ?? e).split("\n")[0]}` };
    }
  };
  const check = async (id, fn) => {
    const { ok, detail } = await evaluate(fn);
    return record(id, ok, detail);
  };
  const info = (msg) => console.log(`INFO  ${msg}`);
  const finish = () => {
    const failed = results.filter((r) => !r.ok);
    const summary =
      `${suite}: ${results.length - failed.length}/${results.length} passed` +
      (failed.length ? `; failed: ${failed.map((f) => f.id).join(", ")}` : "");
    const title = PASS.shell ? `${suite} (${PASS.shell})` : suite;
    PASS.rows.push({ code: failed.length ? 1 : 0, summary, count: results.length });
    const code = Math.max(...PASS.rows.map((row) => row.code));
    const seconds = Math.round((Date.now() - STARTED) / 1000);
    const line = `${RUN_KEY} exit=${code} ${seconds}s :: ${PASS.rows.map((row) => row.summary).join(" | ")}`;
    console.log(`\n${summary}`);
    if (!PASS.pending.length) say(line);
    if (RUN_DIR) {
      writeFileSync(
        join(RUN_DIR, `${RUN_KEY}.json`),
        JSON.stringify({ name: RUN_KEY, code, line }),
      );
      if (process.env.E2E_RECORDING) keepScreenshots();
    }
    describe(title, () => {
      for (const { id, ok, detail } of results) {
        it(id, () => {
          if (!ok) throw new Error(detail || "failed");
        });
      }
      if (results.length > 0) return;
      const none = !PASS.pending.length && PASS.rows.every((row) => row.count === 0);
      it(none ? "no check ran" : "no check selected", () => {
        if (!none) return;
        const only = process.env.ONLY;
        throw new Error(only ? `ONLY=${only} matches no check` : "the suite recorded no check");
      });
    });
  };
  return { check, record, info, finish, results };
}

/* ------------------------------------------------------------------ browser */

/**
 * Headless Chromium, headed with `E2E_HEADED=1` (needs a display: `xvfb-run -a`, or a VNC desktop,
 * whose pointer is parked first so it takes no part in the run, pointer.mjs).
 * `channel: "chromium"` runs full Chromium in new-headless mode instead of the headless shell, for
 * APIs the shell lacks (notification permission, so `showNotification`). Every context lists
 * `E2E_WORKSPACE` first (`prepareE2eStorage`) unless `e2eWorkspace: false` (a suite that checks the
 * directory from empty).
 */
export async function launch({ e2eWorkspace = true, ...options } = {}) {
  const headless = process.env.E2E_HEADED !== "1";
  if (!headless) await parkPointer();
  const browser = await chromium.launch({ headless, ...options });
  if (!e2eWorkspace) return browser;
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (...args) => {
    const context = await newContext(...args);
    const newPage = context.newPage.bind(context);
    let listed = false;
    context.newPage = async (...pageArgs) => {
      if (!listed) {
        listed = true;
        await context.addInitScript(prepareE2eStorage, {
          directoryKey: DIRECTORY_KEY,
          activeKey: ACTIVE_WORKSPACE_KEY,
          workspaceKey: V3_KEY,
          deviceKey: DEVICE_KEY,
          deviceFields: DEVICE_FIELDS,
          id: E2E_WORKSPACE,
        });
        if (bridged) await bridgeContext(context);
      }
      const page = await newPage(...pageArgs);
      if (bridged) await bridgePage(page);
      return page;
    };
    return context;
  };
  return browser;
}

/**
 * The init script every context `launch` makes adds before its first page, so after the suite's
 * own (which may clear or seed storage; decision 250), on a top-level page: an origin with no local
 * directory yet lists `E2E_WORKSPACE` under tenant `local` (nothing stored for it unless the suite
 * seeded `V3_KEY`) as the last active one, so `V3_KEY` is the workspace a page opens; device prefs
 * a suite seeded in `V3_KEY`'s `ui` move to `DEVICE_KEY`, where the boot reads them. `ui.theme`
 * stays (a stored workspace needs one, spec 06-persistence-sync §2.2) and is copied only while
 * `DEVICE_KEY` has no theme, so the theme every save writes back never overrides the device's on
 * a reload.
 */
function prepareE2eStorage({ directoryKey, activeKey, workspaceKey, deviceKey, deviceFields, id }) {
  if (window !== window.top) return;
  try {
    if (localStorage.getItem(directoryKey) === null) {
      const at = "2026-01-01T00:00:00.000Z";
      const entry = { id, title: "ChloroFilOS Workspace", createdAt: at, openedAt: at };
      localStorage.setItem(directoryKey, JSON.stringify([entry]));
      if (localStorage.getItem(activeKey) === null) localStorage.setItem(activeKey, id);
    }
    const stored = JSON.parse(localStorage.getItem(workspaceKey) ?? "null");
    const ui = stored?.ui;
    if (!ui || typeof ui !== "object") return;
    const device = JSON.parse(localStorage.getItem(deviceKey) ?? "{}");
    const fields = deviceFields.filter((f) => f in ui && !(f === "theme" && "theme" in device));
    if (fields.length === 0) return;
    const moved = Object.fromEntries(fields.map((f) => [f, ui[f]]));
    const removed = fields.filter((f) => f !== "theme");
    if (removed.length > 0) {
      for (const f of removed) delete ui[f];
      localStorage.setItem(workspaceKey, JSON.stringify(stored));
    }
    localStorage.setItem(deviceKey, JSON.stringify({ ...device, ...moved }));
  } catch {
    return;
  }
}

/**
 * `V3_KEY`'s stored workspace as JSON with the device prefs (`DEVICE_KEY`) folded into its `ui`,
 * as one workspace stored them before decision 250; null while nothing is stored.
 */
export const readStored = (page) =>
  page.evaluate(
    ([workspaceKey, deviceKey]) => {
      const raw = localStorage.getItem(workspaceKey);
      if (raw === null) return null;
      const stored = JSON.parse(raw);
      const device = JSON.parse(localStorage.getItem(deviceKey) ?? "{}");
      return JSON.stringify({ ...stored, ui: { ...stored.ui, ...device } });
    },
    [V3_KEY, DEVICE_KEY],
  );

export const frames = (page, n = 1) =>
  page.evaluate(
    (n) =>
      new Promise((res) => {
        const step = (k) => (k === 0 ? res() : requestAnimationFrame(() => step(k - 1)));
        step(n);
      }),
    n,
  );

/**
 * Waits until no finite animation runs in the document or any shadow root (card-move glides,
 * decision 190; drag snap-backs; zooms; colour transitions), then 2 frames. One frame first, so a
 * just-triggered transition exists. Infinite animations (spinners) are ignored; the shadow roots
 * are walked because `document.getAnimations()` misses the Web Components shell's. Returns
 * whether it settled: after `timeout` ms it gives up quietly and leaves the verdict to the caller's
 * assertions.
 */
export async function settleAnimations(page, timeout = 3000) {
  await frames(page, 1);
  const settled = await page
    .waitForFunction(
      () => {
        const roots = [document];
        for (let i = 0; i < roots.length; i++) {
          for (const el of roots[i].querySelectorAll("*")) {
            if (el.shadowRoot) roots.push(el.shadowRoot);
          }
        }
        return roots.every((r) =>
          r
            .getAnimations()
            .every(
              (a) =>
                a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity,
            ),
        );
      },
      null,
      { timeout },
    )
    .then(
      () => true,
      () => false,
    );
  await frames(page, 2);
  return settled;
}

/**
 * A console message's text; a resource load error names the resource URL, which Chromium leaves
 * out.
 */
function consoleText(m) {
  const text = m.text();
  const at = m.location()?.url;
  return at && text.startsWith("Failed to load resource") ? `${text} — ${at}` : text;
}

/** Console errors/pageerrors fail; warnings are listed but do not fail. */
export function consoleCheck(reporter, log, id = "console: no errors or pageerrors") {
  const errors = log.filter((l) => l.kind !== "console.warning");
  const warnings = log.filter((l) => l.kind === "console.warning");
  for (const w of warnings) reporter.info(`console.warning: ${w.text.slice(0, 300)}`);
  for (const e of errors) reporter.info(`${e.kind}: ${e.text.slice(0, 500)}`);
  reporter.record(
    id,
    errors.length === 0,
    `${errors.length} error(s), ${warnings.length} warning(s)`,
  );
}

/* ================================================================== Stage UI (current key) */

/** The workspace every e2e context lists first (`launch`, decision 250). */
export const E2E_WORKSPACE = "e2e-ws";
/** Tenant `local`'s directory and last active workspace keys (spec 06-persistence-sync §1.4). */
export const DIRECTORY_KEY = "chlorofil:tenant:local:workspaces";
export const ACTIVE_WORKSPACE_KEY = "chlorofil:tenant:local:workspaces:active";
/** `E2E_WORKSPACE`'s stored document and audit log. */
export const V3_KEY = `chlorofil:workspace:${E2E_WORKSPACE}`;
export const E2E_AUDIT_KEY = `chlorofil:audit:${E2E_WORKSPACE}`;
/**
 * Card `id`'s canonical hash in `E2E_WORKSPACE` (spec 05-shell §2.5): every hash carries the
 * workspace since decision 250, and `#/` and `#/c/<id>` are rewritten to it.
 */
export const cardHash = (id) => `#/w/${E2E_WORKSPACE}${id === "root" ? "" : `/c/${id}`}`;
/** The device prefs (spec 06-persistence-sync §1.4) and the `ui` fields they hold. */
export const DEVICE_KEY = "chlorofil:device";
export const DEVICE_FIELDS = [
  "theme",
  "shellLayout",
  "panelVisible",
  "panelWidth",
  "collapsedSections",
  "dockWidth",
  "dockHeight",
  "singleKeys",
  "debugModes",
  "toolApprovals",
];
const SEED_MARK = "__pw_seeded__";

/** Attaches console/pageerror capture (errors + warnings) to a page. */
export function captureConsole(page, log, tag = "") {
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      log.push({ kind: `console.${m.type()}`, text: `${tag}${consoleText(m)}`, url: page.url() });
  });
  page.on("pageerror", (e) =>
    log.push({ kind: "pageerror", text: `${tag}${String(e?.stack ?? e)}` }),
  );
}

/**
 * Stage context: `seeds` ({ key: string }) are written to localStorage once per *context*
 * (guarded by a localStorage marker, so reloads and second pages in the same context do not
 * re-seed — unlike openApp's per-tab window.name guard). Returns { context, page, newPage }.
 * `hash` is appended to the shell host's page URL (`appUrl`) for the first page.
 */
export async function openStage(
  browser,
  { seeds = {}, consoleLog, permissions, initScripts = [], hash = "", viewport, setup } = {},
) {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 800 } });
  if (setup) await setup(context);
  if (permissions)
    await context.grantPermissions(permissions, { origin: new URL(BASE_URL).origin });
  await context.addInitScript(
    ({ seeds, origin, mark }) => {
      if (location.origin !== origin) return;
      if (localStorage.getItem(mark) !== null) return;
      for (const [k, v] of Object.entries(seeds)) localStorage.setItem(k, v);
      localStorage.setItem(mark, "1");
    },
    { seeds, origin: new URL(BASE_URL).origin, mark: SEED_MARK },
  );
  for (const s of initScripts) await context.addInitScript(s);
  const log = consoleLog ?? [];
  let n = 0;
  const newPage = async (h = "") => {
    const p = await context.newPage();
    captureConsole(p, log, `[page${++n}] `);
    await p.goto(appUrl(h), { waitUntil: "load" });
    await settleStage(p);
    return p;
  };
  const page = await newPage(hash);
  return { context, page, newPage, log };
}

/** Stage is up: exactly the <main> rendered, two frames passed. */
export async function settleStage(page) {
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  await frames(page, 2);
}

export async function reloadStage(page) {
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
}

/** id of the card on the stage. */
export const stageId = (page) => page.locator("main").getAttribute("data-chlorofil-card");

/** Waits until the stage shows `id`; returns the id actually shown. */
export async function waitStage(page, id, timeout = 3000) {
  try {
    await page.waitForFunction(
      (id) => document.querySelector("main")?.getAttribute("data-chlorofil-card") === id,
      id,
      { timeout },
    );
  } catch {}
  await frames(page, 2);
  return stageId(page);
}

export const readKey = (page, key) => page.evaluate((k) => localStorage.getItem(k), key);

/* ================================================================== Baseline seed */

/**
 * Baseline tree (fixtures/baseline-storage.txt) in the current persisted shape: `state`
 * stripped from every node, no schemaVersion, ui with only the required fields plus `ui` extras
 * (panelVisible / shellLayout only when a check needs them).
 */
export function seedFromBaseline(json, ui = {}) {
  const s = JSON.parse(json);
  /**
   * Every card carries type, data and autoTitle (a stored card without them is invalid).
   */
  const strip = (n) => ({
    id: n.id,
    title: n.title,
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: n.capabilities ?? {},
    children: n.children.map(strip),
  });
  return JSON.stringify({
    tree: strip(s.tree),
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark", ...ui },
  });
}

const DIST_TYPES = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
};

/** openStage `setup`: serves a built dist directory for BASE_URL's origin via context.route. */
export const serveDist = (dir) => async (context) => {
  if (!existsSync(join(dir, "index.html")))
    throw new Error(`no build at ${dir} (run the suite through npm run test:e2e)`);
  await context.route(`${new URL(BASE_URL).origin}/**`, (route) => {
    let p = new URL(route.request().url()).pathname;
    if (p === "/" || !existsSync(join(dir, p))) p = "/index.html";
    route.fulfill({
      status: 200,
      contentType: DIST_TYPES[extname(p)] ?? "application/octet-stream",
      body: readFileSync(join(dir, p)),
    });
  });
};

/* ================================================================== Plus menu */

/**
 * Plus (spec 05-shell §4.2) in `scope`: clicks "Add card"; with more than one addable type it opens
 * the "Add card" menu, where `label` is chosen. Returns true when the menu was used.
 */
export async function plusAdd(page, scope, label = "Card") {
  await scope.getByRole("button", { name: "Add card", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Add card" });
  if (
    !(await menu.waitFor({ timeout: 800 }).then(
      () => true,
      () => false,
    ))
  )
    return false;
  await menu.getByRole("menuitem", { name: label, exact: true }).click();
  return true;
}

/* ================================================================== small shared helpers */

/** Resolves after `ms` milliseconds. */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** JSON.stringify, short. */
export const J = JSON.stringify;

/** Whether two pixel sizes agree within a pixel (stretched tile tracks are fractional). */
export const nearPx = (a, b) =>
  typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1;

/**
 * The first track width and the column gap (px) of the tile grid holding the element `locator`
 * resolves to, across shadow roots (decision 218: tracks stretch from `--chlorofil-tile-column`),
 * plus `span(n)`, the width of `n` tracks and the gaps between them.
 */
export async function tileTrack(locator) {
  const { col, gap } = await locator.evaluate((el) => {
    let grid = null;
    for (let node = el; node && !grid; node = node.getRootNode().host ?? null) {
      grid = node.closest("[data-tile-grid]");
    }
    const g = grid ? getComputedStyle(grid) : null;
    return {
      col: g ? parseFloat(g.gridTemplateColumns.split(" ")[0]) : NaN,
      gap: g ? parseFloat(g.columnGap) : NaN,
    };
  });
  return { col, gap, span: (n) => n * col + (n - 1) * gap };
}

/**
 * Polls `fn` every `step` ms until it returns a truthy value or `timeout` ms have passed, and
 * returns the last value. With `swallow` a throw or rejection of `fn` counts as `undefined`;
 * without it, it propagates.
 */
async function poll(fn, timeout, step, swallow) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = swallow
      ? await Promise.resolve()
          .then(fn)
          .catch(() => undefined)
      : await fn();
    if (v || Date.now() > end) return v;
    await sleep(step);
  }
}

/** A suite's `until(fn, timeout, step)` with its own defaults (see `poll`). */
export const untilWith =
  ({ timeout, step = 50, swallow = true }) =>
  (fn, t = timeout, s = step) =>
    poll(fn, t, s, swallow);

/** `until(fn, timeout = 4000, step = 50)`: a throw or rejection of `fn` counts as no value. */
export const until = untilWith({ timeout: 4000 });

/**
 * Builds a suite's registry-call wrapper `call(page, name, args, caller = "ui")`: runs `callTool`
 * on the registry the page expression `registry` evaluates to and returns `{ isError, text }`,
 * then `code` (the structured content's code, when `code` is set), then the structured content
 * under `key` (none when `key` is null; `?? null` unless `raw`). `args` defaults to `{}`, or to
 * `undefined` with `argsDefault: false`.
 */
export function registryCall({
  registry = "window.__chlorofil.registry",
  key = "data",
  raw = false,
  code = false,
  argsDefault = true,
} = {}) {
  return (page, name, args = argsDefault ? {} : undefined, caller = "ui") =>
    page.evaluate(
      async ([n, a, c, expr, k, rawContent, withCode]) => {
        const r = await (0, eval)(expr).callTool(n, a, c);
        const out = { isError: !!r.isError, text: r.content[0]?.text ?? "" };
        if (withCode) out.code = r.structuredContent?.code ?? null;
        if (k) out[k] = rawContent ? r.structuredContent : (r.structuredContent ?? null);
        return out;
      },
      [name, args, caller, registry, key, raw, code],
    );
}

/** id of the card on the stage (the first `main[data-chlorofil-card]`). */
export const stageOf = (page) =>
  page.locator("main[data-chlorofil-card]").first().getAttribute("data-chlorofil-card");

/** A free TCP port on 127.0.0.1. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

const BUILD_TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

/**
 * Serves the build in `dir` on a free 127.0.0.1 port (unknown paths fall back to index.html);
 * returns `{ url, close }`.
 */
export async function serveBuild(dir) {
  if (!existsSync(join(dir, "index.html"))) {
    throw new Error(`no build at ${dir} (run the suite through npm run test:e2e)`);
  }
  const server = createHttpServer((req, res) => {
    let path = new URL(req.url ?? "/", "http://x").pathname;
    if (path === "/" || !existsSync(join(dir, path))) path = "/index.html";
    res.writeHead(200, {
      "Content-Type": BUILD_TYPES[extname(path)] ?? "application/octet-stream",
    });
    res.end(readFileSync(join(dir, path)));
  });
  const at = await freePort();
  await new Promise((resolve) => server.listen(at, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${at}/`, close: () => server.close() };
}
