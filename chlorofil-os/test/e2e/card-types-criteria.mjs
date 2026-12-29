/**
 * Phase 3 — Content model, card-type registry, card actions: exit criteria of
 * plan phase 3, plus scope checks.
 * IDs: C<n><letter> = plan criterion n; S* = scope checks (decision 67 b/c hide/disable, inbound
 * DOM events, Invalid data, render failure, lazy views, tools and resources).
 * C6 is checked against plan decision 67(b) ("never usable for the type → hidden").
 * Target: BASE_URL, the dev server started by setup.mjs (dev-only
 * window.__chlorofil and the dev-probe type). C10 runs a separate Vite build
 * into test/e2e/out/builds/card-types (chlorofil-os/dist is left alone). Screenshots →
 * test/e2e/out/fxct-*.png.
 * Usage: npm run test:e2e -- card-types-criteria   (env: ONLY=C1,C2,..., E2E_SHELL=<host>)
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  APP,
  BASE_URL,
  BUILDS,
  OUT,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  waitStage,
  plusAdd,
  J,
  registryCall,
  appUrl,
  suiteShell,
} from "./lib.mjs";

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
const typed = (title, type, data, children = []) =>
  card(title, children, { type, data, autoTitle: false });
const ROOT = (children) => ({
  id: "root",
  title: "Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: { canDelete: false, canResize: false, canMove: false },
  children,
});
const UI = (ui = {}) => ({
  focusId: "root",
  expandedRows: ["root"],
  recent: [],
  pinned: [],
  theme: "dark",
  ...ui,
});
const seedOf = (children, ui) => JSON.stringify({ tree: ROOT(children), ui: UI(ui) });

await suiteShell();
const R = createReporter("card-types-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
/** `seedJson`: a string stored as-is; null = empty storage (fresh profile). */
async function open({
  seedJson = null,
  hash = "",
  viewport = { width: 1280, height: 800 },
  permissions,
} = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  if (permissions)
    await context.grantPermissions(permissions, { origin: new URL(BASE_URL).origin });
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
  await page.goto(appUrl(hash), { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
  await frames(page, 2);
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
const stored = (page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), V3_KEY);
const findIn = (node, id) =>
  node.id === id ? node : (node.children.map((c) => findIn(c, id)).find(Boolean) ?? null);
async function waitStoredNode(page, id, pred, timeout = 4000) {
  try {
    await page.waitForFunction(
      ([k, id, src]) => {
        const find = (n) => (n.id === id ? n : (n.children.map(find).find(Boolean) ?? null));
        try {
          return new Function("n", `return (${src})(n)`)(
            find(JSON.parse(localStorage.getItem(k)).tree),
          );
        } catch {
          return false;
        }
      },
      [V3_KEY, id, pred.toString()],
      { timeout },
    );
  } catch {}
  const s = await stored(page);
  return s ? findIn(s.tree, id) : null;
}
const call = registryCall({ key: "structured", argsDefault: false });
const canCall = (page, name, args, caller = "ui") =>
  page.evaluate(
    ([n, a, c]) => {
      const r = window.__chlorofil.registry.checkCall(n, a, c);
      return r === true ? true : r.reason;
    },
    [name, args, caller],
  );
const thumbSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const thumbBody = (page, id) => page.locator(`${thumbSel(id)} > div`).first();
const titleBar = (page) => page.locator("main > header");
const toolbarLabels = (loc) =>
  loc
    .getByRole("group", { name: "Card toolbar" })
    .locator("button")
    .evaluateAll((b) =>
      b.map(
        (x) =>
          `${x.getAttribute("aria-label")}${x.getAttribute("aria-disabled") === "true" ? "(disabled)" : ""}`,
      ),
    );
const textareas = (page) => page.locator("textarea").count();
async function openMenuOn(page, id) {
  await page.locator(`${thumbSel(id)} button[aria-label="Card actions"]`).click();
  const menu = page.getByRole("menu");
  await menu.waitFor({ state: "visible", timeout: 2000 });
  return menu;
}
/** Icons a thumbnail shows: all up to 6, else 5 and a "+N more" cell. */
const iconsShown = (n) => (n <= 6 ? n : 5);
/** Visible cards: the focus, its children, and the icons each thumbnail shows. */
function visibleCards(tree, focusId) {
  const focus = findIn(tree, focusId);
  return (
    1 +
    focus.children.length +
    focus.children.reduce((n, c) => n + iconsShown(c.children.length), 0)
  );
}
/** The criterion 7 count: view containers, `[data-chlorofil-card][data-size]`. */
const viewCount = (page) =>
  page.evaluate(() => document.querySelectorAll("[data-chlorofil-card][data-size]").length);
/**
 * Phase 5 (spec 02-card-types §1): the root's third action is Import workspace…; the probe is on
 * Plus.
 */
const STRIP = ["Add card", "Add note", "Import workspace…"];
/**
 * Registers a test card type in the page (dev-only hook); `spec` is serialised, views are vanilla.
 */
const registerTestType = (page, spec) =>
  page.evaluate((spec) => {
    const view = (label) => ({
      mount(container, ctx) {
        const p = document.createElement("p");
        p.textContent = `${label}: ${ctx.meta.title}`;
        container.append(p);
        return {
          update() {},
          unmount() {
            p.remove();
          },
        };
      },
    });
    const throwing = {
      mount() {
        throw new Error("probe mount failure");
      },
    };
    const final = {
      mount(container, ctx) {
        return {
          update() {},
          unmount() {
            ctx.setData({ saved: "during unmount" });
            setTimeout(() => ctx.setData({ saved: "after unmount" }), 50);
          },
        };
      },
    };
    const full =
      spec.full === "final"
        ? final
        : spec.full === "throw"
          ? throwing
          : spec.full === "lazy"
            ? () => new Promise((res) => setTimeout(() => res({ default: view("lazy full") }), 600))
            : spec.full === "flaky"
              ? () =>
                  window.__flakyUp
                    ? Promise.resolve({ default: view("flaky full") })
                    : Promise.reject(new Error("chunk gone"))
              : view("full");
    try {
      window.__chlorofil.registerCardType({
        type: spec.type,
        label: spec.label ?? spec.type,
        icon: { name: "file-text" },
        defaultData: () => ({}),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: spec.accepts,
        ...(spec.defaultChildType ? { defaultChildType: spec.defaultChildType } : {}),
        ...(spec.controls ? { controls: spec.controls } : {}),
        summarize: () => ({ text: spec.type }),
        ...(spec.refAction
          ? {
              actions: {
                bad: {
                  title: "Bad",
                  description: "x",
                  inputSchema: { type: "object", properties: { a: { $ref: "#/x" } } },
                  annotations: {
                    readOnlyHint: false,
                    destructiveHint: false,
                    idempotentHint: false,
                  },
                  run: (d) => ({ data: d, result: null }),
                },
              },
            }
          : {}),
        views: { thumbnail: view("thumb"), full },
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, message: String(e.message) };
    }
  }, spec);

/**
 * Plus on the title bar, then Escape on the new card's reveal title edit (spec 05-shell §4.2,
 * §4.3).
 */
const addAndCancelTitle = async (page) => {
  await plusAdd(page, titleBar(page));
  await page.waitForFunction(() => document.activeElement?.tagName === "INPUT", null, {
    timeout: 1000,
  });
  await page.keyboard.press("Escape");
};

await block("C1", { seedJson: null }, async ({ page }) => {
  await addAndCancelTitle(page);
  await addAndCancelTitle(page);
  await frames(page, 3);
  const tiles = await page
    .locator("main article")
    .evaluateAll((a) => a.map((x) => x.getAttribute("data-chlorofil-card")));
  let s = await stored(page);
  for (let i = 0; i < 20 && (s?.tree.children ?? []).length < 2; i++) {
    await page.waitForTimeout(100);
    s = await stored(page);
  }
  const kids = s?.tree.children ?? [];
  await R.check(
    'C1a fresh profile, Plus ×2 on root: root and both new cards stored as type "container", data {}, autoTitle true, titled "Card 1", "Card 2" (auto-naming)',
    () => ({
      ok:
        s?.tree.type === "container" &&
        J(s.tree.data) === "{}" &&
        kids.length === 2 &&
        kids.every((c) => c.type === "container" && J(c.data) === "{}" && c.autoTitle === true) &&
        J(kids.map((c) => c.title)) === J(["Card 1", "Card 2"]) &&
        tiles.length === 2,
      detail: J({
        root: s && { type: s.tree.type, data: s.tree.data },
        kids: kids.map((c) => ({
          type: c.type,
          data: c.data,
          autoTitle: c.autoTitle,
          title: c.title,
        })),
      }),
    }),
  );
  const first = kids[0]?.id;
  const body = await thumbBody(page, first).innerText();
  const tb = await toolbarLabels(page.locator(thumbSel(first)));
  await R.check(
    "C1b a container thumbnail: empty-state body, toolbar Add card | Card actions | Open",
    () => ({
      ok:
        /This nested card is empty\./.test(body) &&
        J(tb) === J(["Add card", "Card actions", "Open"]),
      detail: J({ body, tb }),
    }),
  );
  await plusAdd(page, page.locator(thumbSel(first)));
  await page.locator(`${thumbSel(first)} button[aria-label="Open"]`).click();
  await waitStage(page, first);
  const tiles2 = await page.locator("main article").count();
  const strip = await page.locator('main [role="group"][aria-label="Suggested actions"]').count();
  await R.check(
    "C1c Add on the tile then Open: the card is on the stage with its child as a thumbnail; no recommended-actions strip on a populated container (DS §3.9, no opt-in)",
    () => ({ ok: tiles2 === 1 && strip === 0, detail: J({ tiles2, strip }) }),
  );
  await page.keyboard.press("Escape");
  const back = await waitStage(page, "root");
  const focused = await page.evaluate(() =>
    document.activeElement?.getAttribute("data-chlorofil-card"),
  );
  await R.check(
    "C1d Escape zooms out to root; focus returns to the tile of the card just left (spec 05-shell §2.1)",
    () => ({ ok: back === "root" && focused === first, detail: J({ back, focused }) }),
  );
  const empty = await page.evaluate(() =>
    [
      ...document.querySelectorAll('main [role="group"][aria-label="Suggested actions"] button'),
    ].map((b) => b.textContent.trim()),
  );
  await R.check("C1e root populated: no recommended actions", () => ({
    ok: empty.length === 0,
    detail: J(empty),
  }));
  const roots = await page.evaluate(() =>
    [...document.querySelectorAll("[data-chlorofil-card][data-size]")]
      .filter((c) => c.tagName === "DIV")
      .map((c) => Object.keys(c).some((k) => k.startsWith("__reactContainer"))),
  );
  await R.check(
    "F3 the built-in card views are framework-free (decision 220): no built-in view container is a React root",
    () => ({
      ok: roots.length > 0 && roots.every((r) => !r),
      detail: J(roots),
    }),
  );
});
await block("C1", { seedJson: null }, async ({ page }) => {
  const actions = await page.evaluate(() =>
    [
      ...document.querySelectorAll('main [role="group"][aria-label="Suggested actions"] button'),
    ].map((b) => b.textContent.trim()),
  );
  const primary = await page.evaluate(() =>
    [...document.querySelectorAll('main [role="group"][aria-label="Suggested actions"] button')]
      .find((b) => b.className.includes("bg-primary"))
      ?.textContent.trim(),
  );
  const copy = await page.locator("main").innerText();
  await R.check(
    'C1f root empty state: welcome copy and recommended actions "Add card", "Add note", "Import workspace…"',
    () => ({
      ok: J(actions) === J(STRIP) && /Welcome to ChloroFilOS/.test(copy) && primary === "Add card",
      detail: J({ actions, primary }),
    }),
  );
  await page.screenshot({ path: join(OUT, "fxct-root-empty.png") });
});
{
  const old = (title, children = []) => ({ id: uid(), title, capabilities: {}, children });
  const OLD = JSON.stringify({
    tree: {
      id: "root",
      title: "Workspace",
      capabilities: {},
      children: [old("Old A", [old("Old A1")]), old("Old B")],
    },
    ui: UI(),
  });
  const warnAt = log.length;
  await block("C1", { seedJson: OLD }, async ({ page }) => {
    const tiles = await page.locator("main article").count();
    const warns = log
      .slice(warnAt)
      .filter((l) => l.kind === "console.warning" && /stored workspace is invalid/.test(l.text));
    log.splice(warnAt);
    await R.check(
      "C1g a stored workspace without `type`/`data`/`autoTitle` (an older shape) is invalid: initial workspace, one console.warn naming the reason (spec 06-persistence-sync §2.1–§2.2)",
      () => ({
        ok: tiles === 0 && warns.length === 1 && /has no type/.test(warns[0].text),
        detail: J({ tiles, warns: warns.map((w) => w.text) }),
      }),
    );
  });
  const warnAt2 = log.length;
  await block(
    "C1",
    { seedJson: seedOf([typed("From a plugin", "not-installed", { x: 1 })]) },
    async ({ page }) => {
      const tiles = await page.locator("main article").count();
      const warns = log.slice(warnAt2).filter((l) => l.kind === "console.warning");
      await R.check(
        "C1h an unregistered but present type is valid on load (validation does not depend on registration): the card loads as Unknown type",
        async () => ({
          ok:
            tiles === 1 &&
            warns.length === 0 &&
            /Unknown type not-installed/.test(await page.locator("main article").innerText()),
          detail: J({ tiles, warns: warns.map((w) => w.text) }),
        }),
      );
    },
  );
}

await block("C2", { seedJson: null }, async ({ page }) => {
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await frames(page, 3);
  const id = await page.locator("main article").first().getAttribute("data-chlorofil-card");
  const s0 = await waitStoredNode(page, id, (n) => !!n);
  await R.check(
    'C2a "Add note" in the root empty state: a note thumbnail ("Note 1", "Empty note"), stored as type note, data { text: "" }',
    async () => ({
      ok:
        s0?.type === "note" &&
        J(s0.data) === J({ text: "" }) &&
        s0.title === "Note 1" &&
        /Empty note/.test(await thumbBody(page, id).innerText()),
      detail: J(s0),
    }),
  );
  await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
  await waitStage(page, id);
  const ta = page.getByRole("textbox", { name: "Note text" });
  await ta.click();
  const text = Array.from({ length: 500 }, (_, i) => String.fromCharCode(97 + (i % 26))).join("");
  await page.keyboard.type(text);
  await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
  await waitStage(page, "root");
  await frames(page, 3);
  const shown = (await thumbBody(page, id).innerText()).trim();
  await R.check(
    'C2b typed 500 characters (no spaces), Zoom out: the thumbnail shows the first 139 and "…" (140 in all)',
    () => ({ ok: shown === `${text.slice(0, 139)}…`, detail: `${shown.length} chars shown` }),
  );
  const s1 = await waitStoredNode(page, id, (n) => n.data.text.length === 500);
  await R.check("C2c stored data.text is the 500 characters", () => ({
    ok: s1?.data.text === text,
    detail: `${s1?.data.text.length}`,
  }));
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  const after = (await thumbBody(page, id).innerText()).trim();
  await R.check("C2d reload: text preserved (thumbnail unchanged)", () => ({
    ok: after === `${text.slice(0, 139)}…`,
    detail: `${after.length}`,
  }));
  const n = await page.evaluate(
    () => document.querySelectorAll('[data-chlorofil-card][data-size="thumbnail"] textarea').length,
  );
  const all = await textareas(page);
  await R.check(
    'C3 root on the stage: no <textarea> inside any [data-chlorofil-card][data-size="thumbnail"] (none in the DOM at all)',
    () => ({ ok: n === 0 && all === 0, detail: J({ n, all }) }),
  );
  await page.screenshot({ path: join(OUT, "fxct-note-thumbnail.png") });
  await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
  await waitStage(page, id);
  const value = await page.getByRole("textbox", { name: "Note text" }).inputValue();
  await R.check("C2e open the note again: the textarea holds the 500 characters", () => ({
    ok: value === text,
    detail: `${value.length}`,
  }));
  await page.screenshot({ path: join(OUT, "fxct-note-full.png") });

  await ta.click();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
  const e1 = {
    stage: await page.locator("main").getAttribute("data-chlorofil-card"),
    inArea: await ta.evaluate((el) => el === document.activeElement),
    ring: await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow),
  };
  await page.keyboard.press("Escape");
  const e2 = await waitStage(page, "root");
  await R.check(
    "N1 Escape in the note textarea leaves the textarea for the note with a visible focus ring (consumed, stage unchanged); the next Escape zooms out (spec 05-shell §2.4)",
    () => ({
      ok: e1.stage === id && !e1.inArea && /rgb/.test(e1.ring ?? "") && e2 === "root",
      detail: J({ e1, e2 }),
    }),
  );
  await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
  await waitStage(page, id);
  await ta.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("fresh");
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  const kept = await page.getByRole("textbox", { name: "Note text" }).inputValue();
  await R.check(
    'N2 type "fresh" and reload immediately after the last keystroke: the text is kept (per-input setData; pagehide flush, decision 71)',
    () => ({ ok: kept === "fresh", detail: kept }),
  );
  await page.getByRole("textbox", { name: "Note text" }).click();
  await page.keyboard.press("End");
  await page.waitForTimeout(1200);
  await page.keyboard.type(" word");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await waitStage(page, "root");
  const textNow = async () =>
    (await call(page, "workspace.card.get", { cardId: id })).structured.data.text;
  const typed5 = await textNow();
  await page.locator("main > header h1").focus();
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(200);
  const undone = await textNow();
  await R.check(
    'N3 typing " word" then Ctrl+Z outside the textarea undoes the whole word (one coalesced step)',
    () => ({ ok: typed5 === "fresh word" && undone === "fresh", detail: J({ typed5, undone }) }),
  );
});

{
  const B = typed("Bogus card", "bogus", { keep: [1, "two", { three: true }] });
  const A = card("Plain");
  await block("C4", { seedJson: seedOf([A, B]) }, async ({ page }) => {
    const body = await thumbBody(page, B.id).innerText();
    await R.check('C4a type "bogus": the thumbnail shows "Unknown type bogus"', () => ({
      ok: /Unknown type bogus/.test(body),
      detail: body,
    }));
    const tb = await toolbarLabels(page.locator(thumbSel(B.id)));
    const why = await page
      .locator(`${thumbSel(B.id)} button[aria-label="Add card"]`)
      .getAttribute("aria-description");
    await R.check(
      "C4b Add is shown disabled with the reason (decision 67a: an unknown type keeps every control)",
      () => ({ ok: tb[0] === "Add card(disabled)" && !!why, detail: J({ tb, why }) }),
    );
    const footer = page.locator(`${thumbSel(B.id)} [data-tile-title]`);
    await footer.getByRole("button", { name: "Bogus card", exact: true }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Renamed bogus");
    await page.keyboard.press("Enter");
    const s = await waitStoredNode(page, B.id, (n) => n.title === "Renamed bogus");
    await R.check(
      "C4c it can be renamed; after the save its type and data are unchanged, autoTitle false",
      () => ({
        ok:
          s?.title === "Renamed bogus" &&
          s.type === "bogus" &&
          J(s.data) === J(B.data) &&
          s.autoTitle === false,
        detail: J(s),
      }),
    );
    await page.locator(`${thumbSel(B.id)} button[aria-label="Open"]`).click();
    await waitStage(page, B.id);
    const full = await page.locator("main").innerText();
    const tbFull = await toolbarLabels(titleBar(page));
    await R.check(
      'C4d opened: the full view says "Unknown type bogus"; title bar Add disabled',
      () => ({
        ok: /Unknown type bogus/.test(full) && tbFull[0] === "Add card(disabled)",
        detail: J(tbFull),
      }),
    );
    await page.screenshot({ path: join(OUT, "fxct-unknown-full.png") });
    await page.keyboard.press("Escape");
    await waitStage(page, "root");
    await openMenuOn(page, B.id);
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete card?" });
    const asked = await dialog.waitFor({ timeout: 2000 }).then(
      () => true,
      () => false,
    );
    if (asked) await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await waitStoredNode(page, B.id, (n) => !n);
    const gone = await stored(page);
    const tile = await page.locator(thumbSel(B.id)).count();
    await R.check(
      "C4e it can be deleted, after the confirmation (an unknown type has no defaultData to compare, spec 05-shell §4.6)",
      async () => ({
        ok: asked && !findIn(gone.tree, B.id) && tile === 0,
        detail: J({ asked, stored: !!findIn(gone.tree, B.id), tile }),
      }),
    );
  });
}

{
  const A = card("Alpha", [card("A1", [card("A1a")]), card("A2")]);
  await block(
    "C5",
    { seedJson: seedOf([card("Zero"), A]), permissions: ["clipboard-read", "clipboard-write"] },
    async ({ page }) => {
      await openMenuOn(page, A.id);
      await page.getByRole("menuitem", { name: "Settings" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor({ state: "visible", timeout: 2000 });
      const text = await dialog.innerText();
      const uuid = await dialog.locator("[data-settings-uuid]").innerText();
      const heading = await dialog.locator("h2").innerText();
      const focused = await page.evaluate(() => document.activeElement?.textContent.trim());
      await R.check(
        'C5b "Settings: Alpha" (Close focused) shows type "Card", the UUID, number 2, home path, counts (2 direct, 3 in all), links 0',
        () => ({
          ok:
            heading === "Settings: Alpha" &&
            focused === "Close" &&
            /Type\s+Card/.test(text) &&
            uuid === A.id &&
            /Number\s+2\b/.test(text) &&
            /Home path\s+Workspace › Alpha/.test(text) &&
            /2 direct, 3 in all/.test(text) &&
            /Links to this card\s+0/.test(text),
          detail: J({ heading, focused, text: text.replace(/\n/g, " | ") }),
        }),
      );
      await dialog.getByRole("button", { name: "Copy card ID" }).click();
      await page.waitForTimeout(300);
      const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
      const copied = await dialog.getByRole("button", { name: "Card ID copied" }).count();
      await R.check('C5c "Copy card ID" puts the UUID on the clipboard and confirms', () => ({
        ok: clip === A.id && copied === 1,
        detail: J({ clip, copied }),
      }));
      await page.screenshot({ path: join(OUT, "fxct-settings.png") });
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
      const dialogs = await page.getByRole("dialog").count();
      const stage = await page.locator("main").getAttribute("data-chlorofil-card");
      const focusOn = await page.evaluate(() => document.activeElement?.getAttribute("aria-label"));
      await R.check(
        "C5d Escape closes Settings only (no zoom); focus back on the ⋮ that opened the menu",
        () => ({
          ok: dialogs === 0 && stage === "root" && focusOn === "Card actions",
          detail: J({ dialogs, stage, focusOn }),
        }),
      );
      await titleBar(page).getByRole("button", { name: "Card actions" }).click();
      await page.getByRole("menuitem", { name: "Settings" }).click();
      const rootText = await page.getByRole("dialog").innerText();
      await R.check(
        'C5e root Settings: type Card, number "— (the workspace root)", 5 direct cards… (2 direct, 5 in all)',
        () => ({
          ok:
            /Type\s+Card/.test(rootText) &&
            /workspace root/.test(rootText) &&
            /2 direct, 5 in all/.test(rootText),
          detail: rootText.replace(/\n/g, " | "),
        }),
      );
      await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
      const r = await call(page, "ui.settings.open", { cardId: A.id }, "assistant");
      await R.check("C5f ui.settings.open is UI-only: refused for the assistant", () => ({
        ok: r.isError,
        detail: r.text,
      }));
    },
  );
}

{
  const N = typed("Note N", "note", { text: "hello" });
  await block("C6", { seedJson: seedOf([card("C"), N]) }, async ({ page }) => {
    const tb = await toolbarLabels(page.locator(thumbSel(N.id)));
    const why = await canCall(page, "workspace.card.create", { parentId: N.id });
    await R.check(
      'C6a note thumbnail toolbar: Plus left out (decision 67b: notes never accept children) → "Card actions", "Open"; canCall gives the reason',
      () => ({
        ok:
          J(tb) === J(["Card actions", "Open"]) &&
          typeof why === "string" &&
          /cannot hold/.test(why),
        detail: J({ tb, why }),
      }),
    );
    const dividers = await page
      .locator(`${thumbSel(N.id)} [role="group"] > span[aria-hidden="true"]`)
      .count();
    await R.check("C6b no leading divider left behind (one divider between ⋮ and Open)", () => ({
      ok: dividers === 1,
      detail: J({ dividers }),
    }));
    await page.locator(`${thumbSel(N.id)} button[aria-label="Open"]`).click();
    await waitStage(page, N.id);
    const tbFull = await toolbarLabels(titleBar(page));
    await R.check(
      'C6c note on the stage: title bar toolbar "Share", "Card actions", "Zoom out" (no Add card)',
      () => ({ ok: J(tbFull) === J(["Share", "Card actions", "Zoom out"]), detail: J(tbFull) }),
    );
    const r = await call(page, "workspace.card.create", { parentId: N.id });
    await R.check("C6d workspace.card.create under a note → isError", () => ({
      ok: r.isError,
      detail: r.text,
    }));
    await page.screenshot({ path: join(OUT, "fxct-note-stage.png") });
  });
}

await block("C7", { seedJson: null }, async ({ page }) => {
  await page
    .locator("main > header")
    .getByRole("button", { name: "Add card", exact: true })
    .click();
  await page.getByRole("menuitem", { name: "Probe", exact: true }).click();
  const root = await waitStoredNode(page, "root", (n) =>
    n.children.some((c) => c.type === "dev-probe"),
  );
  const created = root?.children.find((c) => c.type === "dev-probe");
  await R.check(
    "C7a dev build: Plus on the empty root lists Probe (dev only), which adds a dev-probe card",
    () => ({ ok: created?.title === "New Probe", detail: J(created) }),
  );
});
await block(
  "C7",
  {
    seedJson: seedOf([
      card("Box", [card("B1"), card("B2")]),
      typed("Some note", "note", { text: "x" }),
    ]),
  },
  async ({ page }) => {
    const id = (await call(page, "workspace.card.create", { parentId: "root", type: "dev-probe" }))
      .structured?.id;
    await frames(page, 3);
    await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
    await waitStage(page, id);
    const probe = page.locator("main h2", { hasText: "dev-probe (vanilla view)" });
    await probe.waitFor({ timeout: 2000 });
    const path = await page.locator('main [data-probe="path"]').innerText();
    await R.check(
      "C7b probe full view (plain DOM): shows ctx.data and ctx.path (Workspace; Phase 4 list format)",
      async () => ({
        ok:
          /ctx\.data = \{"count":0\}/.test(await page.locator("main pre").innerText()) &&
          /^root "Workspace" container root$/.test(path.trim()),
        detail: path,
      }),
    );
    await page.getByRole("button", { name: "Increment", exact: true }).click();
    const s = await waitStoredNode(page, id, (n) => n.data.count === 1);
    const shown = await page.locator("main pre").innerText();
    await R.check(
      "C7c its button calls ctx.setData: data { count: 1 } stored, the view updated through update(ctx)",
      () => ({
        ok: s?.data.count === 1 && /"count":1/.test(shown),
        detail: J({ data: s?.data, shown }),
      }),
    );
    await page.getByRole("button", { name: "Increment via action", exact: true }).click();
    const s2 = await waitStoredNode(page, id, (n) => n.data.count === 2);
    await R.check('C7d "Increment via action" calls ctx.callAction("increment"): count 2', () => ({
      ok: s2?.data.count === 2,
      detail: J(s2?.data),
    }));
    await page.reload({ waitUntil: "load" });
    await settleStage(page);
    const afterReload = await page.locator("main pre").innerText();
    await R.check(
      "C7e reload: the change persists (the stage still shows the probe with count 2)",
      () => ({ ok: /"count":2/.test(afterReload), detail: afterReload }),
    );
    for (let i = 0; i < 10; i++) {
      await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
      await waitStage(page, "root");
      await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
      await waitStage(page, id);
    }
    await page.waitForTimeout(200);
    const tree = (await stored(page)).tree;
    const count = await viewCount(page);
    const probes = await page.locator("h2", { hasText: "dev-probe (vanilla view)" }).count();
    await R.check(
      "C7f after 10 zoom out / in cycles: [data-chlorofil-card][data-size] count equals the visible cards (1, the probe), one probe view mounted",
      () => ({
        ok: count === visibleCards(tree, id) && probes === 1,
        detail: J({ count, expected: visibleCards(tree, id), probes }),
      }),
    );
    await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
    await waitStage(page, "root");
    await page.waitForTimeout(200);
    const countRoot = await viewCount(page);
    const probesRoot = await page.locator("h2", { hasText: "dev-probe (vanilla view)" }).count();
    await R.check(
      "C7g back on root: count equals visible cards (root + 3 thumbnails + 2 icons); no probe full view left",
      () => ({
        ok: countRoot === visibleCards(tree, "root") && probesRoot === 0,
        detail: J({ countRoot, expected: visibleCards(tree, "root"), probesRoot }),
      }),
    );
    const thumbText = await thumbBody(page, id).innerText();
    await R.check('C7h probe thumbnail (vanilla) renders its summary "Count: 2"', () => ({
      ok: /Count: 2/.test(thumbText),
      detail: thumbText,
    }));

    await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
    await waitStage(page, id);
    await page.locator('[data-probe="consume-escape"]').focus();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const stay = await page.locator("main").getAttribute("data-chlorofil-card");
    await R.check(
      'C8a focus the probe\'s "consume Escape" box, Escape: the stage does not zoom out',
      () => ({ ok: stay === id, detail: stay }),
    );
    await page.getByRole("button", { name: "Increment", exact: true }).focus();
    await page.keyboard.press("Escape");
    const out = await waitStage(page, "root");
    await R.check("C8b focus the probe's plain button, Escape: the stage zooms out", () => ({
      ok: out === "root",
      detail: out,
    }));

    await page.evaluate((id) => {
      const el = document.querySelector(`main article[data-chlorofil-card="${id}"] p`);
      el.dispatchEvent(
        new CustomEvent("chlorofil-set-data", {
          detail: { data: { count: 99 } },
          bubbles: true,
          composed: true,
        }),
      );
    }, id);
    await frames(page, 2);
    const s3 = (await call(page, "workspace.card.get", { cardId: id })).structured;
    await R.check(
      "S1a chlorofil-set-data from a thumbnail view is ignored (only the full view may set data)",
      () => ({ ok: s3.data.count === 2, detail: J(s3.data) }),
    );
    await page.locator(`${thumbSel(id)} button[aria-label="Open"]`).click();
    await waitStage(page, id);
    const propagated = await page.evaluate(() => {
      let reached = false;
      const spy = () => {
        reached = true;
      };
      document.addEventListener("chlorofil-set-data", spy);
      document.querySelector("main pre").dispatchEvent(
        new CustomEvent("chlorofil-set-data", {
          detail: { data: { count: 42 } },
          bubbles: true,
          composed: true,
        }),
      );
      document.removeEventListener("chlorofil-set-data", spy);
      return reached;
    });
    const s4 = await waitStoredNode(page, id, (n) => n.data.count === 42);
    await R.check(
      "S1b chlorofil-set-data from the probe's full view sets its data (owner from the event path) and stops propagation",
      () => ({
        ok: s4?.data.count === 42 && !propagated,
        detail: J({ data: s4?.data, propagated }),
      }),
    );
    await page.evaluate(() =>
      document.querySelector("main pre").dispatchEvent(
        new CustomEvent("chlorofil-set-data", {
          detail: { data: { count: "nope" } },
          bubbles: true,
          composed: true,
        }),
      ),
    );
    await frames(page, 2);
    const s5 = (await call(page, "workspace.card.get", { cardId: id })).structured;
    await R.check(
      "S1c set-data with data invalid for the type is refused (data unchanged)",
      () => ({ ok: s5.data.count === 42, detail: J(s5.data) }),
    );
    await page.evaluate(() =>
      document
        .querySelector("main pre")
        .dispatchEvent(
          new CustomEvent("chlorofil-zoom-out", { detail: {}, bubbles: true, composed: true }),
        ),
    );
    const z = await waitStage(page, "root");
    await R.check("S1d chlorofil-zoom-out from a view zooms out", () => ({
      ok: z === "root",
      detail: z,
    }));
    const boxId = tree.children[0].id;
    await page.evaluate(
      (target) =>
        document.querySelector("main article p").dispatchEvent(
          new CustomEvent("chlorofil-navigate", {
            detail: { id: target },
            bubbles: true,
            composed: true,
          }),
        ),
      boxId,
    );
    const nav = await waitStage(page, boxId);
    await R.check("S1e chlorofil-navigate { id } focuses that card", () => ({
      ok: nav === boxId,
      detail: nav,
    }));
  },
);

if (want("C10")) {
  const outDir = join(BUILDS, "card-types");
  const b = spawnSync(
    process.execPath,
    [join(APP, "node_modules/vite/bin/vite.js"), "build", "--outDir", outDir, "--emptyOutDir"],
    {
      cwd: APP,
      encoding: "utf8",
    },
  );
  const g = spawnSync("grep", ["-rn", "dev-probe", outDir], { encoding: "utf8" });
  const files = b.status === 0 ? readdirSync(join(outDir, "assets")) : [];
  const consume = files.some((f) =>
    readFileSync(join(outDir, "assets", f), "utf8").includes("Consume Escape"),
  );
  R.record(
    "C10 production build (test/e2e/out/builds/card-types): grep -rn dev-probe prints nothing (nor the probe's UI strings)",
    b.status === 0 && g.stdout.trim() === "" && !consume,
    b.status === 0 ? g.stdout.trim().slice(0, 200) : b.stderr.slice(0, 300),
  );
}

{
  const N = typed("Shopping", "note", { text: "milk" });
  const BOX = card("Box");
  await block("C11", { seedJson: seedOf([BOX, N]) }, async ({ page }) => {
    const r = await call(page, "card.note.append", { cardId: N.id, text: " more" }, "assistant");
    await frames(page, 3);
    const body = await thumbBody(page, N.id).innerText();
    const ta = await textareas(page);
    await R.check(
      'C11a assistant card.note.append on a note thumbnail: success, the thumbnail reads "milk more", no <textarea> in the DOM',
      () => ({
        ok: !r.isError && body.trim() === "milk more" && ta === 0 && r.structured?.length === 9,
        detail: J({ r, body, ta }),
      }),
    );
    const s = await waitStoredNode(page, N.id, (n) => n.data.text === "milk more");
    await R.check('C11b stored data.text "milk more"', () => ({
      ok: s?.data.text === "milk more",
    }));
    await page.locator(`${thumbSel(N.id)} button[aria-label="Open"]`).click();
    await waitStage(page, N.id);
    const value = await page.getByRole("textbox", { name: "Note text" }).inputValue();
    await R.check("C11c open the note: the textarea shows the appended text", () => ({
      ok: value === "milk more",
      detail: value,
    }));
    await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
    await waitStage(page, "root");
    await page.locator("main > header h1").focus();
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    const undone = await thumbBody(page, N.id).innerText();
    const s2 = await waitStoredNode(page, N.id, (n) => n.data.text === "milk");
    await R.check('C11d Ctrl+Z outside the textarea: the append is undone ("milk")', () => ({
      ok: undone.trim() === "milk" && s2?.data.text === "milk",
      detail: J({ undone, stored: s2?.data }),
    }));

    const cards = async () => {
      const read = [];
      for (const cardId of ["root", BOX.id, N.id])
        read.push((await call(page, "workspace.card.get", { cardId })).structured);
      return J(read);
    };
    const before = await cards();
    const r12 = await call(page, "card.note.append", { cardId: BOX.id, text: "x" }, "ui");
    await frames(page, 2);
    await R.check(
      "C12 card.note.append on a container (ui) → isError; the root, the container and the note read as before",
      async () => ({
        ok: r12.isError && before.includes(N.id) && (await cards()) === before,
        detail: r12.text,
      }),
    );
    const r12b = await call(page, "card.note.replace", { cardId: N.id, text: "eggs" }, "ui");
    const r12c = await call(page, "card.note.append", { cardId: N.id }, "ui");
    await R.check(
      "S2a card.note.replace works; card.note.append without text → isError (schema)",
      () => ({
        ok: !r12b.isError && r12c.isError && /text/.test(r12c.text),
        detail: J({ r12b, r12c }),
      }),
    );

    const res = await page.evaluate(
      (id) =>
        window.__chlorofil.registry.readResource(`chlorofil://card/${id}/summary`, "assistant"),
      N.id,
    );
    const summary = JSON.parse(res.contents[0].text);
    await R.check(
      'C14 readResource chlorofil://card/<note>/summary (assistant) returns the note\'s summary { text: "eggs" }',
      () => ({ ok: J(summary) === J({ text: "eggs" }), detail: res.contents[0].text }),
    );
    const full = JSON.parse(
      (
        await page.evaluate(
          (id) => window.__chlorofil.registry.readResource(`chlorofil://card/${id}`, "assistant"),
          N.id,
        )
      ).contents[0].text,
    );
    await R.check(
      "S2b chlorofil://card/<id>: meta with type, summary, describe() text and data",
      () => ({
        ok:
          full.meta.type === "note" &&
          full.summary.text === "eggs" &&
          full.describe === "eggs" &&
          J(full.data) === J({ text: "eggs" }),
        detail: J(full),
      }),
    );
    const boxSummary = JSON.parse(
      (
        await page.evaluate(
          (id) => window.__chlorofil.registry.readResource(`chlorofil://card/${id}/summary`, "ui"),
          "root",
        )
      ).contents[0].text,
    );
    await R.check('S2c root container summary { text: "2 cards" }', () => ({
      ok: boxSummary.text === "2 cards",
      detail: J(boxSummary),
    }));
    const getUi = await call(page, "workspace.card.get", { cardId: N.id }, "ui");
    const getAs = await call(page, "workspace.card.get", { cardId: N.id }, "assistant");
    await R.check(
      "S2d workspace.card.get: data for ui only; describe and summary for both",
      () => ({
        ok:
          J(getUi.structured.data) === J({ text: "eggs" }) &&
          !("data" in getAs.structured) &&
          getAs.structured.describe === "eggs",
        detail: J({ ui: getUi.structured, as: getAs.structured }),
      }),
    );
    const tools = await page.evaluate(() =>
      window.__chlorofil.registry.listTools("assistant").map((t) => t.name),
    );
    await R.check(
      "S2e assistant tools include card.note.append / replace and dev-probe increment, not workspace.card.setData (UI-only)",
      () => ({
        ok:
          tools.includes("card.note.append") &&
          tools.includes("card.note.replace") &&
          tools.includes("card.dev-probe.increment") &&
          !tools.includes("workspace.card.setData"),
        detail: J(tools.filter((t) => t.startsWith("card."))),
      }),
    );
    const setAs = await call(
      page,
      "workspace.card.setData",
      { cardId: N.id, data: { text: "z" } },
      "assistant",
    );
    const setBad = await call(
      page,
      "workspace.card.setData",
      { cardId: N.id, data: { text: 5 } },
      "ui",
    );
    await R.check(
      "S2f workspace.card.setData: refused for the assistant; ui with invalid data → isError",
      () => ({
        ok: setAs.isError && setBad.isError,
        detail: J({ setAs: setAs.text, setBad: setBad.text }),
      }),
    );
  });
}
await block("C13", { seedJson: seedOf([card("A")]) }, async ({ page }) => {
  const r = await registerTestType(page, { type: "fxct-ref", accepts: false, refAction: true });
  const listed = await page.evaluate(() =>
    window.__chlorofil.registry.listTools("ui").some((t) => t.name.startsWith("card.fxct-ref.")),
  );
  await R.check(
    'C13 dev build: registering a type whose action inputSchema has $ref fails with an error naming "$ref"; no tool registered',
    () => ({ ok: !r.ok && /\$ref/.test(r.message) && !listed, detail: r.message }),
  );
});

await block("S3", { seedJson: seedOf([card("A")]) }, async ({ page }) => {
  const regs = await Promise.all([
    registerTestType(page, { type: "fxct-leaf", accepts: false, controls: { add: "disable" } }),
    registerTestType(page, {
      type: "fxct-mixed",
      accepts: ["note"],
      defaultChildType: "container",
    }),
    registerTestType(page, {
      type: "fxct-mixed-hide",
      accepts: ["note"],
      defaultChildType: "container",
      controls: { add: "hide" },
    }),
  ]);
  const ids = {};
  for (const type of ["fxct-leaf", "fxct-mixed", "fxct-mixed-hide"])
    ids[type] = (
      await call(page, "workspace.card.create", { parentId: "root", type })
    ).structured?.id;
  await frames(page, 3);
  const tb = {};
  for (const [type, id] of Object.entries(ids))
    tb[type] = await toolbarLabels(page.locator(thumbSel(id)));
  await R.check(
    'S3a decision 67c: a type that accepts no children but sets controls.add "disable" shows Add disabled',
    () => ({
      ok: regs.every((r) => r.ok) && tb["fxct-leaf"][0] === "Add card(disabled)",
      detail: J(tb),
    }),
  );
  await R.check(
    "S3b a type that accepts some children but not Plus's default: Add enabled (Plus offers the accepted note type)",
    () => ({ ok: tb["fxct-mixed"][0] === "Add card", detail: J(tb["fxct-mixed"]) }),
  );
  await R.check(
    'S3c the same with controls.add "hide": Add shown (available, so "hide" does not apply)',
    () => ({ ok: tb["fxct-mixed-hide"][0] === "Add card", detail: J(tb["fxct-mixed-hide"]) }),
  );
  const note = await call(page, "workspace.card.create", {
    parentId: ids["fxct-mixed"],
    type: "note",
  });
  const box = await call(page, "workspace.card.create", {
    parentId: ids["fxct-mixed"],
    type: "container",
  });
  await R.check(
    'S3d acceptsChildren ["note"]: a note child is created, a container child refused',
    () => ({ ok: !note.isError && box.isError, detail: J({ note: note.text, box: box.text }) }),
  );
});

{
  const BAD = typed("Broken note", "note", { text: 5 });
  await block("S4", { seedJson: seedOf([card("A"), BAD]) }, async ({ page }) => {
    const body = await thumbBody(page, BAD.id).innerText();
    await R.check('S4a note with invalid data: the thumbnail shows "Invalid data"', () => ({
      ok: /Invalid data/.test(body),
      detail: body,
    }));
    await page.locator(`${thumbSel(BAD.id)} button[aria-label="Open"]`).click();
    await waitStage(page, BAD.id);
    const raw = await page.getByLabel("Stored data").innerText();
    await R.check("S4b full view: raw JSON shown read-only", () => ({
      ok: J(JSON.parse(raw)) === J({ text: 5 }),
      detail: raw,
    }));
    await page.getByRole("button", { name: "Reset to default" }).click();
    const dlg = page.locator("dialog[open]");
    await dlg.waitFor({ timeout: 2000 });
    const focusCancel = await page.evaluate(() => document.activeElement?.textContent);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    const stillHere = await page.locator("main").getAttribute("data-chlorofil-card");
    const open1 = await page.locator("dialog[open]").count();
    await R.check(
      'S4c "Reset to default" asks first (Cancel focused); Escape closes the dialog without zooming out',
      () => ({
        ok: focusCancel === "Cancel" && open1 === 0 && stillHere === BAD.id,
        detail: J({ focusCancel, open1, stillHere }),
      }),
    );
    await page.getByRole("button", { name: "Reset to default" }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Reset", exact: true }).click();
    const s = await waitStoredNode(page, BAD.id, (n) => n.data.text === "");
    const ta = await page.getByRole("textbox", { name: "Note text" }).count();
    await R.check(
      'S4d Reset: data becomes the default { text: "" }; the note view replaces the fallback',
      () => ({ ok: J(s?.data) === J({ text: "" }) && ta === 1, detail: J(s?.data) }),
    );
  });
}
await block("S5", { seedJson: seedOf([card("A")]) }, async ({ page }) => {
  await registerTestType(page, { type: "fxct-throw", accepts: false, full: "throw" });
  await registerTestType(page, { type: "fxct-lazy", accepts: false, full: "lazy" });
  const t = (await call(page, "workspace.card.create", { parentId: "root", type: "fxct-throw" }))
    .structured.id;
  const l = (await call(page, "workspace.card.create", { parentId: "root", type: "fxct-lazy" }))
    .structured.id;
  await frames(page, 2);
  await page.locator(`${thumbSel(t)} button[aria-label="Open"]`).click();
  await waitStage(page, t);
  const alert = await page
    .getByRole("alert")
    .innerText()
    .catch(() => "");
  const bar = await titleBar(page).count();
  await R.check(
    'S5a a view whose mount throws: "This card failed to render" with the message and "Reload card"; the title bar still works',
    () => ({
      ok:
        /This card failed to render/.test(alert) &&
        /probe mount failure/.test(alert) &&
        /Reload card/.test(alert) &&
        bar === 1,
      detail: alert.replace(/\n/g, " | "),
    }),
  );
  await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
  await waitStage(page, "root");
  await page.locator(`${thumbSel(l)} button[aria-label="Open"]`).click();
  await waitStage(page, l);
  const skeleton = await page.locator("main .animate-pulse").count();
  await page
    .locator("main p", { hasText: "lazy full" })
    .waitFor({ timeout: 3000 })
    .catch(() => {});
  const loaded = await page.locator("main p", { hasText: "lazy full" }).count();
  const skeletonAfter = await page.locator("main .animate-pulse").count();
  await R.check("S5b a lazy full view: skeleton while it loads, then the view", () => ({
    ok: skeleton === 1 && loaded === 1 && skeletonAfter === 0,
    detail: J({ skeleton, loaded, skeletonAfter }),
  }));
  await registerTestType(page, { type: "fxct-flaky", accepts: false, full: "flaky" });
  const f = (await call(page, "workspace.card.create", { parentId: "root", type: "fxct-flaky" }))
    .structured.id;
  await call(page, "workspace.nav.focus", { cardId: f });
  await waitStage(page, f);
  const reload = page.getByRole("alert").getByRole("button", { name: "Reload card" });
  await reload.waitFor({ state: "visible", timeout: 5000 });
  await page.evaluate(() => {
    window.__flakyUp = true;
  });
  await reload.click();
  await page
    .locator("main p", { hasText: "flaky full" })
    .waitFor({ timeout: 3000 })
    .catch(() => {});
  const retried = await page.locator("main p", { hasText: "flaky full" }).count();
  await R.check(
    "S5c a lazy full view whose load failed: Reload card loads it again and shows the view",
    () => ({ ok: retried === 1, detail: J({ retried }) }),
  );
});

await block("S8", { seedJson: seedOf([card("A")]) }, async ({ page }) => {
  await registerTestType(page, { type: "fxct-final", accepts: false, full: "final" });
  const id = (await call(page, "workspace.card.create", { parentId: "root", type: "fxct-final" }))
    .structured.id;
  await call(page, "workspace.nav.focus", { cardId: id });
  await waitStage(page, id);
  await call(page, "workspace.nav.zoomOut", {});
  await waitStage(page, "root");
  await page.waitForTimeout(300);
  const data = (await call(page, "workspace.card.get", { cardId: id })).structured.data;
  await R.check(
    "S8 rule 4: a setData made during unmount() takes effect; one made after it returns is a no-op",
    () => ({ ok: J(data) === J({ saved: "during unmount" }), detail: J(data) }),
  );
});

await block("S6", { seedJson: seedOf([card("A")]) }, async ({ page }) => {
  const id = (await call(page, "workspace.card.create", { parentId: "root", type: "note" }))
    .structured.id;
  const s0 = await waitStoredNode(page, id, (n) => !!n);
  await call(page, "workspace.card.rename", { cardId: id, title: "Named" });
  const s1 = await waitStoredNode(page, id, (n) => n.title === "Named");
  await R.check("S6a a created card has autoTitle true; a rename sets it false", () => ({
    ok: s0?.autoTitle === true && s1?.autoTitle === false,
    detail: J({ s0: s0?.autoTitle, s1: s1?.autoTitle }),
  }));
});

{
  const kids = (n) =>
    Array.from({ length: n }, (_, i) => card(`A rather long child title number ${i + 1}`));
  const T12 = card("Twelve", kids(12)),
    T9 = card("Nine", kids(9)),
    T6 = card("Six", kids(6)),
    T7 = card("Seven", kids(7)),
    E = card("Empty");
  await block("S7", { seedJson: seedOf([T12, T9, T6, T7, E]) }, async ({ page }) => {
    const rows = await page.evaluate(
      (ids) =>
        ids.map((id) => {
          const a = document.querySelector(`main article[data-chlorofil-card="${id}"]`);
          const body = a.querySelector(":scope > div");
          const bottom =
            body.getBoundingClientRect().bottom - parseFloat(getComputedStyle(body).paddingBottom);
          const icons = [...a.querySelectorAll("button[data-chlorofil-card]")];
          const more = a.innerText.match(/\+(\d+) more/);
          const moreEl = [...a.querySelectorAll("p")].find((p) => /more$/.test(p.textContent));
          return {
            icons: icons.length,
            inside: icons.every(
              (i) => i.parentElement.getBoundingClientRect().bottom <= bottom + 0.5,
            ),
            more: more ? Number(more[1]) : 0,
            moreInside: !moreEl || moreEl.getBoundingClientRect().bottom <= bottom + 0.5,
          };
        }),
      [T12.id, T9.id, T6.id, T7.id],
    );
    const counts = [12, 9, 6, 7];
    await R.check(
      'S7a icon grids fit the thumbnail: of 12, 9, 6 and 7 children at least 5 icons (all up to 6), the rest as "+N more" (wider tiles show more, decisions 215, 218); every icon and "+N more" inside the body',
      () => ({
        ok: rows.every(
          (r, i) =>
            r.icons >= iconsShown(counts[i]) &&
            r.icons + r.more === counts[i] &&
            r.inside &&
            r.moreInside,
        ),
        detail: J(rows),
      }),
    );
    await page.screenshot({ path: join(OUT, "fxct-icon-fit.png") });
    const attrs = await page.evaluate((id) => {
      const a = document.querySelector(`main article[data-chlorofil-card="${id}"]`);
      const c = a.querySelector("[data-chlorofil-card][data-size]");
      const full = document.querySelector('main > div [data-chlorofil-card][data-size="full"]');
      return {
        frameSize: a.getAttribute("data-size"),
        mainSize: document.querySelector("main").getAttribute("data-size"),
        container: c && { id: c.getAttribute("data-chlorofil-card"), size: c.dataset.size },
        full: full?.getAttribute("data-chlorofil-card"),
      };
    }, T6.id);
    await R.check(
      "S7b frames carry data-chlorofil-card without data-size; view containers carry both (thumbnail, full)",
      () => ({
        ok:
          attrs.frameSize === null &&
          attrs.mainSize === null &&
          attrs.container?.id === T6.id &&
          attrs.container.size === "thumbnail" &&
          attrs.full === "root",
        detail: J(attrs),
      }),
    );
    await call(page, "ui.theme.set", { mode: "light" });
    await page.waitForTimeout(300);
    const circle = await page.evaluate((id) => {
      const circleEl = document.querySelector(
        `main article[data-chlorofil-card="${id}"] .rounded-full`,
      );
      const lum = (c) => {
        const [r, g, b] = c
          .match(/\d+(\.\d+)?/g)
          .slice(0, 3)
          .map(Number)
          .map((v) => {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const ratio = (a, b) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const cs = getComputedStyle(circleEl);
      const card = getComputedStyle(
        document.querySelector(`main article[data-chlorofil-card="${id}"]`),
      ).backgroundColor;
      return {
        border: cs.borderTopColor,
        width: cs.borderTopWidth,
        card,
        ratio: Math.round(ratio(cs.borderTopColor, card) * 100) / 100,
      };
    }, E.id);
    await R.check(
      "S7c light theme: the empty-state circle has an outline ≥ 3:1 against the card",
      () => ({ ok: circle.width !== "0px" && circle.ratio >= 3, detail: J(circle) }),
    );
    await page.screenshot({ path: join(OUT, "fxct-empty-light.png") });
    await call(page, "ui.theme.set", { mode: "dark" });
  });
}

consoleCheck(
  R,
  log.filter(
    (l) => !/probe mount failure|The above error occurred|React will try to recreate/.test(l.text),
  ),
);
await browser.close();
R.finish();
