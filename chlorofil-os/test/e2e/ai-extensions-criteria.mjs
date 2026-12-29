/**
 * The flagged AI extensions (plan phase 10; decisions 179, 264, 308): flags through the dev `?flags=`,
 * WebMCP on a page-side fake of `document.modelContext`, the assistant on the stub provider. The
 * sample MCP app is test/e2e/fixtures/mcp-app-sample.html.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  FIXTURES,
  consoleCheck,
  createReporter,
  launch,
  J,
  sleep,
  untilWith,
  openStage,
  call,
  focus,
  registryReady,
} from "./lib.mjs";
import { cards, seedOf } from "./seed.mjs";

const SAMPLE = readFileSync(join(FIXTURES, "mcp-app-sample.html"), "utf8");
const R = createReporter("ai-extensions-criteria");
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ seed */
const { card, typed } = cards();
const LIGHT = { theme: "light" };
const sampleApp = (title) =>
  typed(title, "app", { html: SAMPLE, connectDomains: [], resourceDomains: [] });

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
/**
 * The app with `flags` and the query `search`; `modelContext` installs the fake WebMCP context.
 * `infos` collects the console's info lines.
 */
async function open({ flags = [], modelContext = false, init, search = "", ...opts }) {
  const infos = [];
  const setup = async (context) => {
    await context.route("https://example.com/**", (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<title>Example</title>" }),
    );
    context.on("console", (m) => {
      if (m.type() === "info") infos.push(m.text());
    });
  };
  const query = [flags.length ? `flags=${flags.join(",")}` : "", search].filter(Boolean).join("&");
  const opened = await openStage(browser, {
    seed: seedOf([], LIGHT),
    hash: query && `?${query}`,
    initScripts: [...(modelContext ? [FAKE_MODEL_CONTEXT] : []), ...(init ? [init] : [])],
    consoleLog: log,
    setup,
    ...opts,
  });
  return { ...opened, infos };
}

const block = (id, opts, body) => R.block(id, () => open(opts), body);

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
    return { isError: !!r.isError, data: r.structuredContent ?? null };
  });
const toolNames = (page, caller = "assistant") =>
  page.evaluate((c) => window.__chlorofil.registry.listTools(c).map((t) => t.name), caller);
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
  await call(page, "ui.card.dock", { cardId: made.data.id });
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  return made.data.id;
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
  await block("C1", { seed: seedOf([app], LIGHT), modelContext: true }, async ({ page }) => {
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
        html.data?.code === "notExposed",
      J({
        registered,
        reset: tools.includes("card.app.reset"),
        types,
        a2ui: a2ui.data?.code,
        html: html.data?.code,
      }),
    );
  });
}

{
  const app = sampleApp("Sample");
  await block(
    "C2",
    { seed: seedOf([app], LIGHT), flags: ["iframe.appTools"] },
    async ({ page }) => {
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
          J(result.data) === J({ count: 0 }) &&
          !!zero,
        J({ asked: asked.slice(0, 200), partial, result, zero }),
      );
      await focus(page, "root");
      const gone = await until(async () => !(await toolNames(page)).includes("card.app.reset"));
      R.record("C2c card.app.reset is gone after zoom-out", !!gone, J({ gone }));
    },
  );
}

{
  const alpha = card("Alpha");
  const app = sampleApp("Sample");
  await block(
    "C3",
    {
      seed: seedOf([alpha, app], LIGHT),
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
      const title = (await call(page, "workspace.card.get", { cardId: alpha.id })).data?.meta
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
    const names = (listed.data?.tools ?? []).map((t) => `${t.origin} ${t.name}`);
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
        J(first.data) ===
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
    await registryReady(page);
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
    const listed = (await call(page, "workspace.card.list", { parentId: "root" })).data.cards;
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
        appsAtDialog.data.cards.some((c) => c.meta.title === "Plain"),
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
    const id = made.data?.id;
    await focus(page, id);
    const surface = page.locator("main [data-a2ui-surface]");
    const heading = await surface.locator('[data-a2ui-id="title"]').innerText({ timeout: 5000 });
    await surface.getByRole("checkbox", { name: "Done" }).check();
    await surface.getByRole("button", { name: "Send" }).click();
    const data = await until(async () => {
      const d = (await call(page, "workspace.card.get", { cardId: id })).data?.data;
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
      J({ made: made.data, heading, data, bad: bad.text.slice(0, 160), press }),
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
