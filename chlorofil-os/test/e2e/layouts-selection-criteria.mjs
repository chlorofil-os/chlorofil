/**
 * Phase 13b — layouts and selection (plan decisions 154–157, 161, 166, 168). Exit criteria of
 * plan phase 13b. IDs: C<n> =
 * exit criterion n; C11 repeats 1, 6, 7 and 8 in the Web Components shell (W1, W6, W7, W8). C12
 * (W12 in the Web Components shell) is decision 201: grid tiles, board tiles, calendar items and
 * timeline bars are selectable as list rows are. C13 / W13 the layout picker's structured controls
 * in each shell (decision 202). W14–W16 a redraw keeps the Web Components
 * shell's controls and tiles: a table cell's draft, mounted tiles, keyboard focus. C14 / W17 a board
 * or calendar drop acts on the card it carries. C15 / W18 Settings mounts no settings view of the
 * type on invalid data. C16 the form of `ctx.mountFields` is disabled on a card the caller may only
 * view; C19 it speaks the app's strings. The unit
 * side is test/unit/core/{workspace,audit,rules,jsonSchema,navTools}.test.ts (in `npm run check`).
 *
 * Runs on the dev server: the React shell at `/` and `<chlorofil-workspace>` at
 * test/e2e/fixtures/host/elements.html, each with the fixture types of test/e2e/fixtures/layouts/types.ts
 * registered in the page through its own `@/core` (`fxls-item` with facts, runtime fields,
 * actions, a batch action and command entries; `fxls-entry`, a leaf). Tool calls go through the
 * page's registry (`window.__chlorofil.registry`, or the element's `commands`); the UI is driven
 * with clicks, keys and synthetic HTML5 drag events (a constructed DataTransfer). The shells are
 * `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and `wc`; the W checks run on `wc`, the
 * C checks on each other shell.
 * Usage: npm run test:e2e -- layouts-selection-criteria   (env: ONLY=C1,W1,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleAnimations,
  J,
  sleep,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("layouts-selection-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
/** The shells of this run: E2E_SHELL, else `react` and `wc` (test/e2e/hosts.mjs). */
const SHELLS = shellHosts();
const MONTH = new Date().toISOString().slice(0, 7);
const day = (d) => `${MONTH}-${String(d).padStart(2, "0")}`;
const LAYOUTS = ["grid", "icons", "list", "table", "board", "calendar", "timeline"];

const log = [];
const browser = await launch();

/** In-page: the registry of either shell and the fixture registration (`window.__fxls`). */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  const active = () => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  window.__fxls = { registry, active };
};

const call = registryCall({ registry: "window.__fxls.registry()" });

const check = (page, name, args) =>
  page.evaluate(([n, a]) => window.__fxls.registry().checkCall(n, a, "ui"), [name, args]);

async function create(page, parentId, type, extra = {}) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.data.id;
}

const get = async (page, id) => (await call(page, "workspace.card.get", { cardId: id })).data;
const history = async (page) => (await call(page, "workspace.history.list", { limit: 50 })).data;

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await until(async () => (await stageOf(page)) === id);
  await frames(page, 3);
}

/** Registers the fixture types in the page through its dev-server modules. */
const registerFixtures = (page) =>
  page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const { P13B_TYPES } = await import("/test/e2e/fixtures/layouts/types.ts");
    for (const def of P13B_TYPES) if (!core.getCardType(def.type)) core.registerCardType(def);
  });

let pageN = 0;

/** A fresh context on shell `kind`'s host page with empty storage and the fixtures. */
async function openShell(kind) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__fxls_cleared__") return;
    localStorage.clear();
    window.name = "__fxls_cleared__";
  });
  await context.addInitScript(PAGE_HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}${++pageN}] `);
  await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fxls?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await registerFixtures(page);
  await frames(page, 2);
  return { context, page };
}

/**
 * Runs check `id` in a fresh context: a `wc` block (the W series) on `wc`, a `react` block (the
 * C series) on every other shell of `SHELLS`, each when the run includes it.
 */
async function block(id, kind, body) {
  if (!want(id)) return;
  for (const { id: shell } of SHELLS.filter((h) => (h.id === "wc") === (kind === "wc"))) {
    let c;
    try {
      c = await openShell(shell);
      await body(c);
    } catch (e) {
      const tag = shell === kind ? id : `${id} [${shell}]`;
      R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

/** The ids of the layout items (or tiles) inside `[data-layout="<layout>"]` on the stage. */
const layoutIds = (page, layout) =>
  page
    .locator(
      layout === "grid"
        ? `main [data-layout="grid"] article[data-chlorofil-card], main [data-layout="grid"] [data-layout-item]`
        : `main [data-layout="${layout}"] [data-layout-item]`,
    )
    .evaluateAll((els) => [
      ...new Set(
        els.map((e) => e.getAttribute("data-layout-item") ?? e.getAttribute("data-chlorofil-card")),
      ),
    ]);

/**
 * The tree C1–C9 use: a container "Plan" (P) with four items (I1..I4: todo, doing, done, todo,
 * each with a due and an end date this month, points 0, 2, 5, 0) and two leaf entries (E1, E2);
 * a container "Elsewhere" (X); a trash.
 */
async function seed(page) {
  const P = await create(page, "root", "container", { title: "Plan" });
  const X = await create(page, "root", "container", { title: "Elsewhere" });
  await create(page, "root", "trash");
  const item = (title, status, d, e, points) =>
    create(page, P, "fxls-item", {
      title,
      data: { status, due: day(d), end: day(e), points },
    });
  const I1 = await item("Item one", "todo", 5, 8, 0);
  const I2 = await item("Item two", "doing", 12, 14, 2);
  const I3 = await item("Item three", "done", 20, 20, 5);
  const I4 = await item("Item four", "todo", 22, 25, 0);
  const E1 = await create(page, P, "fxls-entry", { title: "Entry one", data: { text: "first" } });
  const E2 = await create(page, P, "fxls-entry", { title: "Entry two", data: { text: "second" } });
  return { P, X, I1, I2, I3, I4, E1, E2, items: [I1, I2, I3, I4] };
}

/** P's data for `layout`: the options every layout reads. */
const layoutData = (layout, more = {}) => ({
  layout,
  layoutOptions: {
    by: { fact: "status" },
    lanes: ["todo", "doing", "done"],
    date: { fact: "due" },
    start: { fact: "due" },
    end: { fact: "end" },
    dropAction: "setStatus",
    ...more,
  },
});

const setLayout = (page, P, layout, more) =>
  call(page, "workspace.card.setData", { cardId: P, data: layoutData(layout, more) });

/** Each layout's own part (spec 10-shell-conformance §3.3), besides the grid's tiles. */
const LAYOUT_PARTS = {
  icons: "[data-layout-icons]",
  list: '[role="listbox"][aria-multiselectable="true"]',
  table: "table[data-layout-table]",
  board: "[data-lane]",
  calendar: "[data-layout-calendar]",
  timeline: "[data-layout-timeline]",
};

async function layoutsCheck(id, page) {
  const t = await seed(page);
  await focus(page, t.P);
  const seen = {};
  const marks = {};
  for (const layout of LAYOUTS) {
    await setLayout(page, t.P, layout);
    seen[layout] = await until(async () => {
      const ids = await layoutIds(page, layout);
      return t.items.every((i) => ids.includes(i)) ? ids : null;
    });
    const drawn = page.locator(`main [data-layout="${layout}"]`).first();
    const part = LAYOUT_PARTS[layout];
    marks[layout] = {
      count: await drawn.getAttribute("data-layout-count"),
      part: !part || (await drawn.locator(part).count()) > 0,
    };
  }
  await R.check(
    `${id}a a container's full view shows its children as grid, icons, list, table, board, calendar and timeline (ctx.mountLayout); the same items in each, each root with its data-layout-count and its own part`,
    () => ({
      ok: LAYOUTS.every((l) => Array.isArray(seen[l]) && marks[l].count === "6" && marks[l].part),
      detail: J(Object.fromEntries(LAYOUTS.map((l) => [l, [seen[l]?.length ?? null, marks[l]]]))),
    }),
  );
  await call(page, "ui.settings.open", { cardId: t.P });
  await page.locator("[data-layout-picker] select").first().selectOption("list");
  await page.keyboard.press("Escape");
  const picked = await until(async () => (await get(page, t.P))?.data?.layout === "list");
  const listed = await until(async () => (await layoutIds(page, "list")).length >= 4);
  await R.check(
    `${id}b the layout picker in the container's Settings view switches the layout (setData)`,
    () => ({
      ok: !!picked && !!listed,
      detail: J({ picked, listed }),
    }),
  );
  return t;
}

await block("C1", "react", async ({ page }) => {
  await layoutsCheck("C1", page);
});

await block("C2", "react", async ({ page }) => {
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "table", {
    columns: [
      { ref: { meta: "title" } },
      { ref: { fact: "status" }, label: "Status", edit: "setStatus" },
    ],
  });
  const cell = page.locator(`main [data-layout-item="${t.I1}"] [data-cell="1:status"] select`);
  await cell.waitFor({ timeout: 4000 });
  const before = (await history(page)).entries.length;
  await cell.selectOption("doing");
  const changed = await until(
    async () => (await get(page, t.I1))?.summary?.facts?.status === "doing",
  );
  const after = await history(page);
  const entry = after.entries[0];
  const undo = await call(page, "workspace.undo");
  const restored = await until(
    async () => (await get(page, t.I1))?.summary?.facts?.status === "todo",
  );
  await R.check(
    "C2 a table cell edit calls the type action (card.fxls-item.setStatus); it is audited and Undo restores it",
    () => ({
      ok:
        !!changed &&
        after.entries.length === before + 1 &&
        entry?.tool === "card.fxls-item.setStatus" &&
        !undo.isError &&
        !!restored,
      detail: J({
        changed,
        tool: entry?.tool,
        n: [before, after.entries.length],
        undo: undo.text.slice(0, 60),
        restored,
      }),
    }),
  );
});

/** A synthetic HTML5 drag of the tile or item `fromSel` onto `toSel`. */
const drag = (page, fromSel, toSel) =>
  page.evaluate(
    ([from, to]) => {
      const deep = (sel) => {
        const roots = [document];
        for (let i = 0; i < roots.length; i++) {
          for (const el of roots[i].querySelectorAll("*"))
            if (el.shadowRoot) roots.push(el.shadowRoot);
        }
        for (const r of roots) {
          const found = r.querySelector(sel);
          if (found) return found;
        }
        return null;
      };
      const src = deep(from);
      const dst = deep(to);
      if (!src || !dst) return { src: !!src, dst: !!dst };
      const dt = new DataTransfer();
      const opts = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt };
      src.dispatchEvent(new DragEvent("dragstart", opts));
      const rect = dst.getBoundingClientRect();
      const at = { clientX: rect.left + 10, clientY: rect.top + 10 };
      dst.dispatchEvent(new DragEvent("dragenter", { ...opts, ...at }));
      const over = new DragEvent("dragover", { ...opts, ...at });
      dst.dispatchEvent(over);
      dst.dispatchEvent(new DragEvent("drop", { ...opts, ...at }));
      src.dispatchEvent(new DragEvent("dragend", opts));
      return { src: true, dst: true, allowed: over.defaultPrevented };
    },
    [fromSel, toSel],
  );

const laneOf = (page, id) =>
  page
    .locator(`main [data-lane] [data-layout-item="${id}"]`)
    .first()
    .evaluate((el) => el.closest("[data-lane]")?.getAttribute("data-lane"));

await block("C3", "react", async ({ page }) => {
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "board");
  await page.locator(`main [data-lane='"todo"'] [data-layout-item="${t.I1}"]`).waitFor();
  const moved = await drag(
    page,
    `[data-lane='"todo"'] [data-layout-item="${t.I1}"] article`,
    `[data-lane='"doing"']`,
  );
  const status = await until(
    async () => (await get(page, t.I1))?.summary?.facts?.status === "doing",
  );
  const lane = await until(async () => {
    const l = await laneOf(page, t.I1);
    return l === '"doing"' ? l : null;
  });
  await R.check(
    "C3a a board drop into another lane calls the type's dropAction and the card's fact changes",
    () => ({ ok: !!moved.allowed && !!status && !!lane, detail: J({ moved, status, lane }) }),
  );
  const refused = await drag(
    page,
    `[data-lane='"done"'] [data-layout-item="${t.I3}"] article`,
    `[data-lane='"todo"']`,
  );
  const notice = await until(async () => {
    const texts = await page.locator("[data-chlorofil-toast]").allInnerTexts();
    return texts.find((s) => s.includes("Done items cannot reopen")) ?? null;
  });
  const stays = await laneOf(page, t.I3);
  const fact = (await get(page, t.I3))?.summary?.facts?.status;
  await R.check(
    "C3b a refused action leaves the card in its lane, with the refusal notice",
    () => ({
      ok: !!notice && stays === '"done"' && fact === "done",
      detail: J({ refused, notice, stays, fact }),
    }),
  );
});

await block("C4", "react", async ({ page }) => {
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "calendar");
  const days = await until(async () => {
    const out = {};
    for (const [id, d] of [
      [t.I1, 5],
      [t.I2, 12],
      [t.I3, 20],
      [t.I4, 22],
    ]) {
      out[id] = await page
        .locator(`main [data-day="${day(d)}"] [data-layout-item="${id}"]`)
        .count();
    }
    return Object.values(out).every((n) => n === 1) ? out : null;
  });
  await setLayout(page, t.P, "timeline");
  const bars = await until(async () => {
    const out = await page
      .locator("main [data-layout-timeline] [data-layout-item]")
      .evaluateAll((els) =>
        els.map((e) => [e.getAttribute("data-layout-item"), e.dataset.start, e.dataset.end]),
      );
    return out.length === 4 ? out : null;
  });
  const want1 = [t.I1, day(5), day(8)];
  await R.check(
    "C4 calendar and timeline place the cards by their date facts (due; due to end)",
    () => ({
      ok: !!days && !!bars && bars.some((b) => J(b) === J(want1)),
      detail: J({ days, bars }),
    }),
  );
});

await block("C5", "react", async ({ page }) => {
  const t = await seed(page);
  const Q = await create(page, "root", "query", {
    title: "All items",
    data: { types: ["fxls-item"], where: [{ fact: "points", op: "gte", value: 0 }] },
  });
  await focus(page, Q);
  const view = page.locator("main [data-query-view]");
  await view.waitFor({ timeout: 4000 });
  const addColumn = async (name) => {
    await page.locator("main").getByLabel("Add column", { exact: true }).fill(name);
    await page.locator("main").getByRole("button", { name: "Add column", exact: true }).click();
    await frames(page, 2);
  };
  await addColumn("points");
  await addColumn("status");
  await view.locator("label", { hasText: "Layout" }).locator("select").selectOption("table");
  await view.locator("label", { hasText: "Sort" }).locator("select").selectOption("fact:points");
  await view.getByLabel(/Ascending/).selectOption("desc");
  await view.locator("label", { hasText: "Group" }).locator("select").selectOption("fact:status");
  const saved = await until(async () => {
    const d = (await get(page, Q))?.data;
    return d?.layout === "table" && d?.group?.fact === "status" && d?.sort?.[0]?.dir === "desc"
      ? d
      : null;
  });
  await sleep(700);
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fxls?.registry(), null, { timeout: 15000 });
  await registerFixtures(page);
  const data = (await get(page, Q))?.data;
  const shown = await until(async () => {
    const headers = await page.locator("main [data-layout='table'] th").allInnerTexts();
    const groups = await page.locator("main [data-layout-group]").count();
    return headers.some((h) => h.includes("points")) && groups === 3 ? { headers, groups } : null;
  });
  await R.check(
    "C5a a query card's filters, sort, group, layout and columns (set in its editor) survive reload",
    () => ({
      ok:
        !!saved &&
        J(data?.where) === J([{ fact: "points", op: "gte", value: 0 }]) &&
        J(data?.columns) === J([{ fact: "points" }, { fact: "status" }]) &&
        J(data?.sort) === J([{ fact: "points", dir: "desc" }]) &&
        data?.layout === "table" &&
        !!shown,
      detail: J({ data, shown }),
    }),
  );
  const badge = () =>
    page
      .locator("main header [data-summary-badge]")
      .first()
      .innerText()
      .catch(() => null);
  const first = await until(async () => ((await badge()) === "4" ? "4" : null));
  await create(page, t.P, "fxls-item", { title: "Item five", data: { status: "todo", points: 1 } });
  const live = await until(async () => ((await badge()) === "5" ? "5" : null));
  await R.check("C5b its icon badge shows the live match count", () => ({
    ok: first === "4" && live === "5",
    detail: J({ first, live, now: null }),
  }));
});

async function leafCheck(id, page, kind) {
  const t = await seed(page);
  await focus(page, t.P);
  const rows = await until(async () => {
    const ids = await page
      .locator(`main [data-layout="grid"] [data-layout-item][data-leaf]`)
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-layout-item")));
    return ids.includes(t.E1) && ids.includes(t.E2) ? ids : null;
  });
  const tile = await page
    .locator(`main [data-layout="grid"] article[data-chlorofil-card="${t.E1}"]`)
    .count();
  const embedded = await page
    .locator(
      `main [data-layout-item="${t.E1}"] [data-chlorofil-card="${t.E1}"][data-size="thumbnail"]`,
    )
    .count();
  await R.check(
    `${id}a a leaf child renders in its parent's full view as a layout row embedding its thumbnail view, not as a tile`,
    () => ({ ok: !!rows && tile === 0 && embedded === 1, detail: J({ rows, tile, embedded }) }),
  );
  await call(page, "ui.panel.toggle", { open: true });
  await call(page, "ui.tree.setExpanded", { cardId: t.P, expanded: true });
  const tree = await until(async () => {
    const items = await page.locator(`[data-tree-id="${t.I1}"]`).count();
    return items > 0
      ? { items, leaf: await page.locator(`[data-tree-id="${t.E1}"]`).count() }
      : null;
  });
  await R.check(`${id}b the leaf has no tree row in the panel (its siblings do)`, () => ({
    ok: !!tree && tree.leaf === 0,
    detail: J(tree),
  }));
  await call(page, "ui.panel.toggle", { open: false });
  const found = await call(page, "workspace.search", { query: "Entry one" });
  await focus(page, "root");
  await page.locator("main h1").first().click();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("Entry one");
  const option = page.getByRole("option", { name: /Entry one/ }).first();
  await option.waitFor({ timeout: 4000 });
  await page.keyboard.press("Enter");
  const stage = await until(async () => ((await stageOf(page)) === t.P ? t.P : null));
  const revealed = await until(() =>
    page
      .evaluate(() => window.__fxls.active()?.getAttribute?.("data-layout-item") ?? null)
      .then((a) => (a === t.E1 ? a : null)),
  );
  await R.check(
    `${id}c the leaf is found by search and the switcher; choosing it puts its parent on the stage and focuses its row`,
    () => ({
      ok: (found.data?.results ?? []).some((r) => r.id === t.E1) && !!stage && !!revealed,
      detail: J({ search: found.data?.results?.map((r) => r.id), stage, revealed, kind }),
    }),
  );
  const edit = await call(page, `card.fxls-entry.edit`, { cardId: t.E1, value: "changed" });
  const entry = (await history(page)).entries[0];
  await R.check(`${id}d the leaf's edits have audit entries`, () => ({
    ok: !edit.isError && entry?.tool === "card.fxls-entry.edit",
    detail: J({ edit: edit.text.slice(0, 60), tool: entry?.tool }),
  }));
  await focus(page, "root");
  const before = await page.evaluate((leaf) => {
    document.activeElement?.blur();
    const { length } = window.history;
    window.location.hash = `#/c/${leaf}`;
    return length;
  }, t.E2);
  const atLink = await until(async () => {
    const now = await page.evaluate(() => ({
      hash: window.location.hash,
      length: window.history.length,
      row: window.__fxls.active()?.getAttribute?.("data-layout-item") ?? null,
    }));
    return now.row === t.E2 && (await stageOf(page)) === t.P ? now : null;
  });
  await R.check(
    `${id}e a pasted URL of the leaf puts its parent on the stage, in the URL too, and focuses its row, with no further history entry`,
    () => ({
      ok: !!atLink?.hash.endsWith(`/c/${t.P}`) && atLink.length === before + 1,
      detail: J({ before, atLink }),
    }),
  );
  return t;
}

await block("C6", "react", async ({ page }) => {
  await leafCheck("C6", page, "react");
});

const selectedRows = (page, scope) =>
  page
    .locator(`${scope} [aria-selected="true"]`)
    .evaluateAll((els) =>
      els.map((e) => e.getAttribute("data-tree-id") ?? e.getAttribute("data-layout-item")),
    );

async function selectionCheck(id, page) {
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "list");
  await call(page, "ui.panel.toggle", { open: true });
  await call(page, "ui.tree.setExpanded", { cardId: t.P, expanded: true });
  const row = (cardId) => page.locator(`[data-tree-id="${cardId}"]`).first();
  await row(t.I1).waitFor({ timeout: 4000 });
  await row(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await row(t.I2).click({ modifiers: ["ControlOrMeta"] });
  const byPointer = await until(async () => {
    const s = await selectedRows(page, "[role='tree']");
    return s.length === 2 ? s : null;
  });
  await row(t.I3).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Shift+ArrowDown");
  const byKeys = await until(async () => {
    const s = await selectedRows(page, "[role='tree']");
    return s.length === 4 ? s : null;
  });
  const stillOnP = (await stageOf(page)) === t.P;
  const multi = await page
    .getByRole("tree", { name: "Cards", exact: true })
    .getAttribute("aria-multiselectable");
  await R.check(
    `${id}a multi-select in the panel (aria-multiselectable): Ctrl/Cmd+click toggles rows, Space toggles and Shift+↓ extends (aria-selected), the focus stays`,
    () => ({
      ok: J(byPointer) === J([t.I1, t.I2]) && byKeys?.length === 4 && stillOnP && multi === "true",
      detail: J({ byPointer, byKeys, stillOnP, multi }),
    }),
  );
  await page.keyboard.press("Escape");
  const cleared = await until(async () => (await selectedRows(page, "[role='tree']")).length === 0);
  await call(page, "ui.panel.toggle", { open: false });
  const item = (cardId) => page.locator(`main [data-layout="list"] [data-layout-item="${cardId}"]`);
  await item(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await item(t.I3).click({ modifiers: ["ControlOrMeta"] });
  await item(t.I1).focus();
  await page.keyboard.press("Shift+ArrowDown");
  const inLayout = await until(async () => {
    const s = await selectedRows(page, "main [data-layout='list']");
    return s.length === 3 ? s : null;
  });
  const bulkBar = page.locator('main [data-bulk-bar][role="toolbar"][aria-label="Selected cards"]');
  const bar = await bulkBar.innerText({ timeout: 4000 }).catch(() => "");
  await R.check(
    `${id}b multi-select in a layout (Ctrl/Cmd+click, Shift+↓), the bulk bar "Selected cards" counts it; Escape cleared the panel's`,
    () => ({
      ok: !!cleared && inLayout?.length === 3 && bar.includes("3 selected"),
      detail: J({ cleared, inLayout, bar: bar.slice(0, 80) }),
    }),
  );
  const before = (await history(page)).entries.length;
  await page.locator(`main [data-bulk="batch:bump"]`).click();
  const bumped = await until(async () => {
    const p = await Promise.all(
      [t.I1, t.I2, t.I3].map(async (c) => (await get(page, c)).data.points),
    );
    return J(p) === J([1, 3, 6]) ? p : null;
  });
  const h1 = await history(page);
  const batchEntry = h1.entries[0];
  await call(page, "workspace.undo");
  const undone = await until(async () => {
    const p = await Promise.all(
      [t.I1, t.I2, t.I3].map(async (c) => (await get(page, c)).data.points),
    );
    return J(p) === J([0, 2, 5]) ? p : null;
  });
  await R.check(
    `${id}c a batch action over 3 selected cards (bulk bar) is one audit entry and one Undo step`,
    () => ({
      ok:
        !!bumped &&
        h1.entries.length === before + 1 &&
        batchEntry?.tool === "card.fxls-item.bump" &&
        batchEntry?.cards?.length === 3 &&
        !!undone,
      detail: J({
        bumped,
        n: [before, h1.entries.length],
        entry: batchEntry?.tool,
        cards: batchEntry?.cards?.length,
        undone,
      }),
    }),
  );
  await call(page, "ui.selection.clear");
  await item(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await item(t.I2).click({ modifiers: ["ControlOrMeta"] });
  await until(async () => (await selectedRows(page, "main [data-layout='list']")).length === 2);
  await page.locator(`main [data-bulk="move"]`).click();
  const picker = page.getByRole("dialog").filter({ hasText: "Move 2 cards to" });
  const pickerShown = await picker.waitFor({ timeout: 3000 }).then(
    () => true,
    () => false,
  );
  if (pickerShown) await page.locator(`[data-picker-id="${t.X}"]`).first().click();
  const moved = await until(async () => {
    const x = (await call(page, "workspace.card.list", { parentId: t.X })).data?.cards ?? [];
    return x.length === 2 ? x.map((c) => c.meta.id) : null;
  });
  const moveEntry = (await history(page)).entries[0];
  await focus(page, t.P);
  await item(t.I3).click({ modifiers: ["ControlOrMeta"] });
  await item(t.I4).click({ modifiers: ["ControlOrMeta"] });
  await until(async () => (await selectedRows(page, "main [data-layout='list']")).length === 2);
  await page.locator(`main [data-bulk="delete"]`).click();
  const trashed = await until(async () => {
    const left = (await call(page, "workspace.card.list", { parentId: t.P })).data.cards.map(
      (c) => c.meta.id,
    );
    return !left.includes(t.I3) && !left.includes(t.I4) ? left : null;
  });
  const trashEntry = (await history(page)).entries[0];
  await R.check(
    `${id}d bulk Move to… (the picker for the selection) and Delete take the id list: one call, one entry each`,
    () => ({
      ok:
        pickerShown &&
        J(moved?.sort()) === J([t.I1, t.I2].sort()) &&
        moveEntry?.tool === "workspace.card.move" &&
        moveEntry?.cards?.length === 2 &&
        !!trashed &&
        trashEntry?.tool === "workspace.card.trash" &&
        trashEntry?.cards?.length === 2,
      detail: J({
        pickerShown,
        moved,
        move: [moveEntry?.tool, moveEntry?.cards?.length],
        trashed,
        trash: [trashEntry?.tool, trashEntry?.cards?.length],
      }),
    }),
  );
  return t;
}

await block("C7", "react", async ({ page }) => {
  await selectionCheck("C7", page);
});

/** The ids marked `data-selected="true"` inside `[data-layout="<layout>"]` on the stage. */
const selectedItems = (page, layout) =>
  page
    .locator(`main [data-layout="${layout}"] [data-selected="true"]`)
    .evaluateAll((els) => [
      ...new Set(
        els.map((e) => e.getAttribute("data-layout-item") ?? e.getAttribute("data-chlorofil-card")),
      ),
    ]);

/** The bulk bar's text on the stage, "" without one. */
const bulkText = (page) =>
  page
    .locator("main [data-bulk-bar]")
    .innerText({ timeout: 500 })
    .catch(() => "");

/** Waits until exactly `ids` (any order) are marked selected in `layout`; them, or null. */
const selectedAre = (page, layout, ids) =>
  until(async () => {
    const s = await selectedItems(page, layout);
    return J([...s].sort()) === J([...ids].sort()) ? s : null;
  });

/**
 * Decision 201: Ctrl/Cmd-click toggles and Shift-click extends on grid tiles, board tiles, calendar
 * items and timeline bars as on list rows; Escape clears; the bulk bar counts the selection; a
 * plain click still opens.
 */
async function layoutSelectionCheck(id, page) {
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "grid");
  const tile = (cardId) =>
    page.locator(`main [data-layout="grid"] article[data-chlorofil-card="${cardId}"]`).first();
  await tile(t.I1).waitFor({ timeout: 4000 });
  await settleAnimations(page);
  await tile(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await tile(t.I3).click({ modifiers: ["ControlOrMeta"] });
  const two = await selectedAre(page, "grid", [t.I1, t.I3]);
  const twoBar = await bulkText(page);
  const stayed = (await stageOf(page)) === t.P;
  await R.check(
    `${id}a Ctrl/Cmd+click on two grid tiles selects both (data-selected), the bulk bar shows 2; the stage stays`,
    () => ({
      ok: !!two && twoBar.includes("2 selected") && stayed,
      detail: J({ two, bar: twoBar.slice(0, 60), stayed }),
    }),
  );
  await page.keyboard.press("Escape");
  const cleared = await selectedAre(page, "grid", []);
  const clearedBar = await bulkText(page);
  const notZoomed = (await stageOf(page)) === t.P;
  await tile(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await selectedAre(page, "grid", [t.I1]);
  await tile(t.I3).click({ modifiers: ["Shift"] });
  const range = await selectedAre(page, "grid", [t.I1, t.I2, t.I3]);
  const rangeBar = await bulkText(page);
  await R.check(
    `${id}b Escape clears a grid selection (the stage stays); Shift+click extends it over the tiles in grid order`,
    () => ({
      ok: !!cleared && clearedBar === "" && notZoomed && !!range && rangeBar.includes("3 selected"),
      detail: J({ cleared, clearedBar, notZoomed, range, rangeBar: rangeBar.slice(0, 60) }),
    }),
  );
  await call(page, "ui.selection.clear");
  await setLayout(page, t.P, "board");
  const boardTile = (cardId) =>
    page.locator(`main [data-lane] [data-layout-item="${cardId}"] article`).first();
  await boardTile(t.I1).waitFor({ timeout: 4000 });
  await settleAnimations(page);
  await boardTile(t.I1).click({ modifiers: ["ControlOrMeta"] });
  await boardTile(t.I2).click({ modifiers: ["ControlOrMeta"] });
  const board = await selectedAre(page, "board", [t.I1, t.I2]);
  const boardBar = await bulkText(page);
  await call(page, "ui.selection.clear");
  await setLayout(page, t.P, "calendar");
  const calItem = (d, cardId) =>
    page.locator(`main [data-day="${day(d)}"] [data-layout-item="${cardId}"]`).first();
  await calItem(5, t.I1).waitFor({ timeout: 4000 });
  await settleAnimations(page);
  await calItem(5, t.I1).click({ modifiers: ["ControlOrMeta"] });
  await calItem(12, t.I2).click({ modifiers: ["ControlOrMeta"] });
  const calendar = await selectedAre(page, "calendar", [t.I1, t.I2]);
  const calendarBar = await bulkText(page);
  await call(page, "ui.selection.clear");
  await setLayout(page, t.P, "timeline");
  const bar = (cardId) =>
    page.locator(`main [data-layout-timeline] [data-layout-item="${cardId}"]`).first();
  await bar(t.I4).waitFor({ timeout: 4000 });
  await settleAnimations(page);
  await bar(t.I4).click({ modifiers: ["ControlOrMeta"] });
  const timeline = await selectedAre(page, "timeline", [t.I4]);
  const onP = (await stageOf(page)) === t.P;
  await R.check(
    `${id}c Ctrl/Cmd+click selects board tiles, calendar items and timeline bars (data-selected, bulk bar), without opening them`,
    () => ({
      ok:
        !!board &&
        boardBar.includes("2 selected") &&
        !!calendar &&
        calendarBar.includes("2 selected") &&
        !!timeline &&
        onP,
      detail: J({
        board,
        boardBar: boardBar.slice(0, 40),
        calendar,
        calendarBar: calendarBar.slice(0, 40),
        timeline,
        onP,
      }),
    }),
  );
  await call(page, "ui.selection.clear");
  await setLayout(page, t.P, "calendar");
  await calItem(12, t.I2).waitFor({ timeout: 4000 });
  await settleAnimations(page);
  await calItem(12, t.I2).click();
  const opened = await until(async () => ((await stageOf(page)) === t.I2 ? t.I2 : null));
  await R.check(`${id}d a plain click on a calendar item still opens its card`, () => ({
    ok: !!opened,
    detail: J({ opened }),
  }));
}

await block("C12", "react", async ({ page }) => {
  await layoutSelectionCheck("C12", page);
});

async function commandsCheck(id, page) {
  const t = await seed(page);
  await focus(page, t.P);
  const tile = (cardId) => page.locator(`main article[data-chlorofil-card="${cardId}"]`).first();
  await tile(t.I1).waitFor({ timeout: 4000 });
  await tile(t.I1).locator(`[data-card-menu-button="${t.I1}"]`).click();
  const menuItem = page.getByRole("menuitem", { name: "Mark done" });
  const inMenu = await menuItem.waitFor({ timeout: 3000 }).then(
    () => true,
    () => false,
  );
  if (inMenu) await menuItem.click();
  const byMenu = await until(
    async () => (await get(page, t.I1))?.summary?.facts?.status === "done",
  );
  const button = tile(t.I2).locator(`[data-type-entry="card.fxls-item.mark"]`);
  const inToolbar = (await button.count()) === 1;
  if (inToolbar) await button.click();
  const byToolbar = await until(
    async () => (await get(page, t.I2))?.summary?.facts?.status === "done",
  );
  await focus(page, t.I4);
  await page.locator("main h1").first().click();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type(">Mark");
  const command = page.getByRole("option", { name: /Mark done/ }).first();
  const inPalette = await command.waitFor({ timeout: 3000 }).then(
    () => true,
    () => false,
  );
  if (inPalette) await page.keyboard.press("Enter");
  const byPalette = await until(
    async () => (await get(page, t.I4))?.summary?.facts?.status === "done",
  );
  await R.check(
    `${id}a a type's command entry shows in the card menu, the toolbar and the palette, and runs its action`,
    () => ({
      ok: inMenu && !!byMenu && inToolbar && !!byToolbar && inPalette && !!byPalette,
      detail: J({ inMenu, byMenu, inToolbar, byToolbar, inPalette, byPalette }),
    }),
  );
  await focus(page, t.P);
  const badge = await until(async () =>
    tile(t.I3)
      .locator("header [data-summary-badge]")
      .innerText()
      .then((s) => (s === "5" ? s : null)),
  );
  await call(page, "ui.panel.toggle", { open: true });
  await call(page, "ui.tree.setExpanded", { cardId: t.P, expanded: true });
  const rowBadge = await until(async () =>
    page
      .locator(`[data-tree-id="${t.I3}"] [data-summary-badge]`)
      .first()
      .innerText()
      .then((s) => (s === "5" ? s : null)),
  );
  await R.check(`${id}b the summary badge shows on its tile header and its panel row`, () => ({
    ok: badge === "5" && rowBadge === "5",
    detail: J({ badge, rowBadge }),
  }));
}

await block("C8", "react", async ({ page }) => {
  await commandsCheck("C8", page);
});

const FIELDS = {
  type: "object",
  properties: {
    priority: { type: "string", title: "Priority", enum: ["low", "high"] },
    estimate: { type: "integer", title: "Estimate", minimum: 0 },
  },
};

await block("C9", "react", async ({ page }) => {
  const t = await seed(page);
  await call(page, "workspace.card.setData", {
    cardId: t.P,
    data: { fieldsFor: { "fxls-item": FIELDS }, layout: "table" },
  });
  await focus(page, t.P);
  const headers = await until(async () => {
    const h = await page.locator("main [data-layout='table'] th").allInnerTexts();
    return h.some((x) => x.includes("Priority")) && h.some((x) => x.includes("Estimate"))
      ? h
      : null;
  });
  await call(page, "ui.settings.open", { cardId: t.I1 });
  const form = page.locator(`[data-fields-form="${t.I1}"]`);
  await form.waitFor({ timeout: 4000 });
  await form.locator(`select[data-field="priority"]`).selectOption({ label: "high" });
  const saved = await until(async () => (await get(page, t.I1))?.data?.fields?.priority === "high");
  const estimate = form.locator(`input[data-field="estimate"]`);
  await estimate.fill("-3");
  await estimate.press("Enter");
  const invalid = await until(async () => (await estimate.getAttribute("aria-invalid")) === "true");
  const unchanged = (await get(page, t.I1))?.data?.fields?.estimate === undefined;
  const refused = await check(page, "workspace.card.setData", {
    cardId: t.I1,
    data: { status: "todo", points: 0, fields: { estimate: -1 } },
  });
  await R.check(
    "C9 a parent's fieldsFor gives its children a settings form and table columns; values land in data.fields; an invalid value is refused",
    () => ({
      ok: !!headers && !!saved && !!invalid && unchanged && refused?.code === "invalidData",
      detail: J({ headers, saved, invalid, unchanged, refused: refused?.code ?? refused }),
    }),
  );
});

await block("C10", "react", async ({ page }) => {
  const t = await seed(page);
  const N = await create(page, "root", "note", {
    title: "Mentions",
    data: { text: ["See ", { ref: t.I1 }, " now"] },
  });
  await focus(page, N);
  const tile = page.locator(`main [data-inline-tile="${t.I1}"]`);
  const first = await until(async () => {
    const text = await tile.innerText().catch(() => "");
    return text.includes("Item one") ? text : null;
  });
  await call(page, "workspace.card.rename", { cardId: t.I1, title: "Item uno" });
  const renamed = await until(async () => {
    const text = await tile.innerText().catch(() => "");
    return text.includes("Item uno") ? text : null;
  });
  await tile.click();
  const opened = await until(async () => ((await stageOf(page)) === t.I1 ? t.I1 : null));
  await R.check(
    "C10 a note with a reference token renders the target's tile inline (ctx.renderTile) and follows its rename",
    () => ({ ok: !!first && !!renamed && !!opened, detail: J({ first, renamed, opened }) }),
  );
});

await block("W1", "wc", async ({ page }) => {
  await layoutsCheck("W1", page);
});
await block("W6", "wc", async ({ page }) => {
  await leafCheck("W6", page, "wc");
});
await block("W7", "wc", async ({ page }) => {
  await selectionCheck("W7", page);
});
await block("W8", "wc", async ({ page }) => {
  await commandsCheck("W8", page);
});
await block("W12", "wc", async ({ page }) => {
  await layoutSelectionCheck("W12", page);
});

/** The `data-lane` values of the stage's board, in order. */
const laneOrder = (page) =>
  page
    .locator("main [data-lane]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-lane")));

/** The `aria-label` of the focused element (through shadow roots). */
const focusedLabel = (page) =>
  page.evaluate(() => window.__fxls.active()?.getAttribute("aria-label"));

/**
 * The layout picker's controls (decision 202): `by` picked from the select of sources, the lanes
 * set through the list editor (reorder by click and keyboard, add, rename, a duplicate refused),
 * a table column removed and one added.
 */
async function pickerControlsCheck(id, page) {
  const t = await seed(page);
  await call(page, "workspace.card.setData", { cardId: t.P, data: { layout: "board" } });
  await focus(page, t.P);
  await call(page, "ui.settings.open", { cardId: t.P });
  const picker = page.locator("[data-layout-picker]");
  await picker.locator('[data-layout-setting="by"]').selectOption("status");
  const by = await until(async () => (await get(page, t.P))?.data?.layoutOptions?.by?.fact);
  const grouped = await until(async () => {
    const lanes = { [t.I1]: await laneOf(page, t.I1), [t.I2]: await laneOf(page, t.I2) };
    return lanes[t.I1] === '"todo"' && lanes[t.I2] === '"doing"' ? lanes : null;
  });
  await R.check(`${id}a picking a source in the "Lanes by" select groups the board by it`, () => ({
    ok: by === "status" && !!grouped,
    detail: J({ by, grouped }),
  }));
  const editor = picker.locator("[data-lane-editor]");
  const rows = () =>
    editor
      .locator("[data-lane-row]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-lane-row")));
  const prefilled = await until(async () => {
    const r = await rows();
    return r.length === 3 ? r : null;
  });
  const lanesNow = async () => (await get(page, t.P))?.data?.layoutOptions?.lanes;
  await editor.getByRole("button", { name: "Move todo up" }).click();
  await until(async () => J(await lanesNow()) === J(["doing", "todo", "done"]));
  const followed = await until(async () =>
    (await focusedLabel(page)) === "Move todo up" ? "Move todo up" : null,
  );
  await page.keyboard.press("Enter");
  const reordered = await until(async () => J(await lanesNow()) === J(["todo", "doing", "done"]));
  await editor.locator("[data-lane-new]").fill("review");
  await editor.locator("[data-lane-add]").click();
  await until(async () => (await lanesNow())?.length === 4);
  const renameInput = editor.getByLabel("Lane 4", { exact: true });
  await renameInput.fill("blocked");
  await renameInput.press("Enter");
  const lanes = await until(async () => {
    const l = await lanesNow();
    return J(l) === J(["todo", "doing", "done", "blocked"]) ? l : null;
  });
  await editor.locator("[data-lane-new]").fill("todo");
  await editor.locator("[data-lane-add]").click();
  const refused = await until(async () =>
    editor
      .getByRole("alert")
      .innerText()
      .then((s) => (s.includes("already a lane") ? s : null)),
  );
  const unchanged = J(await lanesNow()) === J(lanes);
  await page.keyboard.press("Escape");
  await settleAnimations(page);
  const shown = await until(async () => {
    const order = await laneOrder(page);
    return J(order.slice(0, 4)) === J(['"todo"', '"doing"', '"done"', '"blocked"']) ? order : null;
  });
  await R.check(
    `${id}b the lane list editor (prefilled from the data) reorders by click and keyboard, adds, renames and refuses a duplicate; the board shows its order`,
    () => ({
      ok:
        J(prefilled) === J(["doing", "done", "todo"]) &&
        !!followed &&
        !!reordered &&
        !!lanes &&
        !!refused &&
        unchanged &&
        !!shown,
      detail: J({ prefilled, followed, reordered, lanes, refused, unchanged, shown }),
    }),
  );
  await call(page, "ui.settings.open", { cardId: t.P });
  await picker.locator("select").first().selectOption("table");
  const columns = picker.locator("[data-column-editor]");
  const defaults = await until(async () => {
    const r = await columns
      .locator("[data-column-row]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-column-row")));
    return r.length >= 5 ? r : null;
  });
  await columns.getByRole("button", { name: "Remove column points" }).click();
  await until(async () => (await get(page, t.P))?.data?.layoutOptions?.columns?.length === 4);
  await columns.locator("[data-column-new]").selectOption("meta:createdAt");
  await columns.locator("[data-column-add]").click();
  const refs = await until(async () => {
    const c = (await get(page, t.P))?.data?.layoutOptions?.columns;
    return c?.length === 5 ? c.map((x) => x.ref) : null;
  });
  await page.keyboard.press("Escape");
  await settleAnimations(page);
  const headers = await until(async () => {
    const h = await page.locator("main [data-layout='table'] th").allInnerTexts();
    return h.some((x) => x.includes("createdAt")) && !h.some((x) => x.includes("points"))
      ? h
      : null;
  });
  await R.check(
    `${id}c the column list editor removes a column and adds a source; the table shows them`,
    () => ({
      ok:
        J(defaults) === J(["meta:title", "status", "points", "due", "end"]) &&
        J(refs) ===
          J([
            { meta: "title" },
            { fact: "status" },
            { fact: "due" },
            { fact: "end" },
            { meta: "createdAt" },
          ]) &&
        !!headers,
      detail: J({ defaults, refs, headers }),
    }),
  );
}

await block("C13", "react", async ({ page }) => {
  await pickerControlsCheck("C13", page);
});
await block("W13", "wc", async ({ page }) => {
  await pickerControlsCheck("W13", page);
});

/** Marks the first element of `selector` in the page, so that `isMarked` can tell a new one. */
const mark = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => {
      el.__fxlsMark = true;
    });
const isMarked = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => el.__fxlsMark === true);

await block("W14", "wc", async ({ page }) => {
  const t = await seed(page);
  await call(page, "workspace.card.setData", {
    cardId: t.P,
    data: { ...layoutData("table"), fieldsFor: { "fxls-item": FIELDS } },
  });
  await focus(page, t.P);
  const cell = page.locator(`main [data-layout-item="${t.I1}"] input[type="number"]`).first();
  await cell.waitFor({ timeout: 4000 });
  await cell.click();
  await page.keyboard.type("4");
  await call(page, "workspace.card.rename", { cardId: t.I2, title: "Item two renamed" });
  const renamed = await until(async () =>
    (await page.locator(`main [data-layout-item="${t.I2}"]`).innerText()).includes("renamed"),
  );
  await page.keyboard.type("2");
  const draft = await cell.inputValue();
  await page.keyboard.press("Enter");
  const saved = await until(async () => (await get(page, t.I1))?.data?.fields?.estimate === 42);
  await R.check("W14 a table cell keeps its draft and focus while another card changes", () => ({
    ok: !!renamed && draft === "42" && !!saved,
    detail: J({ renamed, draft, saved }),
  }));
});

await block("W15", "wc", async ({ page }) => {
  const t = await seed(page);
  const Q = await create(page, "root", "query", {
    title: "All items",
    data: { types: ["fxls-item"], where: [], layout: "grid" },
  });
  const kept = {};
  const probe = async (name, selector) => {
    await page.locator(selector).first().waitFor({ timeout: 4000 });
    await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        const host = el.getRootNode().host;
        const box = host.parentElement;
        window.__fxlsMoves = 0;
        window.__fxlsWatch = new MutationObserver((l) => (window.__fxlsMoves += l.length));
        window.__fxlsWatch.observe(box, { childList: true });
        box.__fxlsMark = true;
      });
    await call(page, "ui.selection.set", { cardIds: [t.I2] });
    await frames(page, 3);
    kept[name] = await page
      .locator(selector)
      .first()
      .evaluate((el) => {
        window.__fxlsWatch.disconnect();
        const box = el.getRootNode().host.parentElement;
        return box.__fxlsMark === true && window.__fxlsMoves === 0;
      });
    await call(page, "ui.selection.clear");
  };
  await focus(page, Q);
  await probe("query", `main [data-layout="grid"] article[data-chlorofil-card="${t.I1}"]`);
  await focus(page, t.P);
  await setLayout(page, t.P, "grid", { group: { fact: "status" } });
  await probe("grouped", `main [data-layout-group] article[data-chlorofil-card="${t.I1}"]`);
  await setLayout(page, t.P, "board");
  await probe("board", `main [data-lane] article[data-chlorofil-card="${t.I1}"]`);
  await R.check(
    "W15 the tiles of a query grid, a grouped grid and a board stay mounted when the selection changes",
    () => ({ ok: kept.query && kept.grouped && kept.board, detail: J(kept) }),
  );
});

await block("W16", "wc", async ({ page }) => {
  const t = await seed(page);
  await focus(page, t.P);
  const focusKept = {};
  const press = async (name, selector) => {
    await page.locator(selector).first().focus();
    await mark(page, selector);
    await page.keyboard.press("Enter");
    await frames(page, 3);
    focusKept[name] =
      (await isMarked(page, selector)) &&
      (await page
        .locator(selector)
        .first()
        .evaluate((el) => window.__fxls.active() === el));
  };
  await setLayout(page, t.P, "table");
  await press("sort", "main th button[data-column]");
  await setLayout(page, t.P, "calendar");
  await press("month", 'main button[aria-label="Next month"]');
  await setLayout(page, t.P, "list");
  await call(page, "ui.selection.set", { cardIds: [t.I1, t.I2] });
  await press("bulk", 'main [data-bulk="batch:bump"]');
  await R.check(
    "W16 a sort header, a month button and a bulk button keep keyboard focus when pressed",
    () => ({ ok: focusKept.sort && focusKept.month && focusKept.bulk, detail: J(focusKept) }),
  );
});

/**
 * Drags `stale` in `layout` and moves it into `parentId` mid-drag (its tile leaves the layout
 * before `dragend`), or without `parentId` starts the drag on its title, which the tile cancels (no
 * `dragend` follows); then drops plain text and card `carried` from outside on `toSel`. Resolves
 * to both cards' `fact` after each drop.
 */
async function dropAfterStaleDrag(page, { parentId, layout, stale, carried, fact, toSel }) {
  const facts = async () => {
    const out = [];
    for (const c of [stale, carried]) out.push((await get(page, c))?.summary?.facts?.[fact]);
    return out;
  };
  const item = page.locator(`main [data-layout="${layout}"] [data-layout-item="${stale}"]`);
  await item.waitFor({ timeout: 4000 });
  await settleAnimations(page);
  if (!parentId) await item.locator("[data-no-drag]").first().dispatchEvent("pointerdown");
  const source = layout === "board" ? item.locator("article").first() : item;
  const cancelled = await source.evaluate((el) => {
    const init = { bubbles: true, cancelable: true, composed: true };
    init.dataTransfer = new DataTransfer();
    window.__endDrag = () => el.dispatchEvent(new DragEvent("dragend", init));
    return !el.dispatchEvent(new DragEvent("dragstart", init));
  });
  await frames(page, 4);
  if (parentId) {
    await call(page, "workspace.card.move", { cardId: stale, newParentId: parentId });
    await item.waitFor({ state: "detached", timeout: 4000 });
    await page.evaluate(() => window.__endDrag());
  }
  const drop = (type, text) =>
    page
      .locator(toSel)
      .first()
      .evaluate(
        async (el, [type, text]) => {
          const init = { bubbles: true, cancelable: true, composed: true };
          init.dataTransfer = new DataTransfer();
          init.dataTransfer.setData(type, text);
          for (const name of ["dragover", "drop"]) {
            el.dispatchEvent(new DragEvent(name, init));
            await new Promise((done) => requestAnimationFrame(done));
          }
        },
        [type, text],
      );
  const before = await facts();
  await drop("text/plain", "not a card");
  await frames(page, 6);
  const afterText = await facts();
  await drop("application/x-chlorofil-card", carried);
  await until(async () => J(await facts()) !== J(before));
  await frames(page, 6);
  return { cancelled, before, afterText, afterCard: await facts() };
}

async function carriedDropCheck(id, page) {
  const right = (seen, to) =>
    J(seen.afterText) === J(seen.before) && J(seen.afterCard) === J([seen.before[0], to]);
  const t = await seed(page);
  await focus(page, t.P);
  await setLayout(page, t.P, "board");
  const title = await dropAfterStaleDrag(page, {
    layout: "board",
    stale: t.I4,
    carried: t.I1,
    fact: "status",
    toSel: `main [data-lane='"doing"']`,
  });
  await R.check(
    `${id}c nor on a card whose drag the tile cancelled (a press on its title, which sends no dragend)`,
    () => ({ ok: title.cancelled && right(title, "doing"), detail: J(title) }),
  );
  const board = await dropAfterStaleDrag(page, {
    parentId: t.X,
    layout: "board",
    stale: t.I1,
    carried: t.I2,
    fact: "status",
    toSel: `main [data-lane='"done"']`,
  });
  await setLayout(page, t.P, "calendar", { dropAction: "setDue" });
  const calendar = await dropAfterStaleDrag(page, {
    parentId: t.X,
    layout: "calendar",
    stale: t.I4,
    carried: t.I3,
    fact: "due",
    toSel: `main [data-day="${day(15)}"]`,
  });
  for (const [part, layout, seen, to] of [
    ["a", "board lane", board, "done"],
    ["b", "calendar day", calendar, day(15)],
  ]) {
    await R.check(
      `${id}${part} a drop on a ${layout} acts on the card it carries, not on one dragged earlier whose tile left mid-drag; a drop without a card does nothing`,
      () => ({ ok: right(seen, to), detail: J(seen) }),
    );
  }
}

await block("C14", "react", async ({ page }) => {
  await carriedDropCheck("C14", page);
});
await block("W17", "wc", async ({ page }) => {
  await carriedDropCheck("W17", page);
});

async function invalidSettingsCheck(id, page) {
  await page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const view = (text) => ({
      mount: (el) => {
        el.textContent = text;
        return { update() {}, unmount() {} };
      },
    });
    const def = {
      type: "fxls-strict",
      label: "Strict",
      icon: { name: "file-text" },
      defaultData: () => ({ ok: true }),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: () => ({ text: "strict" }),
      views: { thumbnail: view("thumb"), full: view("full"), settings: view("own settings") },
    };
    const remove = core.registerCardType(def);
    window.__stricter = () => {
      remove();
      core.registerCardType({ ...def, isValid: (d) => d?.ok === true });
    };
  });
  const valid = await create(page, "root", "fxls-strict", { data: { ok: true } });
  const invalid = await create(page, "root", "fxls-strict", { data: { ok: false } });
  await page.evaluate(() => window.__stricter());
  const shows = async (cardId) => {
    await call(page, "ui.settings.open", { cardId });
    const dialog = page.locator("dialog:not([data-exit-copy])[open]");
    await dialog.locator("[data-settings-uuid]").waitFor({ timeout: 4000 });
    await frames(page, 6);
    const shown = (await dialog.innerText()).includes("own settings");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached", timeout: 4000 });
    return shown;
  };
  const seen = { valid: await shows(valid), invalid: await shows(invalid) };
  await R.check(
    `${id} Settings mounts the type's settings view on data the type accepts, not on invalid data`,
    () => ({ ok: seen.valid && !seen.invalid, detail: J(seen) }),
  );
}

await block("C15", "react", async ({ page }) => {
  await invalidSettingsCheck("C15", page);
});
await block("W18", "wc", async ({ page }) => {
  await invalidSettingsCheck("W18", page);
});

/**
 * Focuses a new card whose full view hands an element to `ctx.mountFields`, its schema one text
 * field `note`; resolves to that field's input, drawn.
 */
async function formedStage(page) {
  await page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const thumbnail = { mount: () => ({ update() {}, unmount() {} }) };
    core.registerCardType({
      type: "fxls-formed",
      label: "Formed",
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      fields: true,
      summarize: () => ({ text: "formed" }),
      views: {
        thumbnail,
        full: {
          mount: (el, ctx) => {
            const place = document.createElement("div");
            place.dataset.formPlace = "";
            el.append(place);
            const form = ctx.mountFields?.(place);
            return { update() {}, unmount: () => form?.unmount() };
          },
        },
      },
    });
  });
  const parent = await create(page, "root", "container", { title: "Formed" });
  const schema = { type: "object", properties: { note: { type: "string", title: "Note" } } };
  await call(page, "workspace.card.setData", {
    cardId: parent,
    data: { fieldsFor: { "fxls-formed": schema } },
  });
  await focus(page, await create(page, parent, "fxls-formed"));
  const input = page.locator('main [data-form-place] input[data-field="note"]');
  await input.waitFor({ timeout: 4000 });
  return input;
}

await block("C16", "react", async ({ page }) => {
  const input = await formedStage(page);
  const editor = await input.isDisabled();
  const viewer = await until(async () => {
    await page.evaluate(() =>
      window.__chlorofil.mount.store.dispatch({
        type: "setSyncStatus",
        status: {
          state: "saved",
          pending: 0,
          conflicts: [],
          access: { roles: { root: "viewer" } },
        },
      }),
    );
    await frames(page, 3);
    return input.isDisabled();
  });
  await R.check(
    "C16 ctx.mountFields draws disabled controls on a card the caller may only view, working ones otherwise",
    () => ({ ok: !editor && !!viewer, detail: J({ editor, viewer }) }),
  );
});

await block("C19", "react", async ({ page }) => {
  const url = new URL(page.url());
  url.searchParams.set("strings", J({ fieldsHeading: "Angaben" }));
  await page.goto(url.href, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fxls?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await formedStage(page);
  const heading = await page.locator("main [data-form-place] [data-fields-form] h3").innerText();
  await R.check("C19 the form of ctx.mountFields speaks the app's strings", () => ({
    ok: heading === "Angaben",
    detail: J({ heading }),
  }));
});

consoleCheck(
  R,
  log.filter((l) => !/Done items cannot reopen|Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
