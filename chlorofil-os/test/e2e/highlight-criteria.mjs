/**
 * One-highlight rule suite (spec 05-shell §3.2, §4.5):
 * menus and the Move/Copy picker.
 *
 * Exit criteria in each shell (`react` at `/`, `wc` at `test/e2e/fixtures/host/elements.html`):
 * - H1 menu: open a card menu, press Down twice (keyboard focus on item 2), move the pointer onto
 *   item 4. Exactly one item is lit: item 4 is document.activeElement (inside the shadow root for
 *   wc) and item 2 no longer shows a highlight (compare computed background-color of every item:
 *   exactly one differs from the rest).
 * - H2 menu: after H1, press Down: focus moves to item 5, still exactly one lit.
 * - H3 picker: open Move to… on a card with several valid destinations, arrow to row 2, hover row
 *   4: exactly one row lit and it is row 4; then press Down: row 5 is lit and the only one.
 * - H4 picker: hovering a disabled row (the current parent, refused alreadyThere) lights that row
 *   without moving the active row; with the pointer off the list the active row is lit again.
 *
 * Runs on the dev server, in the shells of `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react`
 * and `wc`.
 * Usage: npm run test:e2e -- highlight-criteria   (env: ONLY=react,wc, DEBUG=1,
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
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("highlight-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;

const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__thighlight`): shell registry, query through shadow roots,
 * deep active element, and background-color lit analysis across elements.
 */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  const all = (selector, root = document) => {
    const out = [...root.querySelectorAll(selector)];
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) out.push(...all(selector, el.shadowRoot));
    }
    return out;
  };
  const active = () => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  const litState = (elements) => {
    const bgs = elements.map((el) => getComputedStyle(el).backgroundColor);
    const counts = new Map();
    for (const c of bgs) counts.set(c, (counts.get(c) ?? 0) + 1);
    let base = bgs[0] ?? "";
    let max = 0;
    for (const [c, cnt] of counts) {
      if (cnt > max) {
        max = cnt;
        base = c;
      }
    }
    const litIndices = [];
    for (let i = 0; i < elements.length; i++) {
      if (bgs[i] !== base) litIndices.push(i);
    }
    return {
      bgs,
      base,
      litIndices,
      litCount: litIndices.length,
      singleLit: litIndices.length === 1 ? litIndices[0] : null,
    };
  };
  window.__thighlight = { registry, all, active, litState };
};

/** Calls a tool on the page's registry as caller "ui". */
const call = registryCall({ registry: "window.__thighlight.registry()" });

/** Creates a card of `type` under `parentId`. */
async function create(page, parentId, type, extra = {}) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.data.id;
}

/** Selector for a card's thumbnail tile article. */
const tileSel = (id) => `article[data-chlorofil-card="${id}"]`;

let pageN = 0;

/** Opens a browser context on `kind` with cleared localStorage and in-page helpers. */
async function openShell(kind, extra = {}) {
  const { init = [], ...contextOptions } = extra;
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    ...contextOptions,
  });
  await context.addInitScript(() => {
    if (window.name === "__thighlight_cleared__") return;
    localStorage.clear();
    window.name = "__thighlight_cleared__";
  });
  for (const script of init) await context.addInitScript(script);
  await context.addInitScript(PAGE_HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}${++pageN}] `);
  await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
  await ready(page);
  await frames(page, 2);
  return { context, page };
}

/** Waits for the shell's registry and stage frame. */
async function ready(page) {
  await page.waitForFunction(() => !!window.__thighlight?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
}

/**
 * Seeds cards: five destinations D0-D4 under root, a Parent container, and a Moving Card inside
 * Parent. Picker rows for Moving Card: Root (0), D0 (1), D1 (2), D2 (3), D3 (4), D4 (5), Parent (6,
 * disabled alreadyThere), Moving Card (7, disabled intoItself).
 */
async function seed(page) {
  const d0 = await create(page, "root", "container", { title: "D0" });
  const d1 = await create(page, "root", "container", { title: "D1" });
  const d2 = await create(page, "root", "container", { title: "D2" });
  const d3 = await create(page, "root", "container", { title: "D3" });
  const d4 = await create(page, "root", "container", { title: "D4" });
  const parent = await create(page, "root", "container", { title: "Parent" });
  const moving = await create(page, parent, "container", { title: "Moving Card" });
  return { d0, d1, d2, d3, d4, parent, moving };
}

/**
 * H1 & H2 menu checks:
 * H1: open card menu, press Down twice (focus item 2), hover item 4 -> exactly one lit (item 4 is
 * activeElement, item 2 unlit). H2: press Down -> focus moves to item 5, still exactly one lit.
 */
async function menuChecks(kind, page, t) {
  const tileEl = page.locator(tileSel(t.d0)).first();
  await tileEl.waitFor({ timeout: 5000 });
  await tileEl.hover();
  await tileEl.getByRole("button", { name: "Card actions", exact: true }).click();
  await page.locator('[role="menu"][data-menu-popup]').first().waitFor({ timeout: 5000 });
  await settleAnimations(page);

  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);
  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);

  const item4 = page.locator('[role="menu"] [data-menu-item]').nth(4);
  await item4.hover();
  await settleAnimations(page);

  const h1 = await page.evaluate(() => {
    const items = window.__thighlight.all("[data-menu-item]");
    const active = window.__thighlight.active();
    const lit = window.__thighlight.litState(items);
    return {
      isItem4Active: active === items[4],
      item2Unlit: lit.bgs[2] === lit.base,
      litCount: lit.litCount,
      singleLit: lit.singleLit,
    };
  });

  R.record(
    `${kind} H1 menu: open a card menu, press Down twice (keyboard focus on item 2), move the pointer onto item 4. Exactly one item is lit: item 4 is document.activeElement and item 2 no longer shows a highlight`,
    h1.isItem4Active && h1.item2Unlit && h1.litCount === 1 && h1.singleLit === 4,
    J(h1),
  );

  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);

  const h2 = await page.evaluate(() => {
    const items = window.__thighlight.all("[data-menu-item]");
    const active = window.__thighlight.active();
    const lit = window.__thighlight.litState(items);
    return {
      isItem5Active: active === items[5],
      litCount: lit.litCount,
      singleLit: lit.singleLit,
    };
  });

  R.record(
    `${kind} H2 menu: after H1, press Down: focus moves to item 5, still exactly one lit`,
    h2.isItem5Active && h2.litCount === 1 && h2.singleLit === 5,
    J(h2),
  );

  await page.keyboard.press("Escape");
  await settleAnimations(page);
}

/**
 * H3 & H4 picker checks:
 * H3: open Move to…, arrow to row 2, hover row 4 -> exactly one row lit (row 4); press Down -> row
 * 5 is lit and the only one. H4: hovering a disabled row (refused alreadyThere) lights it but keeps
 * the active row.
 */
async function pickerChecks(kind, page, t) {
  await page.mouse.move(100, 100);
  await call(page, "ui.movePicker.open", { cardId: t.moving });
  await page.locator('[role="listbox"] [role="option"]').first().waitFor({ timeout: 5000 });
  await settleAnimations(page);

  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);
  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);

  const row4 = page.locator('[role="listbox"] [role="option"]').nth(4);
  await row4.hover();
  await settleAnimations(page);

  const h3Hover = await page.evaluate(() => {
    const rows = window.__thighlight.all('[role="listbox"] [role="option"]');
    const lit = window.__thighlight.litState(rows);
    return {
      litCount: lit.litCount,
      singleLit: lit.singleLit,
    };
  });

  await page.keyboard.press("ArrowDown");
  await settleAnimations(page);

  const h3Down = await page.evaluate(() => {
    const rows = window.__thighlight.all('[role="listbox"] [role="option"]');
    const lit = window.__thighlight.litState(rows);
    return {
      litCount: lit.litCount,
      singleLit: lit.singleLit,
    };
  });

  R.record(
    `${kind} H3 picker: open Move to… on a card with several valid destinations, arrow to row 2, hover row 4: exactly one row lit and it is row 4; then press Down: row 5 is lit and the only one`,
    h3Hover.litCount === 1 &&
      h3Hover.singleLit === 4 &&
      h3Down.litCount === 1 &&
      h3Down.singleLit === 5,
    J({ h3Hover, h3Down }),
  );

  const pickerState = () =>
    page.evaluate(() => {
      const rows = window.__thighlight.all('[role="listbox"] [role="option"]');
      const lit = window.__thighlight.litState(rows);
      const input = window.__thighlight.all('input[role="combobox"]')[0];
      const activeDescendant = input?.getAttribute("aria-activedescendant") ?? null;
      return {
        litCount: lit.litCount,
        singleLit: lit.singleLit,
        row6Disabled: rows[6]?.getAttribute("aria-disabled") === "true",
        activeIsRow5: !!activeDescendant && rows[5]?.id === activeDescendant,
      };
    });

  await page.locator('[role="listbox"] [role="option"]').nth(6).hover();
  await settleAnimations(page);
  const h4Hover = await pickerState();
  await page.mouse.move(5, 5);
  await settleAnimations(page);
  const h4Away = await pickerState();

  R.record(
    `${kind} H4 picker: hovering a disabled row (the current parent, refused alreadyThere) lights only that row and leaves the active row (row 5); with the pointer off the list, row 5 is lit again (spec 05-shell §4.5: the hovered row, else the active one)`,
    h4Hover.row6Disabled &&
      h4Hover.litCount === 1 &&
      h4Hover.singleLit === 6 &&
      h4Hover.activeIsRow5 &&
      h4Away.litCount === 1 &&
      h4Away.singleLit === 5 &&
      h4Away.activeIsRow5,
    J({ h4Hover, h4Away }),
  );

  await page.keyboard.press("Escape");
  await settleAnimations(page);
}

/** Runs `body` within a fresh shell context; records setup failure if it throws. */
async function block(tag, kind, extra, body) {
  if (ONLY && !ONLY.has(tag)) return;
  let c;
  try {
    c = await openShell(kind, extra);
    const t = await seed(c.page);
    await body(c.page, t);
  } catch (e) {
    R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

for (const { id: kind } of shellHosts()) {
  await block(kind, kind, {}, async (page, t) => {
    await menuChecks(kind, page, t);
    await pickerChecks(kind, page, t);
  });
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
