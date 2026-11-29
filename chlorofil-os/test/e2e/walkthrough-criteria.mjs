/**
 * Checks of the flows in docs/walkthrough.md: D1 the delete
 * confirmation of an edited leaf without a trash (spec 05-shell §4.6), D3 app `ui/message` /
 * `ui/update-model-context` forwarded to the docked assistant as untrusted data (spec 02-card-types
 * §5.2, 08-assistant §3, spec 08-assistant §6), D4 an unchanged title commit turning `autoTitle`
 * off (spec 05-shell §4.3), D5 title lengths counted after trimming, D6 the title editors' draft
 * held to 200 characters after trimming (React and Web Components). D2 (a broken link's "Delete
 * link" with a trash) is move-copy-link-export-criteria S7b. Runs on the dev server (BASE_URL) with
 * the dev-only stub provider for D3.
 * Usage: npm run test:e2e -- walkthrough-criteria   (env: ONLY=D1,D3,D4,D5,D6, DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  J,
  sleep,
  untilWith,
  registryCall,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("walkthrough-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const ASIDE = "[data-chlorofil-assistant]";
const DOCK = "aside[data-docked-card]";
const FRAME = "main iframe[data-chlorofil-app]";
const log = [];
const browser = await launch();

/**
 * An MCP Apps view with two buttons: `#ctx` sends `ui/update-model-context` (CTX-MARK), `#msg` a
 * `ui/message` longer than the 2,000-character cut (MSG-MARK); `#r` shows the host's reply.
 */
const APP_HTML = `<button id="ctx">ctx</button><button id="msg">msg</button><output id="r"></output>
<script>
const pending = new Map();
let seq = 0;
const send = (m) => parent.postMessage({ jsonrpc: "2.0", ...m }, "*");
const request = (method, params = {}) =>
  new Promise((res) => {
    const id = "a-" + ++seq;
    pending.set(id, res);
    send({ id, method, params });
  });
addEventListener("message", (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (m && m.id !== undefined && m.method === undefined) {
    pending.get(m.id)?.(m);
    pending.delete(m.id);
  }
  if (m && m.method === "ui/resource-teardown") send({ id: m.id, result: {} });
});
const show = (m) =>
  (document.getElementById("r").textContent = JSON.stringify(
    m.error ? { error: m.error.message } : { isError: !!m.result?.isError },
  ));
document.getElementById("ctx").onclick = async () =>
  show(await request("ui/update-model-context", { structuredContent: { marker: "CTX-MARK" } }));
document.getElementById("msg").onclick = async () =>
  show(
    await request("ui/message", {
      role: "user",
      content: [{ type: "text", text: "MSG-MARK " + "x".repeat(3000) }],
    }),
  );
(async () => {
  await request("ui/initialize", {
    protocolVersion: "2026-01-26",
    appInfo: { name: "walkthrough", version: "1" },
    appCapabilities: {},
  });
  send({ method: "ui/notifications/initialized", params: {} });
  document.body.dataset.ready = "true";
})();
</script>`;

const until = untilWith({ timeout: 5000, swallow: false });

/** A fresh context and page (empty storage, no trash), the dev globals ready. */
async function fresh() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  captureConsole(page, log);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(BASE_URL, { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.assistant, null, { timeout: 15000 });
  return { context, page };
}

const call = registryCall({ key: "s" });

/** Creates a card; returns its id. */
async function create(page, parentId, title, type = "container", data) {
  const r = await call(page, "workspace.card.create", {
    parentId,
    ...(title === undefined ? {} : { title }),
    type,
    ...(data === undefined ? {} : { data }),
  });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.s.id;
}

const getCard = async (page, cardId) => (await call(page, "workspace.card.get", { cardId })).s;
const history = async (page) =>
  (await call(page, "workspace.history.list", { limit: 50 })).s.entries;
const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;

/** The JSON of `value` without the untrusted data blocks (spec 08-assistant §6). */
function trustedPart(value) {
  if (Array.isArray(value)) return value.map(trustedPart);
  if (value && typeof value === "object") {
    if (value.untrusted === true) return "<untrusted>";
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, trustedPart(v)]));
  }
  return value;
}

async function criterion(id, body) {
  if (!want(id)) return;
  let context;
  try {
    const opened = await fresh();
    context = opened.context;
    await body(opened.page);
  } catch (e) {
    R.record(
      `${id} (threw)`,
      false,
      String(e?.stack ?? e)
        .split("\n")
        .slice(0, 3)
        .join(" | "),
    );
  } finally {
    await context?.close().catch(() => {});
  }
}

/** Opens `id`'s card menu on its tile and picks Delete; returns whether a dialog opened. */
async function deleteFromMenu(page, id) {
  await page.locator(tileSel(id)).getByRole("button", { name: "Card actions" }).click();
  await page.locator("#chlorofil-card-menu").getByRole("menuitem", { name: "Delete" }).click();
  await frames(page, 3);
  await sleep(200);
  return (await page.getByRole("dialog").count()) > 0;
}

await criterion("D1", async (page) => {
  const blank = await create(page, "root", "Blank", "note");
  const edited = await create(page, "root", "Edited", "note", { text: "hello" });
  const box = await create(page, "root", "Box");
  await frames(page, 3);
  const blankAsks = await deleteFromMenu(page, blank);
  const boxAsks = await deleteFromMenu(page, box);
  const editedAsks = await deleteFromMenu(page, edited);
  const message = editedAsks ? await page.getByRole("dialog").innerText() : "";
  if (editedAsks) await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await frames(page, 3);
  const kids = (await call(page, "workspace.card.list", { parentId: "root" })).s.cards.map(
    (c) => c.meta.id,
  );
  await call(page, "workspace.undo");
  const back = await getCard(page, edited);
  R.record(
    "D1 no trash: a leaf with its type's default data (an empty note, an empty container) is deleted without a dialog; a note with text asks (\"Delete 'Edited'?\"), is deleted on confirm and Undo brings it back with its text",
    !blankAsks &&
      !boxAsks &&
      editedAsks &&
      /Delete 'Edited'\?/.test(message) &&
      kids.length === 0 &&
      back?.data?.text === "hello",
    J({
      blankAsks,
      boxAsks,
      editedAsks,
      message: message.replace(/\n/g, " | "),
      kids,
      back: back?.data,
    }),
  );
});

await criterion("D3", async (page) => {
  const widget = await create(page, "root", "Widget", "app", {
    html: APP_HTML,
    connectDomains: [],
    resourceDomains: [],
  });
  const other = await create(page, "root", "Other");
  const side = await create(page, other, "Side", "assistant");
  await page.evaluate(() => {
    window.__stub = window.__chlorofil.assistant.useStub([{ text: "One." }, { text: "Two." }]);
  });
  await call(page, "workspace.nav.focus", { cardId: widget });
  const frame = page.frameLocator(FRAME);
  await frame.locator('body[data-ready="true"]').waitFor({ timeout: 10000 });
  const press = async (button) => {
    await frame.locator("#r").evaluate((el) => (el.textContent = ""));
    await frame.locator(button).click();
    await until(async () => (await frame.locator("#r").textContent()) !== "", 3000);
    return JSON.parse((await frame.locator("#r").textContent()) || "null");
  };
  const undocked = await press("#ctx");
  await call(page, "ui.card.dock", { cardId: side });
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  const outOfScope = await press("#msg");
  const main = await create(page, "root", "Main", "assistant");
  await call(page, "ui.card.dock", { cardId: main });
  await until(
    async () => (await page.locator(DOCK).getAttribute("data-docked-card")) === main,
    5000,
  );
  await frame.locator('body[data-ready="true"]').waitFor({ timeout: 10000 });
  const ctxReply = await press("#ctx");
  const msgReply = await press("#msg");
  const before = await page.evaluate(() => window.__stub.requests.length);
  const ask = async (text, n) => {
    const input = page.locator(`${DOCK} ${ASIDE} textarea`);
    await until(async () => input.isEnabled(), 5000);
    await input.fill(text);
    await input.press("Enter");
    await until(async () => (await page.evaluate(() => window.__stub.requests.length)) >= n, 8000);
    await until(
      async () =>
        (await page
          .locator(`${DOCK} ${ASIDE}`)
          .getByRole("button", { name: "Stop", exact: true })
          .count()) === 0,
      5000,
    );
  };
  await ask("What did the app send?", 1);
  await ask("Again?", 2);
  const requests = await page.evaluate(() => window.__stub.requests);
  const apps0 = requests[0]?.context?.apps ?? [];
  const apps1 = requests[1]?.context?.apps ?? [];
  const message = apps0.find((a) => a.method === "ui/message");
  const model = apps0.find((a) => a.method === "ui/update-model-context");
  const all = J(requests);
  const trusted = J(trustedPart(requests));
  R.record(
    "D3a app ui/update-model-context and ui/message are dropped ({ isError: true }) with no assistant docked and with a docked assistant whose scope does not hold the app; accepted ({}) once an assistant whose scope holds it is docked; neither starts a turn (the stub provider, installed before them, gets no request until the user asks, and two for the two asks)",
    undocked?.isError === true &&
      outOfScope?.isError === true &&
      ctxReply?.isError === false &&
      msgReply?.isError === false &&
      before === 0 &&
      requests.length === 2,
    J({ undocked, outOfScope, ctxReply, msgReply, before, requests: requests.length }),
  );
  R.record(
    "D3b the next turn's context has both under `apps` (the app's id), the content only inside untrusted blocks, the message cut to 2,000 characters of JSON; the turn after keeps the model context and not the consumed message",
    model?.id === widget &&
      message?.id === widget &&
      model?.app?.untrusted === true &&
      message?.app?.untrusted === true &&
      typeof message?.app?.content === "string" &&
      message.app.content.length <= 2010 &&
      message.app.content.endsWith("(cut)") &&
      all.includes("CTX-MARK") &&
      all.includes("MSG-MARK") &&
      !trusted.includes("CTX-MARK") &&
      !trusted.includes("MSG-MARK") &&
      apps1.length === 1 &&
      apps1[0]?.method === "ui/update-model-context",
    J({
      apps0: apps0.map((a) => ({ id: a.id, method: a.method, len: J(a.app?.content).length })),
      apps1: apps1.map((a) => a.method),
      trustedHasMarks: /CTX-MARK|MSG-MARK/.test(trusted),
    }),
  );
});

await criterion("D4", async (page) => {
  const target = await create(page, "root", "Target", "note");
  const link = await create(page, "root", undefined, "link", { target: { ref: target } });
  await frames(page, 3);
  const commit = async () => {
    const r = await call(page, "ui.card.beginRename", { cardId: link });
    if (r.isError) throw new Error(`beginRename: ${r.text}`);
    const input = page.locator(`${tileSel(link)} input`);
    await input.waitFor({ timeout: 2000 });
    await page.keyboard.press("Enter");
    await input.waitFor({ state: "detached", timeout: 2000 });
    await frames(page, 2);
  };
  const titleOf = async () => (await getCard(page, link))?.meta.title;
  const rename = (cardId, title) => call(page, "workspace.card.rename", { cardId, title });
  const start = await titleOf();
  const n0 = (await history(page)).length;
  await commit();
  const h1 = await history(page);
  const newest = h1[0];
  await call(page, "workspace.undo");
  await rename(target, "Target 3");
  const followsAfterUndo = await titleOf();
  await commit();
  const n2 = (await history(page)).length;
  await rename(target, "Target 4");
  const keptAfterCommit = await titleOf();
  const n3 = (await history(page)).length;
  await commit();
  const n4 = (await history(page)).length;
  R.record(
    "D4 committing a link's automatic title unchanged turns autoTitle off: one undoable audit entry (rename, on the link); after Undo the title follows its target again; after a new commit it stays when the target is renamed; an unchanged commit of the now manual title writes nothing",
    start === "Target" &&
      h1.length === n0 + 1 &&
      newest?.tool === "workspace.card.rename" &&
      newest?.cards.some((c) => c.id === link) &&
      followsAfterUndo === "Target 3" &&
      keptAfterCommit === "Target 3" &&
      n4 === n3 &&
      n2 > n0,
    J({
      start,
      n0,
      h1: h1.length,
      newest: newest?.tool,
      followsAfterUndo,
      keptAfterCommit,
      n2,
      n3,
      n4,
    }),
  );
});

await criterion("D5", async (page) => {
  const box = await create(page, "root", "Box");
  const t200 = "T".repeat(200);
  const padded = await call(
    page,
    "workspace.card.rename",
    { cardId: box, title: `   ${t200}   ` },
    "assistant",
  );
  const titled = (await getCard(page, box))?.meta.title;
  const long = await call(
    page,
    "workspace.card.rename",
    { cardId: box, title: `  ${t200}T ` },
    "assistant",
  );
  const made = await call(page, "workspace.card.create", { parentId: "root", title: ` ${t200} ` });
  const madeTitle = made.isError ? null : (await getCard(page, made.s.id))?.meta.title;
  const tooLong = await call(page, "workspace.card.create", {
    parentId: "root",
    title: `${t200}T`,
  });
  R.record(
    "D5 a rename or create title over 200 characters only by surrounding whitespace is accepted and trimmed to 200; one over 200 once trimmed is refused invalidArguments",
    !padded.isError &&
      titled === t200 &&
      long.isError &&
      /at most 200/.test(long.text) &&
      !made.isError &&
      madeTitle === t200 &&
      tooLong.isError &&
      /at most 200/.test(tooLong.text),
    J({
      padded: padded.text.slice(0, 80),
      titled: titled?.length,
      long: long.text.slice(0, 120),
      made: made.text.slice(0, 80),
      madeTitle: madeTitle?.length,
      tooLong: tooLong.text.slice(0, 120),
    }),
  );
});

/**
 * The editable title of `shell` on `page` with focus `cardId` on the stage (spec 05-shell §4.3):
 * surrounding whitespace past 200 characters stays in the draft, a longer trimmed draft is cut to
 * 200, and the committed title is the 200 characters.
 */
async function titleDraft(page, shell, cardId) {
  const t200 = "T".repeat(200);
  const input = page.locator("main h1 input");
  await page.locator("main h1 button").click();
  await input.waitFor({ timeout: 2000 });
  await input.fill(`   ${t200}   `);
  const padded = await input.inputValue();
  await page.keyboard.press("End");
  await page.keyboard.type("XY");
  const typed = await input.inputValue();
  await page.keyboard.press("Enter");
  await input.waitFor({ state: "detached", timeout: 2000 });
  const title = await until(async () => {
    const t = await page.evaluate(
      async ([id, wc]) => {
        const reg = wc
          ? document.querySelector("chlorofil-workspace").commands
          : window.__chlorofil.registry;
        const r = await reg.callTool("workspace.card.get", { cardId: id }, "ui");
        return r.structuredContent?.meta?.title ?? null;
      },
      [cardId, shell === "elements"],
    );
    return t === t200 ? t : null;
  });
  return {
    ok: padded === `   ${t200}   ` && typed.trim() === t200 && title === t200,
    detail: { shell, padded: padded.length, typed: typed.length, title: title?.length ?? null },
  };
}

await criterion("D6", async (page) => {
  const box = await create(page, "root", "Box");
  await call(page, "workspace.nav.focus", { cardId: box });
  await settleStage(page);
  const react = await titleDraft(page, "react", box);
  await page.goto(new URL(hostPage("wc"), BASE_URL).href, { waitUntil: "load" });
  await page.waitForFunction(
    () => !!document.querySelector("chlorofil-workspace")?.commands,
    null,
    {
      timeout: 15000,
    },
  );
  const wcBox = await page.evaluate(async () => {
    const reg = document.querySelector("chlorofil-workspace").commands;
    const r = await reg.callTool("workspace.card.create", { parentId: "root", title: "Box" }, "ui");
    await reg.callTool("workspace.nav.focus", { cardId: r.structuredContent.id }, "ui");
    return r.structuredContent.id;
  });
  await frames(page, 3);
  const wc = await titleDraft(page, "elements", wcBox);
  R.record(
    "D6 the editable title (React and Web Components) keeps surrounding whitespace past 200 characters in the draft, holds the trimmed draft to 200, and commits the 200 trimmed characters",
    react.ok && wc.ok,
    J([react.detail, wc.detail]),
  );
});

consoleCheck(
  R,
  log.filter((l) => !/Download the React DevTools/.test(l.text)),
);
await browser.close();
R.finish();
