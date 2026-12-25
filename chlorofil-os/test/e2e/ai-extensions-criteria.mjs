/**
 * Phase 10 — flagged AI extensions. Exit criteria of plan phase 10 (decision
 * 179 for the defaulted contract; decision 264 for Chrome's WebMCP API), flags turned on through
 * the dev `?flags=` parameter:
 * C1 all flags off (no `registerTool` call, app tools not listed, no A2UI type, `app` html from
 * the assistant refused); C2 `iframe.appTools` (the sample app's `reset` as `card.app.reset` while
 * mounted, confirmed despite its read-only annotation, gone after zoom-out); C3 `external.webmcp`
 * (with `document.modelContext` an external `workspace.card.rename` confirms and carries Chrome
 * annotations, and zooming out of the sample app aborts `card.app.reset`; without one a no-op and
 * one console info line); C4 `assistant.htmlApps` (a stub turn creates inline-HTML apps in the
 * sandboxed frame, `connect-src` empty unless approved in the creation confirmation); C5 other
 * origins' WebMCP tools (decision 308: `?webmcpTools=` lists a fake `getTools` origin's tools,
 * the first `workspace.webmcp.call` asks consent, the tool runs with an object input). S1 is the
 * A2UI card with `assistant.a2ui` (scope check). The sample MCP app is
 * test/e2e/fixtures/mcp-app-sample.html; the model context is a page-side fake.
 * Usage: npm run test:e2e -- ai-extensions-criteria   (env: ONLY=C1,C2,..., DEBUG=1)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  FIXTURES,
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
const R = createReporter("ai-extensions-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ seed */
let k = 0;
const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
const card = (title, extra = {}) => ({
  id: uid(),
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children: [],
  ...extra,
});
const sampleApp = (title) =>
  card(title, {
    type: "app",
    data: { html: SAMPLE, connectDomains: [], resourceDomains: [] },
  });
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
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "light" },
  });

/** Installs a fake Chrome WebMCP model context on `document` recording each registered tool. */
const FAKE_MODEL_CONTEXT = () => {
  window.__webmcp = { tools: new Map(), annotations: {}, registered: 0 };
  document.modelContext = {
    async registerTool(tool, options) {
      window.__webmcp.registered += 1;
      await Promise.resolve();
      if (options?.signal?.aborted) return;
      if (window.__webmcp.tools.has(tool.name)) {
        throw new DOMException(`Tool ${tool.name} is already registered`, "InvalidStateError");
      }
      window.__webmcp.tools.set(tool.name, tool);
      window.__webmcp.annotations[tool.name] = tool.annotations;
      options?.signal?.addEventListener(
        "abort",
        () => {
          window.__webmcp.tools.delete(tool.name);
        },
        { once: true },
      );
    },
  };
};

/* ------------------------------------------------------------------ helpers */
let pageN = 0;
async function open({
  seedJson = seedOf([]),
  flags = [],
  modelContext = false,
  init = null,
  search = "",
} = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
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
  if (modelContext) await context.addInitScript(FAKE_MODEL_CONTEXT);
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const tag = `[p${++pageN}] `;
  captureConsole(page, log, tag);
  const infos = [];
  page.on("console", (m) => {
    if (m.type() === "info") infos.push(m.text());
    if (process.env.DEBUG) console.log(`${tag}${m.type()} ${m.text()}`);
  });
  const params = [
    ...(flags.length ? [`flags=${flags.join(",")}`] : []),
    ...(search ? [search] : []),
  ];
  const query = params.length ? `?${params.join("&")}` : "";
  await page.goto(BASE_URL + query, { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
  return { context, page, infos };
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
/** Starts a call that waits for the confirmation dialog; `settled(page)` returns its result. */
const startCall = (page, name, args, caller) =>
  page.evaluate(
    ([n, a, c]) => {
      window.__pending = window.__chlorofil.registry.callTool(n, a, c);
    },
    [name, args, caller],
  );
const settled = (page) =>
  page.evaluate(async () => {
    const r = await window.__pending;
    return { isError: !!r.isError, structured: r.structuredContent ?? null };
  });
const toolNames = (page, caller = "assistant") =>
  page.evaluate((c) => window.__chlorofil.registry.listTools(c).map((t) => t.name), caller);
const focus = async (page, id) => {
  await call(page, "workspace.nav.focus", { cardId: id });
  return waitStage(page, id);
};
const FRAME = "main iframe[data-chlorofil-app]";
const sample = (page) => page.frameLocator(FRAME);
const ready = (doc) => doc.locator("body[data-ready=true]").waitFor({ timeout: 10000 });
const until = untilWith({ timeout: 5000, swallow: false });
const dialog = (page) => page.getByRole("dialog");
/** The open dialog's text, its "Details" (the arguments) opened. */
const dialogText = async (page) => {
  await dialog(page).waitFor({ state: "visible", timeout: 5000 });
  await dialog(page).getByText("Details", { exact: true }).click();
  return (await dialog(page).innerText()).replace(/\s+/g, " ");
};
const answer = (page, name) => dialog(page).getByRole("button", { name, exact: true }).click();

/* ------------------------------------------------------------------ assistant */
const ASIDE = "[data-chlorofil-assistant]";
const DOCK = "aside[data-docked-card]";
const useStub = (page, script) =>
  page.evaluate((src) => {
    window.__stub = window.__chlorofil.assistant.useStub(new Function(`return ${src}`)());
  }, script);
const running = (page) =>
  page.locator(ASIDE).getByRole("button", { name: "Stop", exact: true }).count();
async function dockAssistant(page) {
  const made = await call(page, "workspace.card.create", { parentId: "root", type: "assistant" });
  await call(page, "ui.card.dock", { cardId: made.structured.id });
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  return made.structured.id;
}
async function send(page, text) {
  const input = page.locator(`${ASIDE} textarea`);
  await input.waitFor({ state: "visible" });
  await until(() => input.isEnabled(), 5000);
  await input.fill(text);
  await input.press("Enter");
}
const turnDone = (page) => until(async () => (await running(page)) === 0, 10000);

{
  const app = sampleApp("Sample");
  await block("C1", { seedJson: seedOf([app]), modelContext: true }, async ({ page }) => {
    const types = await page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      return core.listCardTypes().map((t) => t.type);
    });
    const a2ui = await call(
      page,
      "workspace.card.create",
      { parentId: "root", type: "a2ui" },
      "assistant",
    );
    const html = await call(
      page,
      "workspace.card.create",
      {
        parentId: "root",
        type: "app",
        data: { html: "<p>x</p>", connectDomains: [], resourceDomains: [] },
      },
      "assistant",
    );
    await focus(page, app.id);
    await ready(sample(page));
    await sleep(300);
    const tools = await toolNames(page);
    const registered = await page.evaluate(() => window.__webmcp.registered);
    R.record(
      "C1 all flags off: no registerTool call (a model context present), card.app.reset not listed while the sample app is mounted, no a2ui type (create refused), app html from the assistant refused notExposed",
      registered === 0 &&
        !tools.includes("card.app.reset") &&
        !types.includes("a2ui") &&
        a2ui.isError &&
        !tools.some((t) => t.startsWith("card.a2ui.")) &&
        html.structured?.code === "notExposed",
      J({
        registered,
        reset: tools.includes("card.app.reset"),
        types,
        a2ui: a2ui.structured?.code,
        html: html.structured?.code,
      }),
    );
  });
}

{
  const app = sampleApp("Sample");
  await block("C2", { seedJson: seedOf([app]), flags: ["iframe.appTools"] }, async ({ page }) => {
    const before = await toolNames(page);
    await focus(page, app.id);
    const doc = sample(page);
    await ready(doc);
    await doc.locator("#inc").click();
    await doc.locator("#inc").click();
    const counted = await until(async () => (await doc.locator("#count").innerText()) === "2");
    const listed = await until(async () => (await toolNames(page)).includes("card.app.reset"));
    const descriptor = await page.evaluate(() =>
      window.__chlorofil.registry.listTools("assistant").find((t) => t.name === "card.app.reset"),
    );
    const description = (() => {
      try {
        return JSON.parse(descriptor?.description ?? "");
      } catch {
        return null;
      }
    })();
    await startCall(page, "card.app.reset", { cardId: app.id }, "assistant");
    const asked = await dialogText(page);
    const partial = await until(async () => (await doc.locator("#r-partial").innerText()) !== "");
    await answer(page, "Allow");
    const result = await settled(page);
    const zero = await until(async () => (await doc.locator("#count").innerText()) === "0");
    R.record(
      "C2 iframe.appTools: the sample app's own tool reset is card.app.reset while mounted (not before), with destructiveHint true and its description as untrusted card data",
      !before.includes("card.app.reset") &&
        !!listed &&
        descriptor?.annotations?.destructiveHint === true &&
        description?.untrusted === true &&
        description?.source === `card:${app.id}`,
      J({ counted, listed, annotations: descriptor?.annotations, description }),
    );
    R.record(
      "C2b an assistant call of card.app.reset asks the confirmation dialog despite the app's readOnlyHint; allowed, it runs in the app (count 0)",
      /Reset counter/.test(asked) &&
        !!partial &&
        !result.isError &&
        J(result.structured) === J({ count: 0 }) &&
        !!zero,
      J({ asked: asked.slice(0, 200), partial, result, zero }),
    );
    await focus(page, "root");
    const gone = await until(async () => !(await toolNames(page)).includes("card.app.reset"));
    R.record("C2c card.app.reset is gone after zoom-out", !!gone, J({ gone }));
  });
}

{
  const alpha = card("Alpha");
  const app = sampleApp("Sample");
  await block(
    "C3",
    {
      seedJson: seedOf([alpha, app]),
      flags: ["external.webmcp", "iframe.appTools"],
      modelContext: true,
    },
    async ({ page }) => {
      const external = await toolNames(page, "external");
      await until(
        async () => (await page.evaluate(() => window.__webmcp.tools.size)) === external.length,
      );
      const names = await page.evaluate(() => [...window.__webmcp.tools.keys()]);
      const renameAnn = await page.evaluate(
        () => window.__webmcp.annotations["workspace.card.rename"],
      );
      const read = await page.evaluate(async (id) => {
        const r = await window.__webmcp.tools.get("workspace.card.get").execute({ cardId: id });
        return { isError: !!r.isError, title: r.structuredContent?.meta?.title };
      }, alpha.id);
      const noDialog = (await dialog(page).count()) === 0;
      await page.evaluate((id) => {
        window.__pending = window.__webmcp.tools
          .get("workspace.card.rename")
          .execute({ cardId: id, title: "Via WebMCP" });
      }, alpha.id);
      const asked = await dialogText(page);
      await answer(page, "Allow");
      const result = await settled(page);
      const title = (await call(page, "workspace.card.get", { cardId: alpha.id })).structured?.meta
        ?.title;
      R.record(
        "C3 external.webmcp with a model context: every tool exposed to external is registered with Chrome annotations; a read runs without a dialog; workspace.card.rename asks the confirmation dialog and, allowed, renames as caller external",
        names.length === external.length &&
          external.every((n) => names.includes(n)) &&
          names.includes("workspace.card.rename") &&
          renameAnn?.consequentialHint === true &&
          renameAnn?.untrustedContentHint === true &&
          !read.isError &&
          read.title === "Alpha" &&
          noDialog &&
          asked.length > 0 &&
          !result.isError &&
          title === "Via WebMCP",
        J({
          names: names.length,
          external: external.length,
          renameAnn,
          read,
          asked: asked.slice(0, 160),
          result,
          title,
        }),
      );
      await focus(page, app.id);
      await ready(sample(page));
      const appAdded = await until(() =>
        page.evaluate(() => window.__webmcp.tools.has("card.app.reset")),
      );
      await focus(page, "root");
      const appGone = await until(() =>
        page.evaluate(() => !window.__webmcp.tools.has("card.app.reset")),
      );
      R.record(
        "C3c zooming out of the sample app removes card.app.reset from document.modelContext",
        !!appAdded && !!appGone,
        J({ appAdded, appGone }),
      );
    },
  );

  await block("C3b", { flags: ["external.webmcp"] }, async ({ page, infos }) => {
    await sleep(300);
    const native = await page.evaluate(
      () => "modelContext" in document || "modelContext" in navigator,
    );
    const lines = infos.filter((t) => /WebMCP/.test(t));
    R.record(
      "C3b external.webmcp without WebMCP: a no-op with exactly one console info line",
      !native && lines.length === 1,
      J({ native, lines }),
    );
  });
}

/** The origins a dialog's text names, each whole (so a longer host never counts as the one asked). */
function originsIn(text) {
  return (text.match(/https?:\/\/[\w.-]+(?::\d+)?/g) ?? []).map((o) => o.replace(/\.+$/, ""));
}

/** A page model context that lists one tool of https://tools.example and records its runs. */
const FAKE_TOOL_SOURCE = () => {
  window.__remote = { asked: [], runs: [] };
  document.modelContext = {
    registerTool: async () => undefined,
    getTools: async (options) => {
      window.__remote.asked.push(options?.fromOrigins ?? null);
      return [
        {
          origin: "https://tools.example",
          name: "lookup",
          title: "Look up",
          description: "Looks a word up",
          inputSchema: { type: "object", properties: { word: { type: "string" } } },
          annotations: { readOnlyHint: true },
          async execute(input, options) {
            window.__remote.runs.push({
              input,
              object: typeof input === "object",
              signal: !!options?.signal,
            });
            return {
              content: [{ type: "text", text: JSON.stringify({ meaning: "a test" }) }],
              structuredContent: { meaning: "a test" },
            };
          },
        },
        {
          origin: "https://elsewhere.example",
          name: "hidden",
          description: "Not listed",
          async execute() {
            return { content: [{ type: "text", text: "no" }] };
          },
        },
      ];
    },
  };
};

await block(
  "C5",
  { init: FAKE_TOOL_SOURCE, search: "webmcpTools=https://tools.example" },
  async ({ page }) => {
    const listed = await call(page, "workspace.webmcp.list", {});
    const names = (listed.structured?.tools ?? []).map((t) => `${t.origin} ${t.name}`);
    await startCall(
      page,
      "workspace.webmcp.call",
      { origin: "https://tools.example", name: "lookup", args: { word: "card" } },
      "ui",
    );
    const asked = await dialogText(page);
    await answer(page, "Allow");
    const first = await settled(page);
    const again = await call(page, "workspace.webmcp.call", {
      origin: "https://tools.example",
      name: "lookup",
      args: { word: "tile" },
    });
    const noSecond = (await dialog(page).count()) === 0;
    const runs = await page.evaluate(() => window.__remote.runs);
    const fromOrigins = await page.evaluate(() => window.__remote.asked[0]);
    R.record(
      "C5 webmcpTools: workspace.webmcp.list offers only https://tools.example's tool; the first workspace.webmcp.call asks consent for the origin, then runs it with an object input; the second runs without a dialog",
      J(names) === J(["https://tools.example lookup"]) &&
        J(fromOrigins) === J(["https://tools.example"]) &&
        originsIn(asked).some((origin) => origin === "https://tools.example") &&
        !first.isError &&
        J(first.structured) ===
          J({ origin: "https://tools.example", name: "lookup", result: { meaning: "a test" } }) &&
        !again.isError &&
        noSecond &&
        runs.length === 2 &&
        runs.every((r) => r.object && r.signal) &&
        runs[0].input.word === "card",
      J({ names, fromOrigins, asked: asked.slice(0, 160), first, again, noSecond, runs }),
    );
  },
);

{
  const appHtml = (id, connectDomains = []) =>
    JSON.stringify({
      parentId: "root",
      type: "app",
      title: id,
      data: { html: `<p id="m">Model app ${id}</p>`, connectDomains, resourceDomains: [] },
    });
  await block("C4", { flags: ["assistant.htmlApps"] }, async ({ page }) => {
    await page.waitForFunction(() => !!window.__chlorofil?.assistant, null, { timeout: 15000 });
    await useStub(
      page,
      `[{ toolCalls: [
          { name: "workspace.card.create", args: ${appHtml("Plain")} },
          { name: "workspace.card.create", args: ${appHtml("Online", ["https://example.com"])} },
        ] },
        { text: "Made two apps." },
        { toolCalls: [{ name: "workspace.card.create", args: ${appHtml("Declined", ["https://example.com"])} }] },
        { text: "Stopped." }]`,
    );
    await dockAssistant(page);
    await send(page, "Make two apps.");
    const asked = await dialogText(page);
    const appsAtDialog = await call(page, "workspace.card.list", { parentId: "root" });
    await answer(page, "Allow");
    await turnDone(page);
    await send(page, "One more.");
    await dialogText(page);
    await answer(page, "Cancel");
    await turnDone(page);
    const listed = (await call(page, "workspace.card.list", { parentId: "root" })).structured.cards;
    const apps = listed.filter((c) => c.meta.type === "app");
    const byTitle = Object.fromEntries(apps.map((c) => [c.meta.title, c.meta.id]));
    const frameOf = async (id) => {
      await focus(page, id);
      const frame = page.locator(FRAME);
      await frame.waitFor({ timeout: 5000 });
      const sandbox = await frame.getAttribute("sandbox");
      const srcdoc = (await frame.getAttribute("srcdoc")) ?? "";
      const connect = /connect-src ([^;"]+)/.exec(srcdoc)?.[1]?.trim() ?? null;
      const shown = await sample(page).locator("#m").innerText({ timeout: 5000 });
      return { sandbox, connect, shown };
    };
    const plain = byTitle.Plain ? await frameOf(byTitle.Plain) : null;
    const online = byTitle.Online ? await frameOf(byTitle.Online) : null;
    R.record(
      "C4 assistant.htmlApps: a stub turn creates an inline-HTML app shown in the sandboxed frame (sandbox allow-scripts) with connect-src 'none'; no dialog for it",
      plain?.sandbox === "allow-scripts" &&
        plain?.connect === "'none'" &&
        plain?.shown === "Model app Plain" &&
        appsAtDialog.structured.cards.some((c) => c.meta.title === "Plain"),
      J({ plain }),
    );
    R.record(
      "C4b an app with connectDomains asks the creation confirmation (naming the domain); approved, its connect-src is that origin; declined, no app is created",
      /example\.com/.test(asked) &&
        online?.connect === "https://example.com" &&
        online?.sandbox === "allow-scripts" &&
        !byTitle.Declined &&
        apps.length === 2,
      J({ asked: asked.slice(0, 200), online, titles: Object.keys(byTitle) }),
    );
  });
}

{
  const SURFACE = {
    version: "0.8",
    root: "col",
    components: [
      { id: "col", component: { Column: { children: { explicitList: ["title", "done", "go"] } } } },
      { id: "title", component: { Text: { text: { path: "/form/name" }, usageHint: "h2" } } },
      {
        id: "done",
        component: {
          CheckBox: { label: { literalString: "Done" }, value: { path: "/form/done" } },
        },
      },
      {
        id: "go",
        component: {
          Button: {
            label: { literalString: "Send" },
            action: { name: "submit", context: [{ key: "done", value: { path: "/form/done" } }] },
          },
        },
      },
    ],
    dataModel: { form: { name: "Hello A2UI" } },
  };
  await block("S1", { flags: ["assistant.a2ui"] }, async ({ page }) => {
    const made = await call(
      page,
      "workspace.card.create",
      { parentId: "root", type: "a2ui", data: SURFACE },
      "assistant",
    );
    const id = made.structured?.id;
    await focus(page, id);
    const surface = page.locator("main [data-a2ui-surface]");
    const heading = await surface.locator('[data-a2ui-id="title"]').innerText({ timeout: 5000 });
    await surface.getByRole("checkbox", { name: "Done" }).check();
    await surface.getByRole("button", { name: "Send" }).click();
    const data = await until(async () => {
      const d = (await call(page, "workspace.card.get", { cardId: id })).structured?.data;
      return d?.lastAction ? d : null;
    });
    const bad = await call(
      page,
      "card.a2ui.render",
      {
        cardId: id,
        root: "x",
        components: [{ id: "x", component: { Html: { html: "<script>alert(1)</script>" } } }],
      },
      "assistant",
    );
    const press = (await toolNames(page)).includes("card.a2ui.userAction");
    R.record(
      "S1 assistant.a2ui: the assistant creates an a2ui card as data; the full view renders the catalogue (path-bound text), a checkbox writes the data model and a button records lastAction with its resolved context; a component outside the catalogue is refused; userAction is ui-only",
      !made.isError &&
        heading === "Hello A2UI" &&
        data?.dataModel?.form?.done === true &&
        J(data?.lastAction) === J({ name: "submit", componentId: "go", context: { done: true } }) &&
        bad.isError &&
        !press,
      J({ made: made.structured, heading, data, bad: bad.text.slice(0, 160), press }),
    );
  });
}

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
