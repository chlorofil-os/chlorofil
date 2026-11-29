/**
 * Phase 9c — one `counter` demo card type per framework (Vue, Svelte, Solid, Lit). Exit criteria
 * 3–6 of plan phase 9 (Angular dropped, decision 88).
 * IDs: C3* = criterion 3 on the dev server (the demo types are registered only in dev builds);
 * C4*–C6* = criteria 4–6 on the `demo` build setup.mjs makes (test/e2e/out/builds/demo: the production
 * build with the dev-only demo registration switched on, served from disk via context.route), so
 * chunks are production ones; C4a also reads chlorofil-os/dist (the plain
 * production build); S1 = the Vue adapter's error and container rules on that build. C5's heap
 * check is a proxy for a heap snapshot: after a forced GC, CDP
 * `Runtime.queryObjects` lists every live HTMLElement (and the element prototypes, skipped), and
 * none may be a detached demo view container or an element a demo view rendered (template
 * content, in its inert document, is not counted: Lit and Svelte cache parsed templates by design).
 * Usage: npm run test:e2e -- framework-counters-criteria   (env: ONLY=C3,C4,S1,C5,C6, DEBUG=1)
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  APP,
  BUILDS,
  V3_KEY,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  reloadStage,
  serveDist,
  waitStage,
  J,
  sleep,
} from "./lib.mjs";

const R = createReporter("framework-counters-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
const DEMO_BUILD = join(BUILDS, "demo");
const DIST = join(APP, "dist");

/* ------------------------------------------------------------------ seed */
let k = 0;
const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
const card = (title, type, data, children = []) => ({
  id: uid(),
  title,
  type,
  data,
  autoTitle: false,
  capabilities: {},
  children,
});
const FRAMEWORKS = ["vue", "svelte", "solid", "lit"];
const DEMOS = Object.fromEntries(
  FRAMEWORKS.map((f) => [f, card(`${f} demo`, `demo-${f}`, { count: 0 })]),
);
const BOX = card("Framework demos", "container", {}, Object.values(DEMOS));
const NOTE = card("Plain note", "note", { text: "React only" });
const SEED = JSON.stringify({
  tree: {
    id: "root",
    title: "Workspace",
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: { canDelete: false, canResize: false, canMove: false },
    children: [NOTE, BOX],
  },
  ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
});
/** Root..parent of a demo card: root, "Framework demos". */
const DEMO_PATH_LENGTH = 2;

/* ------------------------------------------------------------------ helpers */
const thumbSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const viewSel = (id, size) => `[data-chlorofil-card="${id}"][data-size="${size}"]`;
const titleBar = (page) => page.locator("main > header");
/** Mounted views, and the visible card frames (stage, tiles, icon tiles) they sit in. */
const mountedViews = (page) =>
  page.evaluate(() => ({
    views: document.querySelectorAll("[data-chlorofil-card][data-size]").length,
    frames: document.querySelectorAll("[data-chlorofil-card]:not([data-size])").length,
  }));

async function criterion(name, opts, body) {
  if (!want(name)) return;
  let c;
  try {
    c = await openStage(browser, { seeds: { [V3_KEY]: SEED }, consoleLog: log, ...opts });
    await body(c);
  } catch (e) {
    R.record(`${name} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

/** Opens `id`'s thumbnail on the stage and waits until the stage shows it. */
async function open(page, id) {
  await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
  await waitStage(page, id);
}

async function zoomOut(page, to = "root") {
  await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
  await waitStage(page, to);
}

/** Waits until every demo thumbnail shows its framework's count text. */
const demoThumbnailsReady = (page) =>
  page.waitForFunction(
    (ids) =>
      ids.every((id) =>
        /Count: \d+/.test(
          document.querySelector(`[data-chlorofil-card="${id}"][data-size="thumbnail"]`)
            ?.textContent ?? "",
        ),
      ),
    Object.values(DEMOS).map((d) => d.id),
    { timeout: 10000 },
  );

const fullText = (page, id, what) =>
  page.locator(`${viewSel(id, "full")} [data-demo="${what}"]`).innerText({ timeout: 10000 });

/** The stored count of a demo card, once it equals `want` (or the last stored value). */
async function storedCount(page, id, want) {
  await page
    .waitForFunction(
      ([key, id, want]) => {
        const find = (n) => (n.id === id ? n : (n.children.map(find).find(Boolean) ?? null));
        try {
          return find(JSON.parse(localStorage.getItem(key)).tree)?.data.count === want;
        } catch {
          return false;
        }
      },
      [V3_KEY, id, want],
      { timeout: 4000 },
    )
    .catch(() => {});
  return page.evaluate(
    ([key, id]) => {
      const find = (n) => (n.id === id ? n : (n.children.map(find).find(Boolean) ?? null));
      return find(JSON.parse(localStorage.getItem(key) ?? "null")?.tree ?? { children: [] })?.data
        .count;
    },
    [V3_KEY, id],
  );
}

/** The JS files in a build's assets/ with their contents. */
function assets(dir) {
  const at = join(dir, "assets");
  if (!existsSync(at))
    throw new Error(`no build at ${dir} (run the suite through npm run test:e2e)`);
  return readdirSync(at)
    .filter((f) => f.endsWith(".js"))
    .map((f) => {
      const body = readFileSync(join(at, f));
      return { file: f, body };
    });
}

/** Strings each runtime keeps through minification: in its chunk, never in the main chunk. */
const MARKERS = {
  vue: "__vue_app__",
  svelte: "svelte.dev/e/",
  solid: "observerSlots",
  lit: "litElementVersions",
};
const RUNTIME_RE = /runtime-(vue|svelte|solid|lit)-[\w-]+\.js$/;
const VIEW_RE = /(vue|svelte|solid|lit)\.view-[\w-]+\.js$/;

/** The chunks index.html loads up front: its module script and modulepreload links. */
function entryChunks(dir) {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  return [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((m) => m[1]);
}

/**
 * Loads every demo view once on the dev server, so a late dependency optimisation (which reloads
 * open pages) cannot land in the middle of C3.
 */
async function warmDevServer() {
  const c = await openStage(browser, { seeds: { [V3_KEY]: SEED } });
  try {
    await open(c.page, BOX.id);
    await demoThumbnailsReady(c.page);
    for (const f of FRAMEWORKS) {
      await open(c.page, DEMOS[f].id);
      await fullText(c.page, DEMOS[f].id, "count");
      await zoomOut(c.page, BOX.id);
    }
  } catch (e) {
    R.info(`dev-server warm-up: ${String(e?.message ?? e).split("\n")[0]}`);
  } finally {
    await c.context.close().catch(() => {});
  }
}

if (want("C3")) await warmDevServer();

await criterion("C3", {}, async ({ page }) => {
  await open(page, BOX.id);
  await demoThumbnailsReady(page);
  const boxes = await Promise.all(
    Object.values(DEMOS).map((d) => page.locator(thumbSel(d.id)).boundingBox()),
  );
  const overlap = boxes.some((a, i) =>
    boxes.some(
      (b, j) =>
        i < j &&
        a &&
        b &&
        a.x < b.x + b.width &&
        b.x < a.x + a.width &&
        a.y < b.y + b.height &&
        b.y < a.y + a.height,
    ),
  );
  const thumbs = await Promise.all(
    FRAMEWORKS.map((f) => page.locator(viewSel(DEMOS[f].id, "thumbnail")).innerText()),
  );
  await R.check(
    'C3a the four demo cards side by side under "Framework demos": four visible, non-overlapping thumbnails, each its framework\'s "Count: 0"',
    () => ({
      ok:
        boxes.every(Boolean) &&
        !overlap &&
        FRAMEWORKS.every(
          (f, i) => thumbs[i].toLowerCase().startsWith(f) && /Count: 0/.test(thumbs[i]),
        ),
      detail: J({ thumbs, overlap }),
    }),
  );

  const before = {};
  for (const f of FRAMEWORKS) {
    const id = DEMOS[f].id;
    await open(page, id);
    const count0 = await fullText(page, id, "count");
    const path = await fullText(page, id, "path-length");
    const button = page.locator(viewSel(id, "full")).getByRole("button", { name: "Increment" });
    await button.click();
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.textContent?.includes("Count: 1"),
      `${viewSel(id, "full")} [data-demo="count"]`,
      { timeout: 5000 },
    );
    await button.click();
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.textContent?.includes("Count: 2"),
      `${viewSel(id, "full")} [data-demo="count"]`,
      { timeout: 5000 },
    );
    before[f] = { count0, path, count: await fullText(page, id, "count") };
    await zoomOut(page, BOX.id);
  }
  await R.check(
    `C3b each full view: "Count: 0", Increment twice → "Count: 2" (ctx.setData), ctx.path.length ${DEMO_PATH_LENGTH}`,
    () => ({
      ok: FRAMEWORKS.every(
        (f) =>
          before[f].count0.trim() === "Count: 0" &&
          before[f].count.trim() === "Count: 2" &&
          before[f].path.trim() === `ctx.path.length: ${DEMO_PATH_LENGTH}`,
      ),
      detail: J(before),
    }),
  );

  const stored = {};
  for (const f of FRAMEWORKS) stored[f] = await storedCount(page, DEMOS[f].id, 2);
  await reloadStage(page);
  await waitStage(page, BOX.id);
  await demoThumbnailsReady(page);
  const after = {};
  for (const f of FRAMEWORKS)
    after[f] = await page.locator(viewSel(DEMOS[f].id, "thumbnail")).innerText();
  const full = {};
  for (const f of FRAMEWORKS) {
    await open(page, DEMOS[f].id);
    full[f] = (await fullText(page, DEMOS[f].id, "count")).trim();
    await zoomOut(page, BOX.id);
  }
  await R.check(
    'C3c persisted across reload: stored count 2 for each, thumbnails and full views show "Count: 2"',
    () => ({
      ok: FRAMEWORKS.every(
        (f) => stored[f] === 2 && /Count: 2/.test(after[f]) && full[f] === "Count: 2",
      ),
      detail: J({ stored, after, full }),
    }),
  );
});

if (want("C4")) {
  await R.check(
    "C4a plain production build (dist): no demo type and no Vue/Svelte/Solid/Lit chunk or runtime code",
    () => {
      const files = assets(DIST);
      const leaks = files
        .filter(
          (a) =>
            RUNTIME_RE.test(a.file) ||
            VIEW_RE.test(a.file) ||
            a.body.includes("demo-vue") ||
            Object.values(MARKERS).some((m) => a.body.includes(m)),
        )
        .map((a) => a.file);
      return { ok: files.length > 0 && leaks.length === 0, detail: J(leaks) };
    },
  );
  await R.check(
    "C4b demo build: one runtime chunk per framework with its marker; the chunks index.html loads hold no runtime code",
    () => {
      const files = assets(DEMO_BUILD);
      const entry = entryChunks(DEMO_BUILD);
      const runtimes = Object.fromEntries(
        FRAMEWORKS.map((f) => [
          f,
          files.filter((a) => a.file.startsWith(`runtime-${f}-`)).map((a) => a.file),
        ]),
      );
      const marked = FRAMEWORKS.every((f) =>
        files.some((a) => a.file.startsWith(`runtime-${f}-`) && a.body.includes(MARKERS[f])),
      );
      const entryLeaks = files
        .filter((a) => entry.includes(a.file))
        .filter(
          (a) => RUNTIME_RE.test(a.file) || Object.values(MARKERS).some((m) => a.body.includes(m)),
        )
        .map((a) => a.file);
      return {
        ok:
          FRAMEWORKS.every((f) => runtimes[f].length === 1) &&
          marked &&
          entry.length > 0 &&
          entryLeaks.length === 0,
        detail: J({ runtimes, entry, entryLeaks }),
      };
    },
  );
}

const requests = [];
const demoBuild = async (context) => {
  context.on("request", (r) => requests.push(new URL(r.url()).pathname));
  await serveDist(DEMO_BUILD)(context);
};
const frameworkRequests = () =>
  Object.fromEntries(
    FRAMEWORKS.map((f) => [
      f,
      requests.filter((p) => p.includes(`/runtime-${f}-`) || p.includes(`/${f}.view-`)).length,
    ]),
  );

await criterion("C4", { setup: demoBuild }, async ({ page }) => {
  await page.waitForLoadState("networkidle");
  await frames(page, 4);
  const fresh = frameworkRequests();
  const appRequests = requests.length;
  await R.check(
    'C4c fresh load, root with a note and the "Framework demos" thumbnail (React cards only): no Vue/Svelte/Solid/Lit chunk requested',
    () => ({
      ok: appRequests > 0 && FRAMEWORKS.every((f) => fresh[f] === 0),
      detail: J({ fresh, appRequests }),
    }),
  );
  await open(page, BOX.id);
  await demoThumbnailsReady(page);
  for (const f of FRAMEWORKS) {
    await open(page, DEMOS[f].id);
    await fullText(page, DEMOS[f].id, "count");
    await zoomOut(page, BOX.id);
  }
  await zoomOut(page);
  await open(page, BOX.id);
  await demoThumbnailsReady(page);
  const runtime = Object.fromEntries(
    FRAMEWORKS.map((f) => [f, requests.filter((p) => p.includes(`/runtime-${f}-`)).length]),
  );
  const views = Object.fromEntries(
    FRAMEWORKS.map((f) => [f, requests.filter((p) => p.includes(`/${f}.view-`)).length]),
  );
  await R.check(
    "C4d opening the demo container, each demo card and the container again: each runtime chunk (and view chunk) requested exactly once",
    () => ({
      ok: FRAMEWORKS.every((f) => runtime[f] === 1 && views[f] === 1),
      detail: J({ runtime, views }),
    }),
  );
});

/* ------------------------------------------------------------------ C5 (no leaks) */

/** Live HTMLElements after a forced GC: detached demo containers and demo-rendered elements. */
async function detached(cdp, demoIds) {
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
  const proto = await cdp.send("Runtime.evaluate", { expression: "HTMLElement.prototype" });
  const { objects } = await cdp.send("Runtime.queryObjects", {
    prototypeObjectId: proto.result.objectId,
  });
  const { result, exceptionDetails } = await cdp.send("Runtime.callFunctionOn", {
    objectId: objects.objectId,
    functionDeclaration: `function (ids) {
      const element = (e) => {
        try {
          return e.nodeType === 1;
        } catch {
          return false;
        }
      };
      const gone = this.filter((e) => element(e) && !e.isConnected && e.ownerDocument === document);
      return {
        live: this.length,
        detached: gone.length,
        containers: gone.filter((e) => e.hasAttribute("data-size") && ids.includes(e.getAttribute("data-chlorofil-card"))).length,
        rendered: gone.filter((e) => e.hasAttribute("data-demo") || e.localName.startsWith("chlorofil-demo-")).length,
      };
    }`,
    arguments: [{ value: demoIds }],
    returnByValue: true,
  });
  if (exceptionDetails) throw new Error(J(exceptionDetails).slice(0, 400));
  await cdp.send("Runtime.releaseObject", { objectId: objects.objectId });
  await cdp.send("Runtime.releaseObject", { objectId: proto.result.objectId });
  return result.value;
}

{
  const BROKEN = card("Broken Vue", "demo-vue", { count: -1 });
  const VUE = card("Healthy Vue", "demo-vue", { count: 0 });
  const seed = JSON.stringify({
    ...JSON.parse(SEED),
    tree: { ...JSON.parse(SEED).tree, children: [BROKEN, VUE] },
  });
  await criterion(
    "S1",
    { setup: serveDist(DEMO_BUILD), seeds: { [V3_KEY]: seed }, consoleLog: [] },
    async ({ page }) => {
      await open(page, BROKEN.id);
      const failed = await page
        .getByText("This card failed to render")
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      await R.check(
        'S1a demo build: a Vue view that throws while mounting (count -1) shows "This card failed to render" (spec 03-views §1 rule 5; Vue errors rethrown in production)',
        () => ({ ok: failed }),
      );
      await zoomOut(page);
      await open(page, VUE.id);
      await fullText(page, VUE.id, "count");
      const attrs = await page.evaluate(
        (sel) => {
          const container = document.querySelector(sel);
          return {
            container: container?.hasAttribute("data-v-app"),
            child: container?.firstElementChild?.hasAttribute("data-v-app"),
          };
        },
        viewSel(VUE.id, "full"),
      );
      await R.check(
        "S1b fromVue mounts into its own child element: data-v-app on the child, not on the shell's container (spec 03-views §1 rule 1)",
        () => ({ ok: attrs.container === false && attrs.child === true, detail: J(attrs) }),
      );
    },
  );
}

await criterion("C5", { setup: serveDist(DEMO_BUILD) }, async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  const ids = Object.values(DEMOS).map((d) => d.id);
  const counts = [];
  for (let i = 0; i < 10; i++) {
    await open(page, BOX.id);
    await demoThumbnailsReady(page);
    await frames(page, 2);
    const inBox = await mountedViews(page);
    await zoomOut(page);
    await frames(page, 2);
    counts.push([inBox, await mountedViews(page)]);
  }
  await sleep(300);
  const heap = await detached(cdp, ids).catch((e) => ({ error: String(e?.message ?? e) }));
  await R.check(
    "C5a zoom in and out of the demo container 10×: mounted views ([data-chlorofil-card][data-size]) = visible cards (frames) every time (container: 1 full + 4 thumbnails; root: 1 full + 2 thumbnails + 4 icons in the container's thumbnail)",
    () => ({
      ok: counts.every(
        ([a, b]) =>
          a.views === a.frames &&
          a.views === 1 + BOX.children.length &&
          b.views === b.frames &&
          b.views === 1 + 2 + BOX.children.length,
      ),
      detail: J(counts),
    }),
  );
  await R.check(
    "C5b heap proxy after a forced GC: no detached demo view container and no detached element a demo view rendered is alive",
    () => ({ ok: heap.containers === 0 && heap.rendered === 0, detail: J(heap) }),
  );
});

if (want("C6")) {
  let files = [];
  try {
    files = assets(DEMO_BUILD);
  } catch (e) {
    R.record("C6 setup", false, String(e.message));
  }
  const views = files.filter((a) => VIEW_RE.test(a.file));
  /** The chunk's name without its hash. */
  const name = (a) => a.file.match(/^(runtime-\w+|\w+\.view)/)?.[1];
  await R.check(
    "C6b one view chunk per demo card type, apart from its runtime: no runtime code in it (spec 05-shell §10)",
    () => ({
      ok:
        views.length === FRAMEWORKS.length &&
        views.every((a) => !Object.values(MARKERS).some((m) => a.body.includes(m))),
      detail: views.map(name).join(", "),
    }),
  );
}

consoleCheck(R, log);
await browser.close();
R.finish();
