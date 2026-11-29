/**
 * The activity card and the bins it lists (decisions 187, 188, 198).
 *
 * One browser; each block keeps its own contexts and seeds. The console check is `BIN console: …`. A throw that escapes the suite
 * fails `BIN setup/flow`.
 * Usage: npm run test:e2e -- activity-bin-criteria   (env: ONLY=react-B,C1,..., DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  registryCall,
  until,
  stageOf,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const REPORT = createReporter("activity-bin-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const browser = await launch();

/**
 * One source suite's view of the shared reporter: `name(id)` puts `tag` in front of an ID that
 * `match` selects (IDs two source suites share), `record` and `check` report under that name.
 */
function tagged(tag, match) {
  const name = (id) => (match(id) ? `${tag} ${id}` : id);
  return {
    ...REPORT,
    name,
    record: (id, ok, detail) => REPORT.record(name(id), ok, detail),
    check: (id, fn) => REPORT.check(name(id), fn),
  };
}

/**
 * Activity card and trash layouts (plan decisions 187, 188), in each shell (`react` at `/`, `wc` at
 * test/e2e/fixtures/host/elements.html). B1 the trash's Settings view picks a layout ("Items", its
 * own list, by default): a shell layout replaces the item rows, Empty trash stays in the header,
 * "Items" brings the rows back; B2 in a non-default layout each item's card menu offers Restore and
 * Delete permanently, and both work; B3 an item's origin, deletion and removal dates (decision 198)
 * show in the other layouts as the Items view words them: List the same details line, Grid a
 * caption under the tile (its tooltip the full text), Table the columns From, Deleted and Removed
 * for good. A1 the workspace menu's Activity focuses the activity card
 * (created under the root on first use, never twice) and opens no dialog; A2 its full view lists
 * a fresh change with its card as a link that opens the card, and Undo on the newest change
 * reverses it; A3 its tile on the root counts the recent changes.
 *
 * Runs on the dev server. Tool calls go through the page's registry (`window.__chlorofil.registry`,
 * or the element's `commands`).
 */
async function activityBinSuite() {
  const R = tagged("BIN", (id) => id.startsWith("console"));
  const WC_PAGE = hostPage("wc");

  const log = [];

  /** In-page: the registry of either shell (`window.__tab.registry()`). */
  const PAGE_HELPERS = () => {
    const registry = () =>
      window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
    window.__tab = { registry };
  };

  const call = registryCall({ registry: "window.__tab.registry()" });

  async function create(page, parentId, type, extra = {}) {
    const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
    if (r.isError) throw new Error(`create ${type}: ${r.text}`);
    return r.data.id;
  }

  /** The live children of `parentId` as `workspace.card.list` lists them: `{ id, type }`. */
  const children = async (page, parentId) =>
    ((await call(page, "workspace.card.list", { parentId })).data?.cards ?? []).map((c) => ({
      id: c.meta.id,
      type: c.meta.type,
    }));

  const get = async (page, id) => (await call(page, "workspace.card.get", { cardId: id })).data;

  async function focus(page, id) {
    await call(page, "workspace.nav.focus", { cardId: id });
    await until(async () => (await stageOf(page)) === id);
    await frames(page, 3);
  }

  let pageN = 0;

  /** A fresh context on `kind` with empty storage, the focus on the stage H1. */
  async function openShell(kind) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(() => {
      if (window.name === "__tab_cleared__") return;
      localStorage.clear();
      window.name = "__tab_cleared__";
    });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${kind}${++pageN}] `);
    await page.goto(kind === "wc" ? `${BASE_URL}${WC_PAGE}` : BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__tab?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await page.locator("main[data-chlorofil-card] h1").first().focus();
    await frames(page, 2);
    return { context, page };
  }

  async function block(tag, kind, body) {
    if (ONLY && !ONLY.has(tag)) return;
    let c;
    try {
      c = await openShell(kind);
      await body(c.page);
    } catch (e) {
      R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  /** The trash (made under the root when there is none) holding "Alpha" and "Beta". */
  async function seedTrash(page) {
    const existing = (await children(page, "root")).find((c) => c.type === "trash");
    const T = existing?.id ?? (await create(page, "root", "trash"));
    const A = await create(page, "root", "container", { title: "Alpha" });
    const B = await create(page, "root", "container", { title: "Beta" });
    for (const id of [A, B]) {
      const r = await call(page, "workspace.card.trash", { cardId: id });
      if (r.isError) throw new Error(`trash: ${r.text}`);
    }
    return { T, A, B };
  }

  const rowIds = (page) =>
    page
      .locator("main [data-trash-item]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-trash-item")));

  const layoutIds = (page, layout) =>
    page
      .locator(
        layout === "grid"
          ? `main [data-layout="grid"] article[data-chlorofil-card]`
          : `main [data-layout="${layout}"] [data-layout-item]`,
      )
      .evaluateAll((els) => [
        ...new Set(
          els.map(
            (e) => e.getAttribute("data-layout-item") ?? e.getAttribute("data-chlorofil-card"),
          ),
        ),
      ]);

  /** Picks `value` in the trash's Settings layout picker; returns the option values and labels. */
  async function pick(page, T, value) {
    await call(page, "ui.settings.open", { cardId: T });
    const select = page.locator("[data-layout-picker] select").first();
    await select.waitFor({ timeout: 4000 });
    const options = await select
      .locator("option")
      .evaluateAll((els) => els.map((o) => [o.value, o.textContent]));
    const before = await select.inputValue();
    await select.selectOption(value);
    await page.keyboard.press("Escape");
    await frames(page, 2);
    return { options, before };
  }

  /** Opens the card menu of the list row of `id` (right-click) and returns the menu. */
  async function rowMenu(page, id) {
    const row = page.locator(`main [data-layout="list"] [data-layout-item="${id}"]`).first();
    await row.waitFor({ timeout: 4000 });
    await row.click({ button: "right" });
    const menu = page.getByRole("menu").first();
    await menu.waitFor({ timeout: 3000 });
    return menu;
  }

  async function binChecks(tag, page) {
    const t = await seedTrash(page);
    await focus(page, t.T);
    const rowsBefore = await rowIds(page);
    const picked = await pick(page, t.T, "list");
    const layout = await until(async () => (await get(page, t.T))?.data?.layout === "list");
    const listed = await until(async () => {
      const ids = await layoutIds(page, "list");
      return ids.includes(t.A) && ids.includes(t.B) ? ids : null;
    });
    const rowsInList = await rowIds(page);
    const emptyButton = await page
      .locator("main")
      .first()
      .getByRole("button", { name: "Empty trash" })
      .count();
    R.record(
      `${tag} B1a the trash's Settings view offers its own list ("Items", chosen by default) and the shell layouts; picking List shows the items as the shell's list rows instead of the item rows, Empty trash still in the full view`,
      rowsBefore.length === 2 &&
        picked.before === "" &&
        picked.options[0]?.[0] === "" &&
        picked.options[0]?.[1] === "Items" &&
        picked.options.some(([v]) => v === "board") &&
        !!layout &&
        !!listed &&
        rowsInList.length === 0 &&
        emptyButton === 1,
      J({ rowsBefore, picked, layout, listed, rowsInList, emptyButton }),
    );

    const menu = await rowMenu(page, t.A);
    const labels = await menu.getByRole("menuitem").allInnerTexts();
    await menu.getByRole("menuitem", { name: "Restore" }).click();
    const restored = await until(async () =>
      (await children(page, "root")).some((c) => c.id === t.A),
    );
    const leftList = await until(async () => !(await layoutIds(page, "list")).includes(t.A));
    const menuB = await rowMenu(page, t.B);
    await menuB.getByRole("menuitem", { name: "Delete permanently" }).click();
    const dialog = page.getByRole("dialog").last();
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Delete permanently" }).click();
    const deleted = await until(
      async () => (await call(page, "workspace.card.get", { cardId: t.B })).isError,
    );
    R.record(
      `${tag} B2 in the List layout an item's card menu offers Restore and Delete permanently: Restore puts it back under the root, Delete permanently (confirmed) removes it`,
      labels.some((l) => l.trim() === "Restore") &&
        labels.some((l) => l.trim() === "Delete permanently") &&
        !!restored &&
        !!leftList &&
        !!deleted,
      J({ labels, restored, leftList, deleted }),
    );

    const C = await create(page, "root", "container", { title: "Gamma" });
    await call(page, "workspace.card.trash", { cardId: C });
    await focus(page, t.T);
    await pick(page, t.T, "grid");
    const grid = await until(async () => (await layoutIds(page, "grid")).includes(C));
    await pick(page, t.T, "");
    const unset = await until(async () => (await get(page, t.T))?.data?.layout === undefined);
    const rowsAfter = await until(async () => {
      const ids = await rowIds(page);
      return ids.includes(C) ? ids : null;
    });
    R.record(
      `${tag} B1b picking Grid shows the items as tiles; picking Items removes the layout and brings the item rows back`,
      !!grid && !!unset && !!rowsAfter,
      J({ grid, unset, rowsAfter }),
    );
  }

  /**
   * The text and tooltip of `[data-bin-facts]` inside `scope`, once it shows `Removed for good`.
   */
  const factsOf = (page, scope) =>
    until(async () => {
      const el = page.locator(`${scope} [data-bin-facts]`).first();
      if ((await el.count()) === 0) return null;
      const text = (await el.innerText()).trim();
      return /Removed for good/.test(text) ? { text, title: await el.getAttribute("title") } : null;
    });

  async function binFactChecks(tag, page) {
    const existing = (await children(page, "root")).find((c) => c.type === "trash");
    const T = existing?.id ?? (await create(page, "root", "trash"));
    const H = await create(page, "root", "container", { title: "Harbour" });
    const Z = await create(page, H, "container", { title: "Zeta" });
    const r = await call(page, "workspace.card.trash", { cardId: Z });
    if (r.isError) throw new Error(`trash: ${r.text}`);
    await focus(page, T);
    const items = await until(async () => {
      const p = page.locator(`main [data-trash-item="${Z}"] p.text-xs`).first();
      if ((await p.count()) === 0) return null;
      const text = (await p.innerText()).trim();
      return /Removed for good/.test(text) ? text : null;
    });

    await pick(page, T, "list");
    const list = await factsOf(page, `main [data-layout="list"] [data-layout-item="${Z}"]`);
    await pick(page, T, "grid");
    const grid = await factsOf(page, `main [data-layout="grid"] [data-bin-tile="${Z}"]`);
    await pick(page, T, "table");
    const table = await until(async () => {
      const heads = (await page.locator(`main [data-layout="table"] th`).allInnerTexts()).map((t) =>
        t.trim(),
      );
      const row = page.locator(`main [data-layout="table"] tr[data-layout-item="${Z}"]`).first();
      if ((await row.count()) === 0) return null;
      const cell = async (fact) =>
        (await row.locator(`[data-bin-fact="${fact}"]`).first().innerText()).trim();
      const from = await cell("from");
      const binned = await cell("binned");
      const purge = await cell("purge");
      return from && binned && purge ? { heads, from, binned, purge } : null;
    });
    R.record(
      `${tag} B3a an item's origin, age and removal date show in List as the details line the Items view shows (same text), and in Grid as a caption under its tile with the full text as tooltip`,
      !!items &&
        items.includes("From ") &&
        items.includes("Harbour") &&
        items.includes("Deleted today") &&
        list?.text === items &&
        grid?.text === items &&
        grid?.title === items,
      J({ items, list, grid }),
    );
    R.record(
      `${tag} B3b in Table the item's facts are the columns From (its origin), Deleted and Removed for good (dates, the removal date the one the Items view names)`,
      !!table &&
        ["From", "Deleted", "Removed for good"].every((h) => table.heads.includes(h)) &&
        table.from.includes("Harbour") &&
        !!items?.includes(`Removed for good on ${table.purge}`),
      J({ table, items }),
    );
  }

  /** The root's activity children (`workspace.card.list`). */
  const rootActivities = async (page) =>
    (await children(page, "root")).filter((c) => c.type === "activity").map((c) => c.id);

  async function openFromMenu(page) {
    await page.getByRole("button", { name: "Workspace menu" }).first().click();
    const item = page.getByRole("menuitem", { name: "Activity" }).first();
    await item.waitFor({ timeout: 3000 });
    await item.click();
  }

  const entryIds = (page) =>
    page
      .locator("main [data-activity-list] [data-activity-entry]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-activity-entry")));

  async function activityChecks(tag, page) {
    const D = await create(page, "root", "container", { title: "Delta" });
    await openFromMenu(page);
    const made = await until(async () => {
      const ids = await rootActivities(page);
      return ids.length === 1 ? ids[0] : null;
    });
    const staged = await until(async () => made && (await stageOf(page)) === made);
    const dialogs = await page.locator('[data-sheet="activity"], dialog[open]').count();
    const listed = await until(async () => (await entryIds(page)).length > 0);
    R.record(
      `${tag} A1a the workspace menu's Activity creates the activity card under the root and focuses it; no dialog opens`,
      !!made && !!staged && dialogs === 0 && !!listed,
      J({ made, staged, dialogs, listed }),
    );

    const E = await create(page, "root", "container", { title: "Echo" });
    const fresh = await until(async () => {
      const entry = page
        .locator("main [data-activity-entry]")
        .first()
        .locator(`[data-activity-card="${E}"]`);
      return (await entry.count()) > 0;
    });
    const newest = page.locator("main [data-activity-entry]").first();
    const actor = await newest.getAttribute("data-actor");
    const undoable = (await newest.locator("[data-activity-undo]").count()) === 1;
    await newest.locator("[data-activity-undo]").click();
    const undone = await until(async () => !(await children(page, "root")).some((c) => c.id === E));
    const link = page.locator(`main [data-activity-card="${D}"]`).first();
    await link.waitFor({ timeout: 4000 });
    await link.click();
    const opened = await until(async () => (await stageOf(page)) === D);
    R.record(
      `${tag} A2 the activity card lists a fresh change first (actor You, the card as a link, Undo); Undo reverses it; a card link opens the card`,
      !!fresh && actor === "user" && undoable && !!undone && !!opened,
      J({ fresh, actor, undoable, undone, opened }),
    );

    await focus(page, "root");
    await call(page, "ui.activity.open");
    const again = await until(async () => made && (await stageOf(page)) === made);
    const count = (await rootActivities(page)).length;
    await focus(page, "root");
    const tile = page.locator(`main article[data-chlorofil-card="${made}"] [data-activity-tile]`);
    const tileText = await until(async () => {
      const text = (await tile.count()) > 0 ? await tile.first().innerText() : "";
      return /recent change/.test(text) ? text : null;
    });
    R.record(
      `${tag} A3 ui.activity.open again focuses the same card (still one); its tile on the root counts the recent changes`,
      !!again && count === 1 && !!tileText,
      J({ again, count, tileText }),
    );
  }

  for (const kind of ["react", "wc"]) {
    await block(`${kind}-B`, kind, (page) => binChecks(kind, page));
    await block(`${kind}-F`, kind, (page) => binFactChecks(kind, page));
    await block(`${kind}-A`, kind, (page) => activityChecks(kind, page));
  }

  consoleCheck(
    R,
    log.filter((l) => !/Failed to load resource/.test(l.text)),
  );
}

/**
 * Runs one source suite; a throw that escapes it fails `<name> setup/flow` and the next one runs.
 */
async function run(name, suite) {
  try {
    await suite();
  } catch (e) {
    REPORT.record(`${name} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  }
}

await run("BIN", activityBinSuite);
await browser.close();
REPORT.finish();
