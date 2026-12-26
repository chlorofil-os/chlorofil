/**
 * Phase 8a — public plugin API and iframe app card. Exit criteria of
 * plan phase 8a 1, 1b and 24–32, plus scope checks.
 * IDs: C1, C1b, E24–E32 = exit criteria; S* = scope checks (definition validation, the frame's
 * tool list, "App not responding", tool-input, the Settings paste, the focus ring, the inline SVG
 * icon sanitiser). The sample MCP
 * Apps document is test/e2e/fixtures/mcp-app-sample.html; the vanilla plugin is
 * test/e2e/fixtures/host/tally.ts. E31 (conformant mode) serves the app's main module with
 * `sandboxOrigin` set to this dev server under the other loopback name (the app on 127.0.0.1, the
 * proxy page on localhost).
 * Usage: npm run test:e2e -- plugin-api-apps-criteria   (env: ONLY=C1,E24,..., DEBUG=1)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  FIXTURES,
  OUT,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  launch,
  settleStage,
  waitStage,
  J,
  sleep,
  registryCall,
  untilWith,
} from "./lib.mjs";

const SAMPLE = readFileSync(join(FIXTURES, "mcp-app-sample.html"), "utf8");

/* ------------------------------------------------------------------ seed */
let k = 0;
const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
const card = (title, children = [], extra = {}) => ({
  id: uid(),
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children,
  ...extra,
});
const appData = (extra = {}) => ({
  html: SAMPLE,
  connectDomains: [],
  resourceDomains: [],
  ...extra,
});
const app = (title, extra) => card(title, [], { type: "app", data: appData(extra) });
const seedOf = (children) =>
  JSON.stringify({
    tree: {
      id: "root",
      title: "Workspace",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children,
    },
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
  });

/** The provision tools an iframe app may call besides its own type's (decisions 111, 306). */
const PROVISION_TOOLS = [
  "workspace.notify",
  "workspace.notify.batch",
  "workspace.notify.cancel",
  "workspace.people.list",
];
const R = createReporter("plugin-api-apps-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
/** The sandbox origin of E31: this dev server under the other loopback name. */
const SANDBOX_ORIGIN = BASE_URL.replace("127.0.0.1", "localhost").replace(/\/$/, "");

async function open({ seedJson = null, hash = "", sandbox = false, flags = null } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    acceptDownloads: true,
  });
  if (sandbox || flags) {
    const options = {
      ...(sandbox ? { sandboxOrigin: SANDBOX_ORIGIN } : {}),
      ...(flags ? { flags } : {}),
    };
    await context.route(`${new URL(BASE_URL).origin}/src/main.tsx*`, async (route) => {
      const response = await route.fetch();
      const code = await response.text();
      const body = code.replace(
        /mountChlorofil\(container, options\)/,
        `mountChlorofil(container, ${JSON.stringify(options)})`,
      );
      await route.fulfill({ response, body });
    });
  }
  await context.route("https://example.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>Example</title>" }),
  );
  await context.addInitScript(
    ({ key, value, origin }) => {
      if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
      if (value !== null) localStorage.setItem(key, value);
      localStorage.setItem("__pw_seeded__", "1");
    },
    { key: V3_KEY, value: seedJson, origin: new URL(BASE_URL).origin },
  );
  const page = await context.newPage();
  captureConsole(page, log, `[p${++pageN}] `);
  await page.goto(BASE_URL + hash, { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
  return { context, page };
}

async function block(id, opts, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await open(opts);
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

const call = registryCall({ key: "structured", argsDefault: false });
const checkCall = (page, name, args, caller) =>
  page.evaluate(
    ([n, a, c]) => {
      const r = window.__chlorofil.registry.checkCall(n, a, c);
      return r === true ? true : r.code;
    },
    [name, args, caller],
  );
/** An export file whose tree holds an app card with inline html. */
const htmlExport = () => ({
  format: "chlorofil.workspace",
  exportedAt: new Date().toISOString(),
  tree: JSON.parse(seedOf([app("Imported app")])).tree,
});
const toolNames = (page, caller = "ui") =>
  page.evaluate((c) => window.__chlorofil.registry.listTools(c).map((t) => t.name), caller);
const dataOf = async (page, id) =>
  (await call(page, "workspace.card.get", { cardId: id })).structured?.data;
const shapeOf = (page) =>
  page.evaluate(() => {
    const walk = (n) => ({ id: n.id, type: n.type, children: n.children.map(walk) });
    return JSON.stringify(
      walk(JSON.parse(localStorage.getItem("chlorofil:workspace:e2e-ws")).tree),
    );
  });
const focus = async (page, id) => {
  await call(page, "workspace.nav.focus", { cardId: id });
  return waitStage(page, id);
};
const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const FRAME = "main iframe[data-chlorofil-app]";
/** The sample's document: the frame, or the proxy's inner frame in conformant mode. */
const sample = (page, proxied = false) =>
  proxied ? page.frameLocator(FRAME).frameLocator("iframe") : page.frameLocator(FRAME);
const ready = (doc) => doc.locator("body[data-ready=true]").waitFor({ timeout: 10000 });
const text = (doc, id) => doc.locator(`#${id}`).innerText();
const until = untilWith({ timeout: 4000, swallow: false });
const frameCount = (page) => page.evaluate(() => document.querySelectorAll("iframe").length);

/** Registers a module's export from the dev server (the app's own module instances). */
const registerFrom = (page, url, name) =>
  page.evaluate(
    async ([u, n]) => {
      const mod = await import(u);
      const api = await import("/src/core/pluginApi.ts");
      api.registerCardType(mod[n]);
    },
    [url, name],
  );

{
  const tally = card("Tally one", [], { type: "tally", data: { count: 2 } });
  const box = card("Box", [tally]);
  await block("C1", { seedJson: seedOf([box]) }, async ({ page }) => {
    await registerFrom(page, "/test/e2e/fixtures/host/tally.ts", "tallyType");
    await focus(page, box.id);
    const thumb = await page
      .locator(`${tileSel(tally.id)} [data-tally=thumbnail]`)
      .innerText({ timeout: 3000 });
    await focus(page, tally.id);
    const full = page.locator("main [data-tally=full]");
    const shown = await full.locator("output").innerText({ timeout: 3000 });
    await full.getByRole("button", { name: "Add one" }).click();
    const after = await until(async () => (await full.locator("output").innerText()) === "3");
    await until(() =>
      page.evaluate(() => localStorage.getItem("chlorofil:workspace:e2e-ws").includes('"count":3')),
    );
    await focus(page, "root");
    const icon = await page
      .locator(`${tileSel(box.id)} [data-chlorofil-card="${tally.id}"] svg path`)
      .count();
    await page.reload({ waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry);
    await focus(page, tally.id);
    const unknown = await page.locator("main").innerText();
    const kept = await dataOf(page, tally.id);
    R.record(
      "C1 a vanilla type outside src/cards registers through registerCardType: icon (inline SVG), thumbnail (summary) and full view (action) render; without it the card is Unknown type with its data intact",
      icon > 0 &&
        thumb === "Tally 2" &&
        shown === "2" &&
        after &&
        /Unknown type tally/.test(unknown) &&
        J(kept) === J({ count: 3 }),
      J({ icon, thumb, shown, after, unknown: unknown.slice(0, 400), kept }),
    );
  });
}

await block("C1b", { seedJson: seedOf([]) }, async ({ page }) => {
  await page.evaluate(async (html) => {
    const api = await import("/src/core/pluginApi.ts");
    api.registerCardType(
      api.iframeCardType({
        type: "sample-counter",
        label: "Counter app",
        icon: { name: "app-window" },
        source: { html, connectDomains: [], resourceDomains: [] },
        tools: {
          reset: {
            title: "Reset counter",
            description: "Sets the count to 0.",
            inputSchema: { type: "object", properties: {}, additionalProperties: false },
          },
        },
      }),
    );
  }, SAMPLE);
  const created = await call(page, "workspace.card.create", {
    parentId: "root",
    type: "sample-counter",
  });
  const id = created.structured.id;
  const toolsBefore = (await toolNames(page)).filter((n) => n.startsWith("card.sample-counter."));
  const framesBefore = await frameCount(page);
  await focus(page, id);
  const doc = sample(page);
  await ready(doc);
  const sandbox = await page.locator(FRAME).getAttribute("sandbox");
  const toolsMounted = (await toolNames(page)).filter((n) => n.startsWith("card.sample-counter."));
  await doc.locator("#inc").click();
  await doc.locator("#inc").click();
  const reset = await call(page, "card.sample-counter.reset", { cardId: id });
  const zero = await until(async () => (await text(doc, "count")) === "0");
  await doc.locator("#inc").click();
  await until(async () => (await dataOf(page, id))?.summary?.text === "Count 1");
  await call(page, "workspace.nav.zoomOut", {});
  await waitStage(page, "root");
  const thumb = await page.locator(tileSel(id)).innerText();
  const toolsAfter = (await toolNames(page)).filter((n) => n.startsWith("card.sample-counter."));
  R.record(
    "C1b iframeCardType: full view in a sandboxed iframe, thumbnail from the persisted summary with no iframe, declared tool card.sample-counter.reset only while mounted (and it runs in the app)",
    !toolsBefore.includes("card.sample-counter.reset") &&
      toolsBefore.includes("card.sample-counter.setState") &&
      framesBefore === 0 &&
      sandbox === "allow-scripts" &&
      toolsMounted.includes("card.sample-counter.reset") &&
      !reset.isError &&
      J(reset.structured) === J({ count: 0 }) &&
      zero &&
      /Count 1/.test(thumb) &&
      (await frameCount(page)) === 0 &&
      !toolsAfter.includes("card.sample-counter.reset"),
    J({ toolsBefore, framesBefore, sandbox, toolsMounted, reset, zero, thumb, toolsAfter }),
  );
});

{
  const a = app("App A");
  const b = app("App B");
  const seed = seedOf([a, b]);

  await block("E24", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    const first = await text(doc, "theme");
    const readOnly = await text(doc, "readonly");
    const loaded = await text(doc, "loaded");
    await call(page, "ui.theme.set", { mode: "light" });
    const light = await until(async () => (await text(doc, "theme")) === "light");
    R.record(
      "E24 the sample shows hostContext.theme = dark and readOnly = false (decision 83); after the theme toggle it shows light without a reload",
      first === "dark" && readOnly === "false" && light && (await text(doc, "loaded")) === loaded,
      J({ first, readOnly, light, loaded }),
    );
  });

  await block("E25", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    await ready(sample(page));
    const sandbox = await page.locator(FRAME).getAttribute("sandbox");
    const access = await page.evaluate(() => {
      try {
        void document.querySelector("iframe").contentWindow.document.body;
        return "no throw";
      } catch (e) {
        return e.name;
      }
    });
    R.record(
      'E25 fallback mode: sandbox="allow-scripts" without allow-same-origin; contentWindow.document throws',
      sandbox === "allow-scripts" && access === "SecurityError",
      J({ sandbox, access }),
    );
  });

  await block("E26", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    for (let i = 0; i < 3; i++) await doc.locator("#inc").click();
    await until(async () => (await dataOf(page, a.id))?.summary?.text === "Count 3", 10000);
    await call(page, "workspace.nav.zoomOut", {});
    await waitStage(page, "root");
    const thumb = await page.locator(tileSel(a.id)).innerText();
    const zero = await frameCount(page);
    await sleep(800);
    await page.reload({ waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry);
    await focus(page, a.id);
    const again = sample(page);
    await ready(again);
    const count = await text(again, "count");
    R.record(
      'E26 counter 3, zoom out: the thumbnail shows "Count 3" with the source ("Inline app") and no iframe exists; reload, open: the counter is 3',
      /Count 3/.test(thumb) && /Inline app/.test(thumb) && zero === 0 && count === "3",
      J({ thumb, zero, count }),
    );
  });

  await block("E27", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    const shape = await shapeOf(page);
    const other = J(await dataOf(page, b.id));
    await doc.locator("#other").fill(b.id);
    await doc.locator("#del").click();
    await doc.locator("#write-other").click();
    await until(async () => (await text(doc, "r-del")) && (await text(doc, "r-other")));
    const del = JSON.parse((await text(doc, "r-del")) || "{}");
    const write = JSON.parse((await text(doc, "r-other")) || "{}");
    await sleep(500);
    R.record(
      "E27 tools/call workspace.card.delete and card.app.setState on another app card both get error results; nothing changes",
      del.isError === true &&
        /not available/.test(del.text) &&
        write.isError === true &&
        /outside/i.test(write.text) &&
        (await shapeOf(page)) === shape &&
        J(await dataOf(page, b.id)) === other,
      J({ del, write }),
    );
  });

  await block("E28", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    const mark = log.length;
    await doc.locator("#fetch").click();
    await until(async () => /blocked/.test(await text(doc, "r-fetch")));
    const fetched = await text(doc, "r-fetch");
    const csp = await text(doc, "r-csp");
    const consoleCsp = log
      .slice(mark)
      .some((l) => /Content Security Policy/.test(l.text) && /connect-src/.test(l.text));
    R.record(
      "E28 fetch to example.com is a CSP violation (connect-src 'none'): blocked in the app and reported in the console",
      /blocked/.test(fetched) && consoleCsp,
      J({ fetched, csp, consoleCsp }),
    );
  });

  await block("E29", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    let doc = sample(page);
    await ready(doc);
    await doc.locator("#count").click();
    await until(() => page.evaluate(() => document.activeElement?.tagName === "IFRAME"), 2000);
    await page.keyboard.press("Escape");
    const out = await waitStage(page, "root");
    await focus(page, a.id);
    doc = sample(page);
    await ready(doc);
    await doc.locator("#consume").focus();
    await page.keyboard.press("Escape");
    await sleep(600);
    const stay = await page.locator("main").getAttribute("data-chlorofil-card");
    R.record(
      "E29 Escape inside the frame zooms out (relay); Escape on the consume-Escape box does not",
      out === "root" && stay === a.id,
      J({ out, stay }),
    );
  });

  await block("E30", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page, context }) => {
    const doc = sample(page);
    await ready(doc);
    await doc.locator("#link").click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 3000 });
    const message = await dialog.innerText();
    const [popup] = await Promise.all([
      context.waitForEvent("page", { timeout: 5000 }),
      dialog.getByRole("button", { name: "Allow", exact: true }).click(),
    ]);
    await popup.waitForLoadState("load").catch(() => {});
    const url = popup.url();
    const result = await until(async () => text(doc, "r-link"));
    R.record(
      "E30 ui/open-link: a confirmation shows the URL; Allow opens it in a new tab",
      /https:\/\/example\.com\//.test(message) &&
        url === "https://example.com/" &&
        /"isError":false/.test(result),
      J({ message: message.replace(/\n/g, " | ").slice(0, 200), url, result }),
    );
  });

  await block("E32", { seedJson: seed }, async ({ page }) => {
    await call(page, "card.app.setState", {
      cardId: a.id,
      state: { count: 3 },
      summary: { text: "Count 3", metrics: [{ label: "Clicks", value: 3 }] },
    });
    const exported = await dataOf(page, a.id);
    await page.getByRole("button", { name: "Workspace menu" }).first().click();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 5000 }),
      page.getByRole("menuitem", { name: "Export", exact: true }).click(),
    ]);
    const file = join(OUT, "fxpa-export.json");
    await download.saveAs(file);
    await call(page, "card.app.setState", { cardId: a.id, state: { count: 7 } });
    await page.getByRole("button", { name: "Workspace menu" }).first().click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      page.getByRole("menuitem", { name: "Import…" }).click(),
    ]);
    await chooser.setFiles(file);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Replace" }).click();
    await dialog.waitFor({ state: "detached", timeout: 3000 });
    const imported = await dataOf(page, a.id);
    R.record(
      "E32 Export → Import round-trip keeps the app card's state and summary",
      J(imported?.state) === J({ count: 3 }) &&
        J(imported?.summary) === J(exported?.summary) &&
        imported?.html === SAMPLE,
      J({ state: imported?.state, summary: imported?.summary }),
    );
  });

  await block("S2", { seedJson: seed, hash: `#/c/${a.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    const tools = (await text(doc, "tools")).split(" ");
    await call(page, "card.app.setState", { cardId: a.id, state: { count: 5 } });
    const input = await until(async () => text(doc, "r-input"));
    R.record(
      "S2 the frame's tools/list holds its type's tools plus the provision tools (decision 111), no other workspace.*, no setSource; a ui call of its tool reaches it as tool-input",
      tools.some((n) => n.startsWith("card.app.")) &&
        tools.every((n) => n.startsWith("card.app.") || PROVISION_TOOLS.includes(n)) &&
        !tools.includes("card.app.setSource") &&
        /"count":5/.test(input),
      J({ tools, input }),
    );
    await page.evaluate((id) => {
      void window.__chlorofil.registry.callTool(
        "card.app.setState",
        { cardId: id, state: { count: 9 } },
        "external",
      );
    }, a.id);
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ state: "visible", timeout: 5000 });
    const partial = await until(async () => text(doc, "r-partial"));
    const early = await text(doc, "r-cancelled");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    const cancelled = await until(async () => text(doc, "r-cancelled"));
    const after = await text(doc, "r-input");
    R.record(
      "S2b a call of its tool waiting for confirmation reaches it as tool-input-partial; declined, as tool-cancelled with the reason and no tool-input",
      /"count":9/.test(partial) &&
        !/cardId/.test(partial) &&
        early === "" &&
        /declined/.test(cancelled) &&
        !/"count":9/.test(after),
      J({ partial, early, cancelled, after }),
    );
  });
}

{
  const a = app("Proxied A");
  const b = app("Proxied B");
  await block(
    "E31",
    { seedJson: seedOf([a, b]), hash: `#/c/${a.id}`, sandbox: true },
    async ({ page }) => {
      const doc = sample(page, true);
      await ready(doc);
      const outer = page.locator(FRAME);
      const src = await outer.getAttribute("src");
      const sandbox = await outer.getAttribute("sandbox");
      const dark = await text(doc, "theme");
      await call(page, "ui.theme.set", { mode: "light" });
      const light = await until(async () => (await text(doc, "theme")) === "light");
      for (let i = 0; i < 3; i++) await doc.locator("#inc").click();
      await doc.locator("#other").fill(b.id);
      await doc.locator("#del").click();
      await doc.locator("#write-other").click();
      await until(async () => (await text(doc, "r-del")) && (await text(doc, "r-other")));
      const del = JSON.parse((await text(doc, "r-del")) || "{}");
      const write = JSON.parse((await text(doc, "r-other")) || "{}");
      await until(async () => (await dataOf(page, a.id))?.summary?.text === "Count 3", 10000);
      await call(page, "workspace.nav.zoomOut", {});
      await waitStage(page, "root");
      await page.locator(tileSel(a.id), { hasText: "Count 3" }).waitFor({ timeout: 5000 });
      const thumb = await page.locator(tileSel(a.id)).innerText();
      R.record(
        "E31 conformant mode: the outer frame is the proxy on the sandbox origin with allow-scripts allow-same-origin; theme (E24), counter and thumbnail (E26) and forbidden calls (E27) still pass",
        src === `${SANDBOX_ORIGIN}/sandbox-proxy.html` &&
          sandbox === "allow-scripts allow-same-origin" &&
          dark === "dark" &&
          light &&
          /Count 3/.test(thumb) &&
          (await frameCount(page)) === 0 &&
          del.isError === true &&
          write.isError === true,
        J({ src, sandbox, dark, light, thumb, del, write }),
      );
    },
  );
}

await block("S1", { seedJson: seedOf([]) }, async ({ page }) => {
  const problems = await page.evaluate(async () => {
    const api = await import("/src/core/pluginApi.ts");
    const base = {
      type: "bad-one",
      label: "Bad",
      icon: { name: "folder" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: () => ({}),
      views: { thumbnail: { mount: () => ({}) }, full: { mount: () => ({}) } },
    };
    const attempt = (def) => {
      try {
        api.registerCardType(def)();
        return "registered";
      } catch (e) {
        return e.message;
      }
    };
    return {
      ok: attempt(base),
      noFull: attempt({ ...base, views: { thumbnail: base.views.thumbnail } }),
      badDefault: attempt({ ...base, isValid: () => false }),
      noLabel: attempt({ ...base, label: "" }),
      badThirdParty: (() => {
        try {
          api.iframeCardType({
            type: "x",
            label: "X",
            icon: { name: "folder" },
            source: { src: "http://insecure.example", connectDomains: [], resourceDomains: [] },
          });
          return "built";
        } catch (e) {
          return e.message;
        }
      })(),
    };
  });
  R.record(
    "S1 registerCardType validates definitions (views, defaultData, label); iframeCardType refuses a non-https source",
    problems.ok === "registered" &&
      /views\.thumbnail and views\.full/.test(problems.noFull) &&
      /defaultData\(\)/.test(problems.badDefault) &&
      /label/.test(problems.noLabel) &&
      /https/.test(problems.badThirdParty),
    J(problems),
  );
});

{
  const silent = app("Silent", { html: "<p>no handshake</p>" });
  await block("S3", { seedJson: seedOf([silent]), hash: `#/c/${silent.id}` }, async ({ page }) => {
    const alert = page.locator("main [role=alert]", { hasText: "App not responding" });
    const early = await alert.isVisible();
    await alert.waitFor({ state: "visible", timeout: 8000 });
    const reload = await alert.getByRole("button", { name: "Reload" }).isVisible();
    R.record(
      'S3 no ui/initialize within 5s: "App not responding" with Reload',
      !early && reload,
      J({ early, reload }),
    );
  });
}

await block("S5", { seedJson: seedOf([]) }, async ({ page }) => {
  const created = await call(page, "workspace.card.create", { parentId: "root", type: "app" });
  const id = created.structured.id;
  await focus(page, id);
  const form = await page
    .locator("main")
    .getByText("Add app…")
    .waitFor({ state: "visible", timeout: 5000 })
    .then(
      () => true,
      () => false,
    );
  await call(page, "ui.settings.open", { cardId: id });
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Or paste an HTML app (replaces the URL)").fill(SAMPLE);
  await dialog.getByRole("button", { name: "Apply" }).click();
  await dialog.getByRole("button", { name: "Close" }).click();
  const doc = sample(page);
  await ready(doc);
  const theme = await text(doc, "theme");
  const iframes = await frameCount(page);
  R.record(
    'S5 a new app card asks "Add app…"; the sample pasted in its Settings view loads and handshakes; one iframe on the stage',
    form && theme === "dark" && iframes === 1,
    J({ form, theme, iframes }),
  );
});

{
  const late = app("Late", {
    html: SAMPLE.replace(
      'notify("ui/notifications/initialized");',
      'await new Promise((r) => setTimeout(r, 1500));\n        notify("ui/notifications/initialized");',
    ),
  });
  await block("S6", { seedJson: seedOf([late]), hash: `#/c/${late.id}` }, async ({ page }) => {
    const doc = sample(page);
    const handshook = await until(async () => (await text(doc, "theme")) !== "?", 8000);
    await call(page, "card.app.setState", { cardId: late.id, state: { count: 7 } });
    const early = await text(doc, "r-input");
    await ready(doc);
    const input = await until(async () => /"count":7/.test(await text(doc, "r-input")));
    R.record(
      "S6 a call of the card's tool after ui/initialize but before ui/notifications/initialized is queued and reaches the app as tool-input once it is initialized",
      handshook && !/"count":7/.test(early) && input,
      J({ handshook, early, input }),
    );
  });
}

{
  const ringed = app("Ringed");
  await block("S7", { seedJson: seedOf([ringed]), hash: `#/c/${ringed.id}` }, async ({ page }) => {
    const doc = sample(page);
    await ready(doc);
    const outline = () =>
      page.evaluate(
        () => document.querySelector("main iframe[data-chlorofil-app]").parentElement.style.outline,
      );
    const before = await outline();
    await doc.locator("#count").click();
    const on = await until(async () => /2px solid/.test(await outline()), 2000);
    await page.locator("main h1").focus();
    const off = await until(async () => (await outline()) === "", 2000);
    R.record(
      "S7 the frame's focus ring is event-driven: none before, on after a click into the frame, gone once focus returns to the shell",
      before === "" && on && off,
      J({ before, on, off }),
    );
  });
}

await block("S8", { seedJson: seedOf([]) }, async ({ page }) => {
  const html = { html: "<p>hi</p>", connectDomains: [], resourceDomains: [] };
  const create = (caller) =>
    call(page, "workspace.card.create", { parentId: "root", type: "app", data: html }, caller);
  const assistant = await create("assistant");
  const external = await create("external");
  const ui = await create("ui");
  const plain = await call(
    page,
    "workspace.card.create",
    { parentId: "root", type: "app" },
    "assistant",
  );
  const setSource = await call(
    page,
    "card.app.setSource",
    { cardId: plain.structured?.id ?? "", ...html },
    "assistant",
  );
  const code = (r) => r.structured?.code ?? null;
  const imported = await call(page, "workspace.import", { file: htmlExport() }, "assistant");
  const importUi = await checkCall(page, "workspace.import", { file: htmlExport() }, "ui");
  R.record(
    "S8b flag off: workspace.import (assistant) of a tree holding an html app card is refused notExposed; from ui it passes the checks",
    code(imported) === "notExposed" && importUi === true,
    J({ imported: code(imported), importUi }),
  );
  R.record(
    "S8 flag assistant.htmlApps off: html app sources from assistant and external are refused notExposed (create, setSource); ui and an app without html are allowed",
    code(assistant) === "notExposed" &&
      code(external) === "notExposed" &&
      code(setSource) === "notExposed" &&
      !ui.isError &&
      !plain.isError,
    J({
      assistant: code(assistant),
      external: code(external),
      setSource: code(setSource),
      ui: ui.isError,
      plain: plain.isError,
    }),
  );
});

await block(
  "S9",
  { seedJson: seedOf([]), flags: { "assistant.htmlApps": true } },
  async ({ page }) => {
    const made = await call(
      page,
      "workspace.card.create",
      {
        parentId: "root",
        type: "app",
        data: { html: "<p>hi</p>", connectDomains: [], resourceDomains: [] },
      },
      "assistant",
    );
    const imported = await checkCall(page, "workspace.import", { file: htmlExport() }, "assistant");
    R.record(
      "S9b flag on: workspace.import (assistant) of a tree holding an html app card passes the checks",
      imported === true,
      J({ imported }),
    );
    R.record(
      "S9 flag assistant.htmlApps on (BootOptions.flags): the assistant creates an app card with inline html",
      !made.isError && typeof made.structured?.id === "string",
      J(made),
    );
  },
);

/** Inline SVG icon markup carrying every kind of active content the sanitiser must drop. */
const HOSTILE_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 24 24" onload="window.__svgHit=1">',
  "<script>window.__svgHit=1</script>",
  '<path d="M4 4h16v16H4z" onclick="window.__svgHit=1" onmouseover="window.__svgHit=1"/>',
  '<a href="javascript:window.__svgHit=1"><circle cx="12" cy="12" r="4"/></a>',
  '<rect x="1" y="1" width="4" height="4" fill="url(#p)" style="fill:url(javascript:alert(1))"/>',
  '<rect x="2" y="2" width="4" height="4" fill="javascript:alert(1)"/>',
  '<use href="data:image/svg+xml;base64,PHN2Zy8+" xlink:href="javascript:alert(1)"/>',
  '<image href="data:image/png;base64,AAAA"/>',
  '<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml" onclick="window.__svgHit=1">x</div></foreignObject>',
  '<g transform="translate(1 1)" style="background:url(https://example.com/x)"><line x1="0" y1="0" x2="5" y2="5" stroke="currentColor"/></g>',
  "</svg>",
].join("");

await block("S10", { seedJson: seedOf([]) }, async ({ page }) => {
  const checked = await page.evaluate(async (markup) => {
    const { sanitizeSvg } = await import("/src/shell-common/svg.ts");
    const out = sanitizeSvg(markup);
    const holder = document.createElementNS("http://www.w3.org/2000/svg", "g");
    holder.innerHTML = out;
    const all = [...holder.querySelectorAll("*")];
    const attrs = all.flatMap((el) => [...el.attributes].map((a) => `${a.name}=${a.value}`));
    return {
      out,
      tags: [...new Set(all.map((el) => el.localName))].sort(),
      attrs,
      notSvg: sanitizeSvg("<html><script>window.__svgHit=1</script></html>"),
      broken: sanitizeSvg("<svg"),
    };
  }, HOSTILE_SVG);
  const api = await page.evaluate(async (markup) => {
    const { registerCardType } = await import("/src/core/pluginApi.ts");
    const view = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };
    registerCardType({
      type: "hostile-icon",
      label: "Hostile icon",
      icon: { svg: markup },
      defaultData: () => ({}),
      isValid: (data) => typeof data === "object" && data !== null,
      acceptsChildren: false,
      summarize: () => ({ text: "hostile" }),
      views: { thumbnail: view, full: view },
    });
    const made = await window.__chlorofil.registry.callTool(
      "workspace.card.create",
      { parentId: "root", type: "hostile-icon" },
      "ui",
    );
    return made.structuredContent?.id ?? null;
  }, HOSTILE_SVG);
  const drawn = api
    ? await until(() =>
        page.evaluate(
          (sel) =>
            [...document.querySelectorAll(`${sel} svg`)]
              .map((svg) => svg.innerHTML)
              .find((html) => html.includes("M4 4h16v16H4z")) ?? null,
          tileSel(api),
        ),
      )
    : null;
  const active = /<script|foreignObject|\son[a-z]+=|href=|style=|javascript:|data:|url\(/i;
  const hit = await page.evaluate(() => window.__svgHit ?? null);
  R.record(
    "S10 inline SVG icons are sanitised (spec 02-card-types §2.1): no script, foreignObject, use or image elements (an a and its content dropped), no on* handlers, href / xlink:href, style or url() / javascript: / data: values; drawing elements and presentation attributes kept; non-SVG markup draws nothing; a registered type's tile icon is drawn the same way and nothing runs",
    !active.test(checked.out) &&
      J(checked.tags) === J(["g", "line", "path", "rect"]) &&
      checked.attrs.includes("d=M4 4h16v16H4z") &&
      checked.attrs.includes("transform=translate(1 1)") &&
      !checked.attrs.some((a) => /^fill=/.test(a)) &&
      checked.notSvg === "" &&
      checked.broken === "" &&
      typeof drawn === "string" &&
      drawn.includes("M4 4h16v16H4z") &&
      !active.test(drawn) &&
      hit === null,
    J({ ...checked, drawn, hit }),
  );
});

consoleCheck(
  R,
  log.filter(
    (l) =>
      !/Download the React DevTools/.test(l.text) &&
      !/Content Security Policy|example\.com|Failed to fetch/.test(l.text),
  ),
);
await browser.close();
R.finish();
