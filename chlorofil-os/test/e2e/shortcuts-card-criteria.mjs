/**
 * Keyboard shortcuts card (plan decision 204: a singleton system card), in
 * each shell (`react` at `/`, `wc` at test/e2e/fixtures/host/elements.html). K1 Plus on a tile does not
 * offer "Keyboard shortcuts"; `ui.shortcuts.open` creates one `shortcuts` card under the root and
 * focuses it, a second call focuses the same card, and a second create is refused
 * `singletonExists`; K2 its tile counts the rows ("N shortcuts", the type's summary text too),
 * lists rows with distinct chords and "+N more"; K3 its full view holds the single-key shortcuts
 * checkbox and lists every group of `shortcutSections` (spec 05-shell §5.4) with all their rows,
 * in order; K4 in a short viewport the stage body (inside the card, thin scrollbar) is the one
 * scroller and the last row scrolls into view.
 *
 * Runs on the dev server. Tool calls go through the page's registry (`window.__chlorofil.registry`,
 * or the element's `commands`); the expected rows come from the page's own `shortcutSections`. The
 * shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and `wc`.
 * Usage: npm run test:e2e -- shortcuts-card-criteria   (env: ONLY=react,wc, DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  DEVICE_KEY,
  frames,
  launch,
  J,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("shortcuts-card-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;

const log = [];
const browser = await launch();

/** In-page: the registry of either shell (`window.__tab.registry()`). */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  window.__tab = { registry };
};

/** A `ui` tool call: `{ isError, text, data }`. */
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

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await until(async () => (await stageOf(page)) === id);
  await frames(page, 3);
}

/** In-page: the sheet's sections as the default strings word them, and the type's summary text. */
const expected = (page) =>
  page.evaluate(async () => {
    const { shortcutSections } = await import("/src/shell-common/shortcuts.ts");
    const { DEFAULT_SHELL_STRINGS } = await import("/src/shell-common/strings.ts");
    const { getCardType } = await import("/src/core/index.ts");
    const sections = shortcutSections(DEFAULT_SHELL_STRINGS).map((s) => ({
      group: s.group,
      label: s.label,
      rows: s.rows.map((r) => r.label),
    }));
    return { sections, summary: getCardType("shortcuts")?.summarize({}).text ?? null };
  });

let pageN = 0;

/** A fresh context on `kind` with empty storage. */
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
  await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__tab?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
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

async function shortcutsChecks(tag, page) {
  const want = await expected(page);
  const total = want.sections.reduce((n, s) => n + s.rows.length, 0);

  const box = await create(page, "root", "container", { title: "Box" });
  await focus(page, "root");
  const tile = page.locator(`main article[data-chlorofil-card="${box}"]`);
  await tile.getByRole("button", { name: "Add card", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Add card" });
  await menu.waitFor({ timeout: 3000 });
  const entries = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  await page.keyboard.press("Escape");
  await call(page, "ui.shortcuts.open");
  const made = await until(async () => {
    const kids = (await children(page, "root")).filter((c) => c.type === "shortcuts");
    return kids.length === 1 && (await stageOf(page)) === kids[0].id ? kids[0].id : null;
  });
  await focus(page, "root");
  await call(page, "ui.shortcuts.open");
  const again = await until(async () => ((await stageOf(page)) === made ? made : null));
  const count = (await children(page, "root")).filter((c) => c.type === "shortcuts").length;
  const second = await call(page, "workspace.card.create", { parentId: box, type: "shortcuts" });
  R.record(
    `${tag} K1 Plus on a tile does not offer "Keyboard shortcuts"; ui.shortcuts.open creates one shortcuts card under the root and focuses it; again it focuses the same card; a second create is refused singletonExists`,
    !entries.includes("Keyboard shortcuts") &&
      entries.length > 0 &&
      !!made &&
      again === made &&
      count === 1 &&
      second.isError &&
      /already/i.test(second.text),
    J({ entries, made, again, count, second }),
  );
  if (!made) return;

  await focus(page, "root");
  const own = page.locator(`main article[data-chlorofil-card="${made}"] [data-shortcuts-tile]`);
  const tileText = await until(async () => {
    const text = (await own.count()) > 0 ? await own.first().innerText() : "";
    return text.includes(`${total} shortcuts`) ? text : null;
  });
  const rowsShown = await own.locator("[data-shortcut-row]").allInnerTexts();
  const tileRows = rowsShown.length;
  const firstRow = rowsShown[0] ?? "";
  const chords = await own.locator("[data-shortcut-row] kbd").allInnerTexts();
  const more = (await own.locator("[data-shortcuts-more]").count())
    ? await own.locator("[data-shortcuts-more]").innerText()
    : "";
  R.record(
    `${tag} K2 the tile reads "${total} shortcuts" (the type's summary text too), lists rows with distinct chords (the first row first) and "+N more" for the rest`,
    !!tileText &&
      want.summary === `${total} shortcuts` &&
      tileRows > 0 &&
      tileRows < total &&
      new Set(chords).size === chords.length &&
      firstRow.includes(want.sections[0].rows[0]) &&
      more === `+${total - tileRows} more`,
    J({ tileText, summary: want.summary, tileRows, firstRow, chords, more }),
  );

  await focus(page, made);
  const list = page.locator("main [data-shortcuts-list]").first();
  await list.waitFor({ timeout: 4000 });
  const shown = await list.locator("[data-shortcut-group]").evaluateAll((els) =>
    els.map((el) => ({
      group: el.getAttribute("data-shortcut-group"),
      label: el.querySelector("h3")?.textContent?.trim() ?? "",
      rows: [...el.querySelectorAll("dt")].map((dt) => dt.textContent.trim()),
    })),
  );
  const singleKeys = page.locator("main input[data-single-keys]");
  const checkbox = (await singleKeys.count()) === 1 && (await singleKeys.isChecked());
  await singleKeys.uncheck();
  const off = await until(() =>
    page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k) ?? "{}").singleKeys === false,
      DEVICE_KEY,
    ),
  );
  R.record(
    `${tag} K3 the full view holds the single-key shortcuts checkbox (checked; unchecking it stores singleKeys false) and lists every group of shortcutSections (${want.sections.map((s) => s.label).join(", ")}) with all their rows, in order`,
    checkbox && !!off && J(shown) === J(want.sections),
    J({ checkbox, off, shown, want: want.sections }),
  );

  await page.setViewportSize({ width: 1400, height: 400 });
  await frames(page, 4);
  const scroll = await list.evaluate((el) => {
    let node = el;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) break;
      node = node.parentElement;
    }
    if (!node || node === document.body) return null;
    const inCard = !!node.closest("main[data-chlorofil-card]");
    const thin = getComputedStyle(node).scrollbarWidth === "thin";
    const holdsAll = node.contains(node.querySelector("input[data-single-keys]"));
    let nested = false;
    for (let inner = el; inner && inner !== node; inner = inner.parentElement) {
      if (/(auto|scroll)/.test(getComputedStyle(inner).overflowY)) nested = true;
    }
    node.scrollTop = node.scrollHeight;
    const rows = el.querySelectorAll("dt");
    const last = rows[rows.length - 1].getBoundingClientRect();
    const frame = node.getBoundingClientRect();
    return {
      inCard,
      thin,
      holdsAll,
      nested,
      scrollTop: node.scrollTop,
      lastVisible: last.bottom <= frame.bottom + 1 && last.top >= frame.top - 1,
      pageScroll: document.scrollingElement.scrollTop,
    };
  });
  R.record(
    `${tag} K4 in a short viewport the stage body scrolls the whole full view (inside the card, thin scrollbar, no nested scroller; not the page), and the last row scrolls into view`,
    !!scroll &&
      scroll.inCard &&
      scroll.thin &&
      scroll.holdsAll &&
      !scroll.nested &&
      scroll.scrollTop > 0 &&
      scroll.lastVisible &&
      scroll.pageScroll === 0,
    J(scroll),
  );
}

for (const { id: kind } of shellHosts()) {
  await block(kind, kind, (page) => shortcutsChecks(kind, page));
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
