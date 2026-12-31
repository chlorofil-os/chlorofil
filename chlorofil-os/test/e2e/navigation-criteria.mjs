/**
 * The navigation panel, crumbs, card menu and quick switcher (plan phase 1c). Seed: root with A to E,
 * C1 to C3 under C, C2a under C2 and a chain E › E1 › … › E7. `[PROXY: …]` in a check name
 * says what stands for the real thing. Screenshots: test/e2e/out/1c-*.png.
 */
import { join } from "node:path";
import {
  appUrl,
  BASE_URL,
  cardHash,
  consoleCheck,
  createReporter,
  frames,
  launch,
  OUT,
  readStored,
  settleStage,
  sleep,
  suiteShell,
  untilWith,
  openStage,
  stageId,
  waitStage,
  call,
  check,
} from "./lib.mjs";
import { cards, seedOf } from "./seed.mjs";

/* ------------------------------------------------------------------ seed */
const { card } = cards();
const C2a = card("C2a");
const C1 = card("C1"),
  C2 = card("C2", [C2a]),
  C3 = card("C3");
const A = card("A"),
  B = card("B"),
  C = card("C", [C1, C2, C3]),
  D = card("D");
let chain = card("E7");
const chainCards = [chain];
for (let i = 6; i >= 1; i--) {
  chain = card(`E${i}`, [chain]);
  chainCards.unshift(chain);
}
const E = card("E", [chain]);
const CHAIN = [E, ...chainCards];
const seed = (ui) => seedOf([A, B, C, D, E], ui);
const TITLE = Object.fromEntries([
  ["root", "Workspace"],
  ...[A, B, C, C1, C2, C2a, C3, D, ...CHAIN].map((n) => [n.id, n.title]),
]);
const short = (s) =>
  typeof s !== "string"
    ? s
    : Object.entries(TITLE).reduce((a, [id, t]) => a.replaceAll(id, `<${t}>`), s);

const SHELL = await suiteShell();
const R = createReporter("navigation-criteria");
R.info(`target: dev server ${BASE_URL}`);
const log = [];
const browser = await launch();
/** The `cards` blocks' default viewport width: the panel overlays below 1024px (decision 223). */
const CARDS_WIDTH = 1000;
/* ------------------------------------------------------------------ helpers */
/**
 * mac: simulates macOS (User-Agent Client Hints platform "macOS", navigator.platform "MacIntel",
 * a Macintosh user agent) before any app script runs, so "Ctrl/Cmd" means Cmd (spec 05-shell §2.6).
 * The viewport defaults to `CARDS_WIDTH` in `cards` (below the 1024px dock, so the panel is the
 * overlay these checks are about, decision 223) and 1280 in `classic` (docked).
 */
const MAC_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
const MAC_PLATFORM = () => {
  const report = (name, get) =>
    Object.defineProperty(Navigator.prototype, name, { configurable: true, get });
  report("platform", () => "MacIntel");
  report("userAgentData", () => ({ platform: "macOS", mobile: false, brands: [] }));
};

/** The app with `seed(ui)` stored; `mac` makes the page report macOS before any app script runs. */
const open = ({ ui = {}, mac = false, ...opts } = {}) =>
  openStage(browser, {
    seed: seed(ui),
    viewport: { width: ui.shellLayout === "classic" ? 1280 : CARDS_WIDTH, height: 800 },
    consoleLog: log,
    ...(mac ? { userAgent: MAC_UA, initScripts: [MAC_PLATFORM] } : {}),
    ...opts,
  });
const block = (id, opts, body) => R.block(id, () => open(opts), body);
const until = untilWith({ timeout: 3000, step: 25, swallow: false });
const navPanel = (page) => page.getByRole("navigation", { name: "Workspace" });
const panelEl = (page) => page.locator("#chlorofil-nav-panel");
const panelState = (page) =>
  panelEl(page).evaluate((e) => ({
    hidden: e.hidden,
    mode: e.dataset.panelMode,
    peek: e.hasAttribute("data-peek"),
  }));
const tree = (page, name) => navPanel(page).getByRole("tree", { name, exact: true });
const row = (page, treeName, title) =>
  tree(page, treeName).getByRole("treeitem", { name: title, exact: true });
const rowNames = (page, treeName) =>
  tree(page, treeName)
    .getByRole("treeitem")
    .evaluateAll((els) => els.map((e) => e.textContent.trim()));
const heading = (page, name) =>
  navPanel(page)
    .locator("h2 > button[aria-expanded]")
    .filter({ hasText: new RegExp(`^${name}$`) });
/**
 * What the panel shows when a step on it fails: its state, its section headings, the focused
 * element and the stored `ui.recent` and `ui.expandedRows`.
 */
const panelSeen = async (page) => ({
  panel: await panelState(page).catch(() => null),
  headings: await navPanel(page)
    .locator("h2")
    .allInnerTexts()
    .catch(() => null),
  focused: await page.evaluate(() => {
    const a = document.activeElement;
    return a
      ? `${a.tagName} ${a.getAttribute("aria-label") ?? a.textContent?.trim().slice(0, 30)}`
      : null;
  }),
  recent: (await stored(page))?.ui.recent?.map(short) ?? null,
  expanded: (await stored(page))?.ui.expandedRows?.map(short) ?? null,
});
const active = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return {
      tag: a?.tagName,
      role: a?.getAttribute("role"),
      label: a?.getAttribute("aria-label") ?? a?.textContent?.trim().slice(0, 40),
      current: a?.getAttribute("aria-current"),
      tree: a?.closest("[role=tree]")?.getAttribute("aria-label") ?? null,
      card: a?.getAttribute("data-chlorofil-card"),
      inMain: !!a?.closest("main"),
      inPanel: !!a?.closest("#chlorofil-nav-panel"),
    };
  });
const live = async (page) =>
  (
    (await page
      .locator('[data-chlorofil-workspace] > div[aria-live="polite"].sr-only')
      .textContent()) ?? ""
  )
    .replace(/ /g, "")
    .trim();
const waitLive = async (page, text) =>
  (await until(async () => (await live(page)) === text, 2000)) ? text : live(page);
const stored = async (page) => JSON.parse((await readStored(page)) ?? "null");
const waitStored = async (page, pred) =>
  until(async () => {
    const s = await stored(page);
    return s && pred(s) ? s : null;
  }, 4000);
const go = async (page, id) => {
  await call(page, "workspace.nav.focus", { cardId: id });
  return waitStage(page, id);
};
const thumb = (page, id) => page.locator(`main article[data-chlorofil-card="${id}"]`);
const titleBar = (page) => page.locator("main > header");
const menu = (page) => page.getByRole("menu");
const menuItems = (page) =>
  menu(page)
    .locator("[data-menu-item]")
    .evaluateAll((els) =>
      els.map((e) => ({
        name: e.dataset.label ?? e.textContent.trim(),
        role: e.getAttribute("role"),
        disabled: e.getAttribute("aria-disabled"),
        current: e.getAttribute("aria-current"),
      })),
    );
const waitMenu = (page) => menu(page).first().waitFor({ state: "visible", timeout: 2000 });
const switcher = (page) => page.getByRole("dialog", { name: "Jump to card" });
async function openPanel(page) {
  if (!(await navPanel(page).isVisible())) await page.keyboard.press("Control+Backslash");
  await navPanel(page).waitFor({ state: "visible", timeout: 2000 });
  await frames(page, 2);
}
const visible = async (loc, state = "visible", timeout = 2000) => {
  try {
    await loc.waitFor({ state, timeout });
    return true;
  } catch {
    return false;
  }
};
const J = (o) => short(JSON.stringify(o));

await block("C1", {}, async ({ page }) => {
  const addBtn = titleBar(page).getByRole("button", { name: "Add card", exact: true });
  const toggle = page.locator('button[aria-controls="chlorofil-nav-panel"]');
  const before = await navPanel(page).isVisible();
  await addBtn.focus();
  await page.keyboard.press("Control+Backslash");
  const shown = await visible(navPanel(page));
  await frames(page, 2);
  const a1 = await active(page);
  await R.check(
    'C1a fresh profile (seed has no panelVisible), cards 1000: navigation "Workspace" not visible; Control+Backslash → visible, focus on treeitem[aria-current=page] in tree "Cards"',
    () => ({
      ok:
        !before && shown && a1.role === "treeitem" && a1.current === "page" && a1.tree === "Cards",
      detail: J({ before, shown, a1 }),
    }),
  );
  await page.keyboard.press("Control+Backslash");
  const hidden = await visible(navPanel(page), "hidden");
  await frames(page, 2);
  const a2 = await active(page);
  await R.check(
    'C1b Control+Backslash again → hidden, focus back where it was (title bar "Add card")',
    () => ({
      ok: hidden && a2.label === "Add card" && a2.inMain,
      detail: J({ hidden, a2 }),
    }),
  );
  const e0 = await toggle.getAttribute("aria-expanded");
  const n0 = await toggle.getAttribute("aria-label");
  await toggle.click();
  const shown2 = await visible(navPanel(page));
  await frames(page, 2);
  const e1 = await toggle.getAttribute("aria-expanded");
  const a3 = await active(page);
  const covered = await toggle.evaluate((b) => {
    const r = b.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !b.contains(el);
  });
  if (!covered) await toggle.click();
  else
    await navPanel(page)
      .getByRole("button", { name: "Hide navigation panel", exact: true })
      .click();
  const hidden2 = await visible(navPanel(page), "hidden");
  await frames(page, 2);
  const e2 = await toggle.getAttribute("aria-expanded");
  const a4 = await active(page);
  await R.check(
    'C1c [≡] button "Show navigation panel" does the same: opens (focus on the current row in "Cards"), closes (focus back to [≡]); aria-expanded false → true → false',
    () => ({
      ok:
        n0 === "Show navigation panel" &&
        e0 === "false" &&
        shown2 &&
        e1 === "true" &&
        a3.tree === "Cards" &&
        a3.current === "page" &&
        hidden2 &&
        e2 === "false" &&
        a4.label === "Show navigation panel",
      detail: J({
        n0,
        e0,
        e1,
        e2,
        a3,
        a4,
        toggleCoveredWhileOpen: covered,
        closedWith: covered ? "panel Hide button" : "[≡]",
      }),
    }),
  );
  await page.keyboard.press("Meta+Backslash");
  await frames(page, 3);
  const m1 = await navPanel(page).isVisible();
  await page.keyboard.press("Control+Meta+Backslash");
  await frames(page, 3);
  const m2 = await navPanel(page).isVisible();
  await R.check(
    "X1d not macOS: Meta+Backslash and Control+Meta+Backslash do not toggle the panel",
    () => ({ ok: !m1 && !m2, detail: J({ metaOpened: m1, ctrlMetaOpened: m2 }) }),
  );
  await titleBar(page).locator("h1 button").click();
  const inInput = (await active(page)).tag === "INPUT";
  await page.keyboard.press("Control+Backslash");
  const m3 = await visible(navPanel(page));
  await R.check(
    "X1e Control+Backslash acts from inside a text input (stage title in edit mode)",
    () => ({ ok: inInput && m3, detail: J({ inInput, opened: m3 }) }),
  );
});
await block("C1", { seedJson: null }, async ({ page }) => {
  const v = await navPanel(page).isVisible();
  const st = await panelState(page);
  await R.check("C1f truly empty storage: panel not visible on load (layout cards)", () => ({
    ok: !v && st.hidden,
    detail: J({ v, st }),
  }));
});

await block("C2", { hash: `#/c/${C2a.id}` }, async ({ page }) => {
  await openPanel(page);
  const order = () =>
    navPanel(page).evaluate((nav) =>
      [
        ...nav.querySelectorAll(
          'button[aria-label^="Workspace menu"], button[aria-keyshortcuts$="+K"], h2',
        ),
      ].map(
        (e) =>
          e.getAttribute("aria-label") ??
          [...e.childNodes]
            .filter(
              (n) =>
                n.nodeType === Node.TEXT_NODE ||
                (n.nodeType === Node.ELEMENT_NODE && n.nodeName !== "KBD"),
            )
            .map((n) => n.textContent)
            .join("")
            .trim(),
      ),
    );
  const o1 = await order();
  const names = await navPanel(page)
    .getByRole("treeitem")
    .evaluateAll((els) => els.map((e) => e.textContent.trim()));
  const numbered = names.filter((n) => /^\d+(\.\d+)*\s/.test(n ?? ""));
  const jumpButton = navPanel(page).locator('button[aria-keyshortcuts$="+K"]');
  const jumpName = {
    label: await jumpButton.getAttribute("aria-label"),
    named: await navPanel(page).getByRole("button", { name: "Jump to…", exact: true }).count(),
  };
  await page.getByRole("button", { name: "Workspace menu: Workspace", exact: true }).click();
  await waitMenu(page);
  const jump = await menu(page)
    .getByRole("menuitem", { name: "Jump to card…", exact: true })
    .count();
  await page.keyboard.press("Escape");
  await R.check(
    'C2a order: "Workspace menu: Workspace", "Jump to…", headings Recent, Cards (no Pinned while no pins); header menu has menuitem "Jump to card…"; Jump to… is named by its text (no aria-label, WCAG 2.5.3); no numbered treeitem',
    () => ({
      ok:
        o1.join("|") === "Workspace menu: Workspace|Jump to…|Recent|Cards" &&
        jump === 1 &&
        jumpName.label === null &&
        jumpName.named === 1 &&
        numbered.length === 0 &&
        names.length > 0,
      detail: J({ order: o1, jump, jumpName, numbered, treeitems: names.length }),
    }),
  );
  await call(page, "ui.pins.add", { cardId: C1.id });
  await frames(page, 2);
  await openPanel(page);
  const o2 = await order();
  const names2 = await navPanel(page)
    .getByRole("treeitem")
    .evaluateAll((els) => els.map((e) => e.textContent.trim()));
  await R.check(
    "C2b with a pin: headings Pinned, Recent, Cards in that order, after the header and Jump; still no numbered treeitem",
    () => ({
      ok:
        o2.join("|") === "Workspace menu: Workspace|Jump to…|Pinned|Recent|Cards" &&
        !names2.some((n) => /^\d+(\.\d+)*\s/.test(n ?? "")),
      detail: J({ order: o2 }),
    }),
  );
  await jumpButton.click();
  const jumped = await visible(switcher(page));
  await page.keyboard.press("Escape");
  await R.check('C2c "Jump to…" opens the quick switcher', () => ({ ok: jumped, detail: "" }));
});

await block("C3", { hash: `#/c/${C2a.id}` }, async ({ page }) => {
  await openPanel(page);
  const c = await row(page, "Cards", "C").getAttribute("aria-expanded");
  const c2 = await row(page, "Cards", "C2").getAttribute("aria-expanded");
  const r = row(page, "Cards", "C2a");
  const cur = await r.getAttribute("aria-current");
  const inView = await r.evaluate((el) => {
    const a = el.getBoundingClientRect();
    const p = el.closest("nav").getBoundingClientRect();
    return a.top >= p.top && a.bottom <= p.bottom && a.height > 0;
  });
  await R.check(
    'C3a on #/c/<C2a>: treeitems "C" and "C2" aria-expanded=true; "C2a" aria-current=page and inside the panel\'s visible area',
    () => ({
      ok: c === "true" && c2 === "true" && cur === "page" && inView,
      detail: J({ c, c2, cur, inView }),
    }),
  );
  await row(page, "Cards", "C").focus();
  await page.keyboard.press("ArrowLeft");
  await heading(page, "Recent")
    .click({ timeout: 5000 })
    .catch(async (e) => {
      const why = String(e?.message ?? e)
        .split("\n")
        .filter((l) => l.trim().startsWith("-"))
        .slice(-2)
        .map((l) => l.trim());
      const seen = await panelSeen(page);
      throw new Error(`Recent heading click failed ${J({ why, ...seen })}`);
    });
  await frames(page, 2);
  const pre = {
    c: await row(page, "Cards", "C").getAttribute("aria-expanded"),
    rec: await heading(page, "Recent").getAttribute("aria-expanded"),
  };
  const st = await waitStored(
    page,
    (s) => !s.ui.expandedRows.includes(C.id) && (s.ui.collapsedSections ?? []).includes("recent"),
  );
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await openPanel(page);
  const post = {
    c: await row(page, "Cards", "C").getAttribute("aria-expanded"),
    rec: await heading(page, "Recent").getAttribute("aria-expanded"),
    recentTreeVisible: await tree(page, "Recent")
      .isVisible()
      .catch(() => false),
    stage: short(await stageId(page)),
  };
  await R.check(
    'C3b collapse row "C" (ArrowLeft) and section "Recent" (heading button); reload: both still collapsed',
    () => ({
      ok:
        pre.c === "false" &&
        pre.rec === "false" &&
        !!st &&
        post.c === "false" &&
        post.rec === "false" &&
        !post.recentTreeVisible,
      detail: J({ pre, saved: !!st, collapsedSections: st?.ui.collapsedSections, post }),
    }),
  );
  await heading(page, "Cards").click();
  await waitStored(page, (s) => (s.ui.collapsedSections ?? []).includes("cards"));
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  if (await navPanel(page).isVisible()) {
    await page.keyboard.press("Control+Backslash");
    await visible(navPanel(page), "hidden");
  }
  await page.keyboard.press("Control+Backslash");
  await visible(navPanel(page));
  await frames(page, 2);
  const cards = await heading(page, "Cards").getAttribute("aria-expanded");
  const a = await active(page);
  await heading(page, "Recent").click();
  await heading(page, "Cards").click();
  const re = await waitStored(page, (s) => (s.ui.collapsedSections ?? []).length === 0);
  await R.check(
    'X3c section "Cards" collapsed persists across reload; opening the panel then focuses the "Cards" heading; expanding both clears ui.collapsedSections',
    () => ({
      ok: cards === "false" && a.label === "Cards" && !!re,
      detail: J({ cards, active: a, cleared: !!re }),
    }),
  );
});

await block("C4", {}, async ({ page }) => {
  const visits = [A, B, C, C1, C2, C2a, C3, D, E, CHAIN[1], CHAIN[2], CHAIN[3]];
  for (const n of visits) await go(page, n.id);
  await openPanel(page);
  const names = await rowNames(page, "Recent");
  const expect5 = visits
    .slice(0, -1)
    .reverse()
    .slice(0, 5)
    .map((n) => n.title);
  await R.check(
    'C4a [PROXY: visits via registry workspace.nav.focus, caller ui] 12 visits: tree "Recent" has 5 treeitems, newest first, not the current card',
    () => ({
      ok: JSON.stringify(names) === JSON.stringify(expect5) && !names.includes(CHAIN[3].title),
      detail: J({ names, expect5 }),
    }),
  );
  const expect10 = ["root", ...visits.map((n) => n.id)].slice(0, -1).reverse().slice(0, 10);
  const st = await waitStored(
    page,
    (s) => JSON.stringify(s.ui.recent) === JSON.stringify(expect10),
  );
  await R.check(
    "X4a stored ui.recent is capped at 10, newest first (the card being left goes to the front)",
    async () => ({
      ok: !!st,
      detail: J({
        stored: (await stored(page)).ui.recent.map((id) => TITLE[id]),
        expect: expect10.map((id) => TITLE[id]),
      }),
    }),
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  const opts = await switcher(page)
    .getByRole("group", { name: "Recent" })
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  await page.keyboard.press("Escape");
  await visible(switcher(page), "hidden");
  const optTitles = opts.map((o) => o.split(",")[0]);
  await R.check(
    'C4b Control+K: dialog "Jump to card" lists 10 options under group "Recent" (newest first)',
    () => ({
      ok:
        opts.length === 10 &&
        JSON.stringify(optTitles) === JSON.stringify(expect10.map((id) => TITLE[id])),
      detail: J({ n: opts.length, optTitles }),
    }),
  );
  await call(page, "workspace.card.delete", { cardId: D.id });
  await frames(page, 2);
  await openPanel(page);
  const rec = await rowNames(page, "Recent");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  const opts2 = await switcher(page)
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  await page.keyboard.press("Escape");
  const st2 = await waitStored(page, (s) => !s.ui.recent.includes(D.id));
  await R.check(
    'C4c delete a listed card (D) [PROXY: workspace.card.delete via registry]: gone from tree "Recent", from the switcher and from stored ui.recent',
    () => ({
      ok:
        !rec.includes("D") &&
        !opts2.some((o) => o === "D" || o.startsWith("D,")) &&
        rec.length === 5 &&
        !!st2,
      detail: J({ rec, opts: opts2.map((o) => o.split(",")[0]) }),
    }),
  );
  await go(page, C.id);
  await go(page, A.id);
  const st3 = await waitStored(page, (s) => s.ui.recent[0] === C.id);
  const recent = st3?.ui.recent ?? (await stored(page)).ui.recent;
  await R.check(
    "X4d revisiting a listed card: it moves to the front, listed once; the current card is never listed",
    () => ({
      ok:
        !!st3 &&
        recent.filter((id) => id === C.id).length === 1 &&
        !recent.includes(A.id) &&
        recent.length <= 10,
      detail: J(recent.map((id) => TITLE[id])),
    }),
  );
});

await block("C5", { hash: `#/c/${C.id}` }, async ({ page }) => {
  await thumb(page, C1.id).getByRole("button", { name: "Card actions", exact: true }).click();
  await waitMenu(page);
  await menu(page).getByRole("menuitem", { name: "Pin to panel", exact: true }).click();
  await go(page, "root");
  await thumb(page, D.id).getByRole("button", { name: "Card actions", exact: true }).click();
  await waitMenu(page);
  await menu(page).getByRole("menuitem", { name: "Pin to panel", exact: true }).click();
  const msg = await waitLive(page, "Pinned D");
  await openPanel(page);
  const names = await rowNames(page, "Pinned");
  await R.check(
    'C5a pin C1 (on C) and D (on root) via "Card actions" → "Pin to panel": tree "Pinned" lists C1, D; live region read "Pinned D"',
    () => ({
      ok: names.join() === "C1,D" && msg === "Pinned D",
      detail: J({ names, msg }),
    }),
  );
  await row(page, "Pinned", "D").focus();
  await page.keyboard.press("Alt+Shift+ArrowUp");
  await until(async () => (await rowNames(page, "Pinned")).join() === "D,C1", 2000);
  const a =
    (await until(async () => {
      const now = await active(page);
      return now.label === "D" && now.tree === "Pinned" ? now : null;
    }, 2000)) ?? (await active(page));
  const now = await rowNames(page, "Pinned");
  const st = await waitStored(
    page,
    (s) => JSON.stringify(s.ui.pinned) === JSON.stringify([D.id, C1.id]),
  );
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await openPanel(page);
  const after = await rowNames(page, "Pinned");
  await R.check(
    "C5b focus D's row, Alt+Shift+ArrowUp → D, C1 (focus stays on D); reload: order kept",
    () => ({
      ok:
        now.join() === "D,C1" &&
        a.label === "D" &&
        a.tree === "Pinned" &&
        !!st &&
        after.join() === "D,C1",
      detail: J({ now, active: a, stored: !!st, afterReload: after }),
    }),
  );
  await row(page, "Pinned", "D").focus();
  await page.keyboard.press("Alt+Shift+ArrowDown");
  const down = await until(async () => {
    const n = await rowNames(page, "Pinned");
    return n.join() === "C1,D" ? n : null;
  }, 2000);
  await page.keyboard.press("Alt+Shift+ArrowDown");
  await frames(page, 2);
  const still = await rowNames(page, "Pinned");
  await page.keyboard.press("Alt+Shift+ArrowUp");
  await until(async () => (await rowNames(page, "Pinned")).join() === "D,C1", 2000);
  await R.check(
    "X5b Alt+Shift+ArrowDown moves D back down; at the end it stays; ArrowUp again → D, C1",
    async () => ({
      ok: !!down && still.join() === "C1,D" && (await rowNames(page, "Pinned")).join() === "D,C1",
      detail: J({ down, still }),
    }),
  );
  await page.keyboard.press("Escape");
  await visible(navPanel(page), "hidden");
  await thumb(page, D.id).getByRole("button", { name: "Card actions", exact: true }).click();
  await waitMenu(page);
  const tileMenu = await menuItems(page);
  await page.keyboard.press("Escape");
  await openPanel(page);
  await row(page, "Pinned", "D").click({ button: "right" });
  await waitMenu(page);
  const rowMenu = await menuItems(page);
  await page.keyboard.press("Escape");
  await R.check(
    "C5c D's menu now shows \"Unpin from panel\"; the Pinned row's menu adds Move up (disabled, first) / Move down",
    () => ({
      ok:
        tileMenu.some((i) => i.name === "Unpin from panel") &&
        !tileMenu.some((i) => i.name === "Pin to panel") &&
        !tileMenu.some((i) => /^Move (up|down)$/.test(i.name)) &&
        rowMenu.some((i) => i.name === "Move up" && i.disabled === "true") &&
        rowMenu.some((i) => i.name === "Move down" && i.disabled === null),
      detail: J({
        tileMenu: tileMenu.map((i) => i.name + (i.disabled ? "(disabled)" : "")),
        rowMenu: rowMenu.map((i) => i.name + (i.disabled ? "(disabled)" : "")),
      }),
    }),
  );
  await call(page, "workspace.card.delete", { cardId: D.id });
  await frames(page, 2);
  await openPanel(page);
  const rows = await rowNames(page, "Pinned");
  const st2 = await waitStored(
    page,
    (s) => JSON.stringify(s.ui.pinned) === JSON.stringify([C1.id]),
  );
  await R.check(
    'C5d delete D [PROXY: workspace.card.delete via registry]: it leaves tree "Pinned" and stored ui.pinned',
    () => ({
      ok: rows.join() === "C1" && !!st2,
      detail: J({ rows, pinned: st2?.ui.pinned }),
    }),
  );
  await row(page, "Pinned", "C1").click();
  const opened = await waitStage(page, C1.id);
  await R.check("C5e a Pinned row opens its card", () => ({
    ok: opened === C1.id,
    detail: short(opened),
  }));
});

/* ================================================================== C6 card menu */
/** The card menu's items in order (spec 05-shell §3.1; decisions 182, 214). */
const MENU_ITEMS =
  "Open|Rename|Pin to panel|Dock to side|Size|Copy link|Copy card ID|Move to…|Duplicate|History|Settings|Delete";
const NOT_YET = /^(Share…?|Move)$/;
await block(
  "C6",
  { hash: `#/c/${C.id}`, permissions: ["clipboard-read", "clipboard-write"] },
  async ({ page }) => {
    await thumb(page, C2.id).locator(":scope > header + div").click({ button: "right" });
    await waitMenu(page);
    const items = await menuItems(page);
    const mname = await menu(page).getAttribute("aria-label");
    await page.keyboard.press("Escape");
    await R.check(
      'C6a right-click C2\'s tile → menu items in order "Open", "Rename", "Pin to panel", "Dock to side", "Size", "Copy link", "Copy card ID", "Move to…", "Duplicate", "History", "Settings", "Delete"; no Share…',
      () => ({
        ok:
          items.map((i) => i.name).join("|") === MENU_ITEMS &&
          !items.some((i) => NOT_YET.test(i.name)) &&
          items.every((i) => i.role === "menuitem"),
        detail: J({ menu: mname, items: items.map((i) => i.name) }),
      }),
    );
    await thumb(page, C2.id).focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await frames(page, 2);
    const a = await active(page);
    const same = (await menuItems(page)).map((i) => i.name).join("|");
    await page.keyboard.press("Escape");
    await visible(menu(page), "hidden");
    await frames(page, 1);
    const b = await active(page);
    await R.check(
      "C6b focus C2's tile, Shift+F10 → the same menu, first item focused; Escape → closed, focus on C2's tile",
      async () => ({
        ok:
          same === MENU_ITEMS &&
          a.role === "menuitem" &&
          a.label === "Open" &&
          (await menu(page).count()) === 0 &&
          b.card === C2.id &&
          b.tag === "ARTICLE",
        detail: J({ same, a, b }),
      }),
    );
    await thumb(page, C2.id).focus();
    await page.keyboard.press("ContextMenu");
    const ctxKey = await visible(menu(page));
    const ctxItems = ctxKey ? (await menuItems(page)).map((i) => i.name).join("|") : "";
    await page.keyboard.press("Escape");
    await titleBar(page).locator("h1").click({ button: "right" });
    const tb = await visible(menu(page));
    const tbItems = tb ? (await menuItems(page)).map((i) => i.name) : [];
    await page.keyboard.press("Escape");
    await openPanel(page);
    await row(page, "Cards", "D").click({ button: "right" });
    const rowMenuOpen = await visible(menu(page));
    const rowItems = rowMenuOpen ? (await menuItems(page)).map((i) => i.name).join("|") : "";
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await visible(navPanel(page), "hidden");
    await R.check(
      "X6b other entry points: ContextMenu key on a tile, right-click on the stage title bar, right-click on a panel row (Cards) all open the card menu",
      () => ({
        ok:
          ctxItems === MENU_ITEMS &&
          tbItems.join("|") ===
            "Rename|Pin to panel|Dock to side|Size|Copy link|Copy card ID|Move to…|Duplicate|History|Settings|Delete" &&
          rowItems === MENU_ITEMS,
        detail: J({ contextMenuKey: ctxItems, titleBar: tbItems, panelRow: rowItems }),
      }),
    );
    const dots = thumb(page, C2.id).getByRole("button", { name: "Card actions", exact: true });
    await dots.click();
    await waitMenu(page);
    const opener = {
      menu: [await menu(page).getAttribute("id"), await menu(page).getAttribute("aria-label")],
      controls: await dots.getAttribute("aria-controls"),
      expanded: await dots.getAttribute("aria-expanded"),
    };
    await page.keyboard.press("End");
    const last = (await active(page)).label;
    await page.keyboard.press("Escape");
    await visible(menu(page), "hidden");
    const back = await dots.evaluate((el) => el === document.activeElement);
    await R.check(
      'X6e the tile\'s ⋮ opens #chlorofil-card-menu "Actions for C2" (aria-expanded, aria-controls); End → "Delete"; Escape closes it, focus back on the ⋮',
      () => ({
        ok:
          opener.menu.join("|") === "chlorofil-card-menu|Actions for C2" &&
          opener.controls === "chlorofil-card-menu" &&
          opener.expanded === "true" &&
          last === "Delete" &&
          back,
        detail: J({ opener, last, back }),
      }),
    );
    await dots.click();
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 2);
    const editing = await thumb(page, C2.id).locator("[data-tile-title] input").count();
    const value = editing
      ? await thumb(page, C2.id).locator("[data-tile-title] input").inputValue()
      : null;
    const focused = (await active(page)).tag;
    await page.keyboard.press("Escape");
    await frames(page, 2);
    await thumb(page, C2.id).getByRole("button", { name: "Card actions", exact: true }).click();
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Copy link", exact: true }).click();
    const clip = await until(async () => {
      const t = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
      return t.includes("/c/") ? t : null;
    }, 2000);
    const copied = await live(page);
    await R.check(
      'C6c "Rename" puts C2\'s title into edit mode (focused input); "Copy link" puts …#/w/<ws>/c/<uuid of C2> on the clipboard',
      () => ({
        ok:
          editing === 1 &&
          value === "C2" &&
          focused === "INPUT" &&
          clip === appUrl(cardHash(C2.id)),
        detail: J({ editing, value, focused, clip, live: copied }),
      }),
    );
    await go(page, "root");
    await titleBar(page).getByRole("button", { name: "Card actions", exact: true }).click();
    await waitMenu(page);
    const rootItems = await menuItems(page);
    await page.keyboard.press("Escape");
    await R.check(
      'C6d root\'s stage title bar menu: no "Open"; "Delete" has aria-disabled="true"',
      () => ({
        ok:
          !rootItems.some((i) => i.name === "Open") &&
          rootItems.find((i) => i.name === "Delete")?.disabled === "true" &&
          !rootItems.some((i) => NOT_YET.test(i.name)),
        detail: J(rootItems.map((i) => i.name + (i.disabled ? "(disabled)" : ""))),
      }),
    );
  },
);

for (const layout of ["cards", "classic"]) {
  for (const width of [360, 768, 1280]) {
    await block(
      "C7",
      { hash: `#/c/${C.id}`, viewport: { width, height: 800 }, ui: { shellLayout: layout } },
      async ({ page }) => {
        const r = await page.evaluate(() => {
          const names = (root, sel) =>
            [...root.querySelectorAll(sel)]
              .filter((b) => b.getClientRects().length)
              .map((b) => b.getAttribute("aria-label") ?? b.textContent.trim());
          const heads = [
            ...document.querySelectorAll("main article[data-chlorofil-card] > header"),
          ].map((h) => ({
            btn: names(h, '[role="group"] button').join(","),
            over: h.scrollWidth > h.clientWidth,
          }));
          const bar = document.querySelector("main > header");
          const top = document.querySelector("[data-chlorofil-workspace] > header");
          return {
            heads,
            tb: names(bar.querySelector('[role=group][aria-label="Card toolbar"]'), "button").join(
              ",",
            ),
            barOver: bar.scrollWidth > bar.clientWidth,
            topOver: top ? top.scrollWidth > top.clientWidth : null,
            layout: document.querySelector("[data-chlorofil-workspace]").dataset.shellLayout,
          };
        });
        await R.check(
          `C7 [${layout} ${width}px] every thumbnail toolbar has exactly "Add card", "Card actions", "Open"; stage title bar "Add card", "Share", "Card actions", "Zoom out"; no header/title bar with scrollWidth > clientWidth`,
          () => ({
            ok:
              r.layout === layout &&
              r.heads.length === 3 &&
              r.heads.every((h) => h.btn === "Add card,Card actions,Open" && !h.over) &&
              r.tb === "Add card,Share,Card actions,Zoom out" &&
              !r.barOver &&
              r.topOver !== true,
            detail: J(r),
          }),
        );
      },
    );
  }
}

/* ================================================================== C8 breadcrumb */
const deepest = CHAIN.at(-1);
await block("C8", { hash: `#/c/${deepest.id}` }, async ({ page }) => {
  const crumbs = page.getByRole("navigation", { name: "Card path" });
  await crumbs.getByRole("button", { name: "Show hidden path", exact: true }).click();
  await waitMenu(page);
  const items = (await menuItems(page)).map((i) => i.name);
  await menu(page).getByRole("menuitem").first().click();
  const s = await waitStage(page, E.id);
  await R.check(
    'C8a depth-8 card: navigation "Card path" has button "Show hidden path"; its menu lists the hidden ancestors in path order (E, E1–E4); choosing the first zooms out to it',
    () => ({
      ok: items.join() === ["E", "E1", "E2", "E3", "E4"].join() && s === E.id,
      detail: J({ items, stage: s }),
    }),
  );
  await go(page, C2a.id);
  const seps = await crumbs
    .getByRole("button")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent));
  await crumbs.getByRole("button", { name: "Cards in C", exact: true }).click();
  await waitMenu(page);
  const els = await menuItems(page);
  const at = await active(page);
  await menu(page).getByRole("menuitem", { name: "C3", exact: true }).click();
  const s2 = await waitStage(page, C3.id);
  await R.check(
    'C8b on C2a: the separators are the buttons "Cards in Workspace", "Cards in C", "Cards in C2"; "Cards in C" opens a menu listing C1, C2, C3 with C2 aria-current="true", focus on its first item (on wc on C2); choosing C3 shows C3 on the stage',
    () => ({
      ok:
        seps.filter((s) => s.startsWith("Cards in ")).join() ===
          "Cards in Workspace,Cards in C,Cards in C2" &&
        at.role === "menuitem" &&
        at.label === (SHELL.id === "wc" ? "C2" : "C1") &&
        JSON.stringify(els.map((e) => [e.name, e.current])) ===
          JSON.stringify([
            ["C1", null],
            ["C2", "true"],
            ["C3", null],
          ]) &&
        s2 === C3.id,
      detail: J({ buttons: seps, items: els.map((e) => [e.name, e.current]), at }),
    }),
  );
  const order = ["E6", "Workspace", "E5", "E4", "E3", "E2", "E1", "E"];
  const results = [];
  for (const w of [360, 400, 480, 640, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    await go(page, deepest.id);
    await sleep(150);
    await frames(page, 3);
    const m = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Card path"]');
      const lis = [...nav.querySelectorAll("ol > li")];
      const centres = [
        ...new Set(
          lis.flatMap((li) =>
            [...li.children].map((c) => {
              const r = c.getBoundingClientRect();
              return Math.round(r.top + r.height / 2);
            }),
          ),
        ),
      ];
      return {
        centres,
        crumbs: [...nav.querySelectorAll("[data-crumb]")].map((b) => b.textContent),
        more: !!nav.querySelector('[aria-label="Show hidden path"]'),
        navH: nav.getBoundingClientRect().height,
        over: nav.querySelector("ol").scrollWidth > nav.querySelector("ol").clientWidth + 1,
      };
    });
    const kept = new Set(m.crumbs);
    const n = kept.size;
    const prefix = n > 0 && order.slice(0, n).every((t) => kept.has(t));
    results.push({ w, ...m, prefix });
  }
  await R.check(
    "C8c 360px (and 400/480/640/1280) on the depth-8 card: the fold order holds (kept ancestors = prefix of parent, root, then nearest outwards: parent kept longest, root last of the rest to fold); breadcrumb on one line (all item centres within 1px), no overflow",
    () => ({
      ok: results.every(
        (r) =>
          r.prefix && Math.max(...r.centres) - Math.min(...r.centres) <= 1 && r.more && !r.over,
      ),
      detail: J(
        results.map(({ w, crumbs, centres, prefix, over }) => ({
          w,
          crumbs,
          centres,
          prefix,
          over,
        })),
      ),
    }),
  );
});

await block("C9", { hash: `#/c/${C2.id}` }, async ({ page }) => {
  const steps = [
    ["Alt+Period", C3.id],
    ["Alt+Period", C3.id],
    ["Alt+Comma", C2.id],
    ["Alt+ArrowUp", C.id],
    ["Control+BracketLeft", C2.id],
    ["Control+BracketRight", C.id],
  ];
  const got = [];
  let lastMsg = "";
  for (const [key, want] of steps) {
    await page.keyboard.press(key);
    const s = await waitStage(page, want);
    got.push([key, short(s), s === want]);
    if (got.length === 2) lastMsg = await waitLive(page, "Last card in C");
  }
  await R.check(
    'C9a on C2: Alt+Period → C3; again → still C3, live "Last card in C"; Alt+Comma → C2; Alt+ArrowUp → C; Control+BracketLeft → C2; Control+BracketRight → C',
    () => ({
      ok: got.every((g) => g[2]) && lastMsg === "Last card in C",
      detail: J({ got: got.map((g) => g.slice(0, 2)), lastMsg }),
    }),
  );
  await go(page, C1.id);
  await page.keyboard.press("Alt+Comma");
  const first = await waitLive(page, "First card in C");
  const sFirst = await stageId(page);
  await page.keyboard.press("Meta+BracketLeft");
  await frames(page, 3);
  await sleep(150);
  const m1 = await stageId(page);
  await page.keyboard.press("Control+BracketLeft");
  const m2 = await waitStage(page, C.id);
  await R.check(
    'X9b Alt+Comma on the first sibling stays, live "First card in C"; not macOS: Meta+BracketLeft does nothing, Control+BracketLeft goes back',
    () => ({
      ok: first === "First card in C" && sFirst === C1.id && m1 === C1.id && m2 === C.id,
      detail: J({ first, sFirst, afterMeta: m1, afterCtrl: m2 }),
    }),
  );
  await go(page, C.id);
  await page.locator("main h1 button").click();
  const inInput = (await active(page)).tag === "INPUT";
  await page.keyboard.press("Alt+ArrowUp");
  await frames(page, 3);
  await sleep(100);
  const s = await stageId(page);
  await page.keyboard.press("Control+k");
  const dlg = await visible(switcher(page));
  await page.keyboard.press("Escape");
  await R.check(
    "C9c while renaming a title: Alt+ArrowUp does not navigate; Control+K opens the switcher",
    () => ({ ok: inInput && s === C.id && dlg, detail: J({ inInput, stage: s, switcher: dlg }) }),
  );
  await visible(switcher(page), "hidden");
  if (await page.locator("main h1 input").count()) await page.keyboard.press("Escape");
  await thumb(page, C1.id).locator("[data-tile-title] button").click();
  const inFooter = (await active(page)).tag === "INPUT";
  await page.keyboard.press("Meta+k");
  await frames(page, 3);
  const dlgMeta = await switcher(page).isVisible();
  await page.keyboard.press("Control+k");
  const dlg2 = await visible(switcher(page));
  await page.keyboard.press("Escape");
  await R.check(
    "X9d not macOS: from inside a tile footer rename input Meta+K does nothing, Control+K opens the switcher",
    () => ({
      ok: inFooter && !dlgMeta && dlg2,
      detail: J({ inFooter, metaOpened: dlgMeta, switcher: dlg2 }),
    }),
  );
});

await block("C10", { hash: `#/c/${A.id}` }, async ({ page }) => {
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  const combo = await active(page);
  await page.keyboard.type("c2");
  await until(async () => (await switcher(page).getByRole("option").count()) === 2, 2000);
  await frames(page, 2);
  const opts = await switcher(page)
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const grouped = await switcher(page).getByRole("group").count();
  await sleep(900);
  const announced = await page.evaluate(() =>
    [...document.querySelectorAll("[aria-live]")].map((e) => e.textContent.trim()).filter(Boolean),
  );
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const s = await waitStage(page, C2a.id);
  await frames(page, 2);
  const a = await active(page);
  const closedAfter = await visible(switcher(page), "hidden", 500);
  await R.check(
    'C10a Control+K, type "c2": options "C2" then "C2a" only; "C2a" reads "C2a, in Workspace › C › C2"; Enter → C2a on the stage, focus on the H1',
    () => ({
      ok:
        combo.role === "combobox" &&
        opts.length === 2 &&
        opts[0].startsWith("C2,") &&
        opts[1] === "C2a, in Workspace › C › C2" &&
        s === C2a.id &&
        a.tag === "H1" &&
        closedAfter,
      detail: J({ combo: combo.role, opts, grouped, stage: s, active: a, closedAfter }),
    }),
  );
  await R.check('X10b "N results" announced after typing pauses', () => ({
    ok: announced.some((t) => /^2 results$/.test(t)),
    detail: J(announced),
  }));
  const add = titleBar(page).getByRole("button", { name: "Add card", exact: true });
  await add.focus();
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  await page.keyboard.press("Escape");
  await visible(switcher(page), "hidden");
  await frames(page, 2);
  const b = await active(page);
  await R.check(
    'C10c reopen, Escape → switcher closed, focus returns to where it was ("Add card")',
    () => ({ ok: b.label === "Add card" && b.inMain, detail: J(b) }),
  );
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  await page.keyboard.type("zzqx");
  await sleep(200);
  const none = await switcher(page).getByRole("option").count();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("e");
  await sleep(200);
  const eOpts = await switcher(page)
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label").split(",")[0]));
  await page.keyboard.press("Escape");
  await R.check(
    'X10d filtering: "zzqx" → 0 options; "e" → only titles containing "e", each listed once',
    () => ({
      ok:
        none === 0 &&
        eOpts.length > 0 &&
        eOpts.every((t) => /e/i.test(t)) &&
        new Set(eOpts).size === eOpts.length,
      detail: J({ none, eOpts }),
    }),
  );
});

await block("C11", { hash: `#/c/${C2.id}`, ui: { shellLayout: "classic" } }, async ({ page }) => {
  const m0 = await panelState(page);
  await page.locator("main h1").focus();
  await page.keyboard.press("Escape");
  const s1 = await waitStage(page, C.id);
  const m1 = await panelState(page);
  await row(page, "Cards", "A").click();
  const s2 = await waitStage(page, A.id);
  const m2 = await panelState(page);
  await page.setViewportSize({ width: 900, height: 800 });
  await until(async () => (await panelState(page)).mode === "overlay", 2000);
  const m3 = await panelState(page);
  await page.getByRole("button", { name: "Show navigation panel", exact: true }).click();
  await until(async () => !(await panelState(page)).hidden, 2000);
  const m4 = await panelState(page);
  await page.setViewportSize({ width: 1280, height: 800 });
  await until(async () => (await panelState(page)).mode === "docked", 2000);
  const m5 = await panelState(page);
  await sleep(700);
  const pv = (await stored(page)).ui;
  await R.check(
    "C11a classic 1280×800: docked and open; Escape zooms out and the panel stays; activating a row leaves it open; 900px → overlay and closed; open it; 1280px → docked and open; ui.panelVisible in localStorage unchanged (unset) throughout",
    () => ({
      ok:
        m0.mode === "docked" &&
        !m0.hidden &&
        s1 === C.id &&
        !m1.hidden &&
        m1.mode === "docked" &&
        s2 === A.id &&
        !m2.hidden &&
        m3.mode === "overlay" &&
        m3.hidden &&
        m4.mode === "overlay" &&
        !m4.hidden &&
        m5.mode === "docked" &&
        !m5.hidden &&
        !("panelVisible" in pv),
      detail: J({ m0, s1, m1, s2, m2, m3, m4, m5, panelVisible: pv.panelVisible ?? "unset" }),
    }),
  );
  const b = [];
  for (const w of [1024, 1023, 1024]) {
    await page.setViewportSize({ width: w, height: 800 });
    await sleep(150);
    await frames(page, 2);
    b.push({ w, ...(await panelState(page)) });
  }
  await R.check(
    "X11b boundary: 1024px docked open; 1023px overlay (closed); back to 1024px docked open",
    () => ({
      ok:
        b[0].mode === "docked" &&
        !b[0].hidden &&
        b[1].mode === "overlay" &&
        b[1].hidden &&
        b[2].mode === "docked" &&
        !b[2].hidden,
      detail: J(b),
    }),
  );
});
await block(
  "C11",
  { hash: `#/c/${C2.id}`, viewport: { width: 1280, height: 800 } },
  async ({ page }) => {
    const m0 = await panelState(page);
    await page.keyboard.press("Control+Backslash");
    await until(async () => !(await panelState(page)).hidden, 2000);
    const m1 = await panelState(page);
    const boxes = await page.evaluate(() => {
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), right: Math.round(r.right), w: Math.round(r.width) };
      };
      const panel = document.getElementById("chlorofil-nav-panel");
      return {
        panel: box(panel),
        main: box(document.querySelector("main")),
        radius: getComputedStyle(panel).borderTopLeftRadius,
      };
    });
    await row(page, "Cards", "A").click();
    const s2 = await waitStage(page, A.id);
    const m2 = await panelState(page);
    await row(page, "Cards", "A").focus();
    await page.keyboard.press("ArrowDown");
    const next = (await active(page)).label;
    await page.keyboard.press("Enter");
    const s3 = await waitStage(page, B.id);
    const kept = await panelState(page);
    await R.check(
      "X11d in the Cards tree ↓ moves focus to the next row, Enter opens its card, the docked panel stays",
      () => ({
        ok: next === "B" && s3 === B.id && !kept.hidden && kept.mode === "docked",
        detail: J({ next, s3, kept }),
      }),
    );
    await page.setViewportSize({ width: 900, height: 800 });
    await until(async () => (await panelState(page)).mode === "overlay", 2000);
    const m3 = await panelState(page);
    await R.check(
      "C11c cards 1280×800 (decision 223): closed at first; Control+Backslash docks it as a card left of the stage card (8px gap, rounded); activating a row leaves it open; 900px → overlay, still open (ui.panelVisible)",
      () => ({
        ok:
          m0.hidden &&
          m1.mode === "docked" &&
          !m1.hidden &&
          boxes.main.x - boxes.panel.right === 8 &&
          boxes.radius !== "0px" &&
          s2 === A.id &&
          m2.mode === "docked" &&
          !m2.hidden &&
          m3.mode === "overlay" &&
          !m3.hidden,
        detail: J({ m0, m1, boxes, s2, m2, m3 }),
      }),
    );
  },
);
for (const w of [639, 640]) {
  await block(
    "C13",
    { hash: `#/c/${C.id}`, viewport: { width: w, height: 700 } },
    async ({ page }) => {
      await page.keyboard.press("Control+Backslash");
      await visible(navPanel(page));
      const scrim = await page
        .locator("[data-panel-scrim]")
        .isVisible()
        .catch(() => false);
      await R.check(
        `X13d cards ${w}px (mouse): overlay ${w < 640 ? "has" : "has no"} visible scrim (narrow < 640px)`,
        () => ({ ok: scrim === w < 640, detail: `scrim=${scrim}` }),
      );
    },
  );
}

await block("C12", {}, async ({ page }) => {
  const add = titleBar(page).getByRole("button", { name: "Add card", exact: true });
  await add.focus();
  const a0 = await active(page);
  const moved = Date.now();
  await page.mouse.move(2, 400);
  const v = await visible(navPanel(page));
  const dwell = Date.now() - moved;
  const st = await panelState(page);
  const a1 = await active(page);
  await page.mouse.move(700, 400);
  const hid = await visible(navPanel(page), "hidden");
  await sleep(600);
  const pv = (await stored(page)).ui.panelVisible;
  await R.check(
    "C12a cards, panel closed: mouse.move(2,400) → panel visible (data-peek) and focus not moved; mouse.move(700,400) → hidden; ui.panelVisible unchanged",
    () => ({
      ok: v && st.peek && a1.label === a0.label && a1.inMain && hid && pv === undefined,
      detail: J({
        visible: v,
        state: st,
        a0: a0.label,
        a1: a1.label,
        hidden: hid,
        panelVisible: pv ?? "unset",
      }),
    }),
  );
  await R.check(
    "X12b the peek waits for the 300ms dwell: it shows no sooner than 300ms after the move to the edge began",
    () => ({ ok: v && dwell >= 300, detail: `shownAfterMs=${dwell}` }),
  );
  await page.mouse.move(20, 400);
  await sleep(700);
  const far = await navPanel(page).isVisible();
  await R.check("X12c mouse resting at x=20 (outside the 8px edge) for 700ms → no peek", () => ({
    ok: !far,
    detail: `visible=${far}`,
  }));
  await page.mouse.move(2, 400);
  await navPanel(page).getByRole("button", { name: "Keep panel open", exact: true }).click();
  await page.mouse.move(700, 400);
  await sleep(600);
  const kept = await panelState(page);
  const keptOpen = await waitStored(page, (s) => s.ui.panelVisible === true);
  await R.check(
    'X12f "Keep panel open" on the peeked panel opens it for real: it stays after the pointer leaves, ui.panelVisible true',
    () => ({
      ok: !kept.hidden && !kept.peek && !!keptOpen,
      detail: J({ kept, stored: !!keptOpen }),
    }),
  );
});
await block("C12", { hasTouch: true }, async ({ page }) => {
  await page.touchscreen.tap(2, 400);
  await sleep(600);
  const v = await navPanel(page).isVisible();
  await R.check("C12d context hasTouch:true: a tap at (2,400) shows no panel", () => ({
    ok: !v,
    detail: `visible=${v}`,
  }));
});
await block(
  "C12",
  { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } },
  async ({ page }) => {
    await page.touchscreen.tap(2, 400);
    await sleep(600);
    const v1 = await navPanel(page).isVisible();
    await page.mouse.move(2, 400);
    await sleep(600);
    const v2 = await navPanel(page).isVisible();
    const mq = await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches);
    await R.check(
      "X12e hasTouch+isMobile context: neither a tap nor a pointer resting at (2,400) peeks the panel",
      () => ({ ok: !v1 && !v2, detail: J({ tap: v1, move: v2, fineHover: mq }) }),
    );
  },
);

await block(
  "C13",
  { hash: `#/c/${C.id}`, viewport: { width: 375, height: 667 }, hasTouch: true },
  async ({ page }) => {
    await page.getByRole("button", { name: "Show navigation panel", exact: true }).tap();
    await visible(navPanel(page));
    const scrim = await page.locator("[data-panel-scrim]").isVisible();
    const box = await navPanel(page).boundingBox();
    await page.screenshot({ path: join(OUT, "1c-overlay-375.png") });
    await page.touchscreen.tap(365, 300);
    const closed = await visible(navPanel(page), "hidden");
    const s = await stageId(page);
    await R.check(
      "C13a 375×667 hasTouch on C: the open panel has a scrim; a tap on the scrim closes it (stage unchanged)",
      () => ({ ok: scrim && closed && s === C.id, detail: J({ scrim, panelBox: box, closed }) }),
    );
    await page.keyboard.press("Control+k");
    await visible(switcher(page));
    const w = (await switcher(page).boundingBox())?.width;
    await page.screenshot({ path: join(OUT, "1c-switcher-375.png") });
    await page.keyboard.press("Escape");
    await R.check("C13b the switcher dialog is as wide as the viewport (375)", () => ({
      ok: Math.round(w) === 375,
      detail: `width=${w}`,
    }));
  },
);
await block(
  "C13",
  { hash: `#/c/${C.id}`, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  async ({ page, context }) => {
    const cdp = await context.newCDPSession(page);
    const press = async (loc, ms) => {
      await loc.scrollIntoViewIfNeeded();
      const b = await loc.boundingBox();
      const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
      await sleep(ms);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await sleep(250);
      await frames(page, 2);
    };
    const body = thumb(page, C3.id).locator(":scope > header + div");
    await press(body, 150);
    const shortOpen = await menu(page).count();
    const s1 = await stageId(page);
    if (shortOpen) await page.keyboard.press("Escape");
    await press(body, 600);
    const longOpen = await menu(page).count();
    const mname = longOpen ? await menu(page).getAttribute("aria-label") : null;
    const s2 = await stageId(page);
    if (longOpen) await page.screenshot({ path: join(OUT, "1c-card-menu-touch.png") });
    await R.check(
      'X13e hasTouch+isMobile, real CDP touch on C3\'s tile: 150ms press → no card menu; 600ms (≥500ms) long-press → "Actions for C3" menu, C3 not opened',
      () => ({
        ok: shortOpen === 0 && longOpen === 1 && mname === "Actions for C3" && s2 === C.id,
        detail: J({ shortOpen, stageAfterShort: s1, longOpen, mname, stage: s2 }),
      }),
    );
    const rowH = await page.evaluate(() => {
      document.querySelector('[aria-controls="chlorofil-nav-panel"]')?.click();
      return new Promise((r) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            r(
              [...document.querySelectorAll("#chlorofil-nav-panel [role=treeitem]")].map((e) =>
                Math.round(e.getBoundingClientRect().height),
              ),
            ),
          ),
        ),
      );
    });
    await R.check("X13f coarse pointer: panel rows are 44px tall", () => ({
      ok: rowH.length > 0 && rowH.every((h) => h === 44),
      detail: J(rowH),
    }));
  },
);

await block("C14", {}, async ({ page }) => {
  const names = await page.evaluate(() =>
    window.__chlorofil.registry.listTools("ui").map((t) => t.name),
  );
  const want = [
    "workspace.search",
    "workspace.nav.sibling",
    "workspace.nav.back",
    "workspace.nav.forward",
    "ui.switcher.open",
    "ui.cardMenu.open",
    "ui.panel.setSection",
    "ui.pins.add",
    "ui.pins.remove",
    "ui.pins.move",
    "ui.panel.toggle",
  ];
  const missing = want.filter((w) => !names.includes(w));
  const pin = await call(page, "ui.pins.add", { cardId: C2.id }, "assistant");
  const st = await waitStored(page, (s) => s.ui.pinned.includes(C2.id));
  const sib = await call(page, "workspace.nav.sibling", { offset: 1 }, "ui");
  await R.check(
    'C14 listTools("ui") includes every Scope tool; callTool("ui.pins.add", {cardId: C2}, "assistant") pins C2; callTool("workspace.nav.sibling", {offset: 1}, "ui") on root returns isError',
    () => ({
      ok: missing.length === 0 && !pin.isError && !!st && sib.isError === true,
      detail: J({
        uiTools: names.length,
        missing,
        pinError: pin.isError ?? false,
        pinned: !!st,
        sibling: sib.content?.[0]?.text,
      }),
    }),
  );
});

/* ================================================================== C16 screenshots */
const inView = (b, vw, vh) =>
  !!b && b.x >= -0.5 && b.y >= -0.5 && b.x + b.width <= vw + 0.5 && b.y + b.height <= vh + 0.5;
const ov = (a, b) =>
  a &&
  b &&
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;
await block("C16", { hash: `#/c/${C2a.id}` }, async ({ page }) => {
  await call(page, "ui.pins.add", { cardId: C1.id });
  await go(page, C.id);
  await go(page, C2a.id);
  await openPanel(page);
  await page.screenshot({ path: join(OUT, "1c-overlay.png") });
  const pb = await panelEl(page).boundingBox();
  const clipped = await navPanel(page).evaluate((nav) =>
    [...nav.querySelectorAll("[role=treeitem] span.truncate, button")]
      .filter(
        (e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis",
      )
      .map((e) => e.textContent.trim().slice(0, 30)),
  );
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Card path" })
    .getByRole("button", { name: "Cards in C", exact: true })
    .click();
  await waitMenu(page);
  await page.screenshot({ path: join(OUT, "1c-crumb-menu.png") });
  const crumbMenu = await menu(page).boundingBox();
  const trig = await page
    .getByRole("navigation", { name: "Card path" })
    .getByRole("button", { name: "Cards in C", exact: true })
    .boundingBox();
  await page.keyboard.press("Escape");
  await go(page, C.id);
  await thumb(page, C2.id).getByRole("button", { name: "Card actions", exact: true }).click();
  await waitMenu(page);
  await page.screenshot({ path: join(OUT, "1c-card-menu.png") });
  const cardMenu = await menu(page).boundingBox();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await visible(switcher(page));
  await page.keyboard.type("c");
  await sleep(200);
  await page.screenshot({ path: join(OUT, "1c-switcher.png") });
  const sw = await switcher(page).boundingBox();
  await page.keyboard.press("Escape");
  await R.check(
    "C16a [PROXY: headless Chromium screenshots + bounding boxes] overlay panel, crumb menu, card menu, switcher inside the 1000×800 viewport; crumb menu does not cover its trigger; no clipped non-ellipsis text in the panel",
    () => ({
      ok:
        inView(pb, CARDS_WIDTH, 800) &&
        inView(crumbMenu, CARDS_WIDTH, 800) &&
        inView(cardMenu, CARDS_WIDTH, 800) &&
        inView(sw, CARDS_WIDTH, 800) &&
        !ov(crumbMenu, trig) &&
        clipped.length === 0,
      detail: J({ panel: pb, crumbMenu, cardMenu, switcher: sw, clipped }),
    }),
  );
});
await block("C16", { hash: `#/c/${C2a.id}`, ui: { shellLayout: "classic" } }, async ({ page }) => {
  await frames(page, 3);
  await page.screenshot({ path: join(OUT, "1c-docked.png") });
  const pb = await panelEl(page).boundingBox();
  const mb = await page.locator("main").boundingBox();
  const st = await panelState(page);
  await R.check(
    "C16b [PROXY: headless screenshot] classic 1280: docked panel beside the stage, no overlap with <main>, inside the viewport",
    () => ({
      ok: st.mode === "docked" && !st.hidden && inView(pb, 1280, 800) && !ov(pb, mb),
      detail: J({ state: st, panel: pb, main: mb }),
    }),
  );
});

/* ================================================================== F checks */
/**
 * F1: macOS Ctrl/Cmd (spec 05-shell §2.6): Cmd only on Apple platforms, simulated with a
 * userAgentData / navigator.platform / user agent override. F2: rename under the overlay (spec
 * 05-shell §2.3, §3). F3: focus when the docked panel hides, incl. a row's card menu left open
 * (spec 05-shell §2.3 "Focus").
 */
const coveredActive = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return "nothing focused";
    const r = a.getBoundingClientRect();
    const el = document.elementFromPoint(r.x + Math.min(8, r.width / 2), r.y + r.height / 2);
    return a.contains(el)
      ? null
      : el?.closest("#chlorofil-nav-panel")
        ? "navigation panel"
        : el?.closest("[data-panel-scrim]")
          ? "scrim"
          : `${el?.tagName}`;
  });
const focusSane = (page) =>
  page.evaluate(() => {
    const a = document.activeElement;
    return (
      !!a &&
      a !== document.body &&
      a.isConnected &&
      !a.closest("[hidden], [inert]") &&
      a.getClientRects().length > 0
    );
  });

await block("F1", { mac: true, hash: `#/c/${C2.id}` }, async ({ page }) => {
  const plat = await page.evaluate(() => [navigator.userAgentData?.platform, navigator.platform]);
  const res = {};
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+Backslash");
  await frames(page, 3);
  res.ctrlBackslash = await navPanel(page).isVisible();
  await page.keyboard.press("Meta+Backslash");
  res.metaBackslash = await visible(navPanel(page));
  await page.keyboard.press("Meta+Backslash");
  res.metaBackslashAgain = !(await visible(navPanel(page), "hidden"));
  await page.keyboard.press("Control+k");
  await frames(page, 3);
  res.ctrlK = await switcher(page).isVisible();
  await page.keyboard.press("Meta+k");
  res.metaK = await visible(switcher(page));
  await page.keyboard.press("Escape");
  await visible(switcher(page), "hidden");
  await R.check(
    "F1a macOS (simulated): Meta+Backslash toggles the panel and Meta+K opens the switcher; Control+Backslash and Control+K do nothing",
    () => ({
      ok:
        plat[0] === "macOS" &&
        !res.ctrlBackslash &&
        res.metaBackslash &&
        !res.metaBackslashAgain &&
        !res.ctrlK &&
        res.metaK,
      detail: J({ plat, ...res }),
    }),
  );
  await thumb(page, C2a.id).locator("[data-tile-title] button").click();
  const inInput = (await active(page)).tag === "INPUT";
  await page.evaluate(() => {
    window.__keydownPrevented = new Promise((resolve) => {
      setTimeout(() => resolve(null), 3000);
      window.addEventListener("keydown", (e) => setTimeout(() => resolve(e.defaultPrevented)), {
        once: true,
      });
    });
  });
  await page.keyboard.press("Control+k");
  const ctrlKInInput = await page.evaluate(() => window.__keydownPrevented);
  await frames(page, 2);
  const dlgCtrl = await switcher(page).isVisible();
  await page.keyboard.press("Meta+k");
  const dlgMeta = await visible(switcher(page));
  await page.keyboard.press("Escape");
  await R.check(
    "F1b macOS: in a title input Control+K is not consumed (no switcher, defaultPrevented false); Meta+K opens the switcher",
    () => ({
      ok: inInput && ctrlKInInput === false && !dlgCtrl && dlgMeta,
      detail: J({ inInput, ctrlKPrevented: ctrlKInInput, dlgCtrl, dlgMeta }),
    }),
  );
  await visible(switcher(page), "hidden");
  if (await page.locator("main input").count()) {
    await page.keyboard.press("Escape");
    await frames(page, 2);
  }
  await page.locator("main h1").focus();
  const steps = [
    ["Alt+Period", C3.id],
    ["Alt+Comma", C2.id],
    ["Alt+ArrowUp", C.id],
    ["Control+BracketLeft", C.id],
    ["Meta+BracketLeft", C2.id],
    ["Control+BracketRight", C2.id],
    ["Meta+BracketRight", C.id],
  ];
  const got = [];
  for (const [key, want] of steps) {
    await page.keyboard.press(key);
    await frames(page, 3);
    await sleep(120);
    const s = await waitStage(page, want);
    got.push([key, short(s), s === want]);
  }
  await R.check(
    "F1c macOS: Alt(Option)+Period/Comma/ArrowUp navigate; Meta+[ / Meta+] go back / forward; Control+[ / Control+] do nothing",
    () => ({
      ok: got.every((g) => g[2]),
      detail: J(got),
    }),
  );
  await call(page, "workspace.card.create", { parentId: C.id });
  const n1 = await page.locator("main article[data-chlorofil-card]").count();
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+z");
  await frames(page, 3);
  await sleep(150);
  const n2 = await page.locator("main article[data-chlorofil-card]").count();
  await page.keyboard.press("Meta+z");
  await until(
    async () => (await page.locator("main article[data-chlorofil-card]").count()) === n1 - 1,
    2000,
  );
  const n3 = await page.locator("main article[data-chlorofil-card]").count();
  await R.check("F1d macOS: Control+Z does not undo; Meta+Z undoes the last create", () => ({
    ok: n1 === 4 && n2 === 4 && n3 === 3,
    detail: J({ afterCreate: n1, afterCtrlZ: n2, afterMetaZ: n3 }),
  }));
  await page.keyboard.press("Meta+Backslash");
  await navPanel(page).waitFor({ state: "visible", timeout: 2000 });
  const jump = navPanel(page).getByRole("button", { name: "Jump to…", exact: true });
  const hint = (await jump.locator("kbd").textContent())?.trim();
  const aria = {
    jump: await jump.getAttribute("aria-keyshortcuts"),
    toggle: await page
      .locator('button[aria-controls="chlorofil-nav-panel"]')
      .first()
      .getAttribute("aria-keyshortcuts"),
  };
  await page.getByRole("button", { name: "Workspace menu: Workspace", exact: true }).click();
  await waitMenu(page);
  const items = await menu(page)
    .locator("[data-menu-item][aria-keyshortcuts]")
    .evaluateAll((els) =>
      els.map((e) => [e.dataset.label, e.getAttribute("aria-keyshortcuts"), e.textContent.trim()]),
    );
  await page.keyboard.press("Escape");
  await R.check(
    'F1e macOS: key hints "⌘K" / "⌘\\" / "⌘/" and aria-keyshortcuts "Meta+K" / "Meta+\\" / "Meta+/" only (Jump to…, [≡], workspace menu items)',
    () => ({
      ok:
        hint === "⌘K" &&
        aria.jump === "Meta+K" &&
        aria.toggle === "Meta+\\" &&
        items.length === 3 &&
        items.some(([, a]) => a === "Meta+/") &&
        items.every(
          ([, a, t]) => a.startsWith("Meta+") && !a.includes("Control") && t.includes("⌘"),
        ),
      detail: J({ hint, aria, items }),
    }),
  );
});
await block("F1", {}, async ({ page }) => {
  await openPanel(page);
  const jump = navPanel(page).getByRole("button", { name: "Jump to…", exact: true });
  const hint = (await jump.locator("kbd").textContent())?.trim();
  const aria = {
    jump: await jump.getAttribute("aria-keyshortcuts"),
    toggle: await page
      .locator('button[aria-controls="chlorofil-nav-panel"]')
      .first()
      .getAttribute("aria-keyshortcuts"),
  };
  await page.locator("main h1").focus();
  await page.keyboard.press("Meta+k");
  await frames(page, 3);
  const metaK = await switcher(page).isVisible();
  await page.keyboard.press("Control+Alt+k");
  await frames(page, 3);
  const ctrlAltK = await switcher(page).isVisible();
  await page.keyboard.press("Control+Meta+k");
  await frames(page, 3);
  const ctrlMetaK = await switcher(page).isVisible();
  await R.check(
    'F1f not macOS: hint "Ctrl K", aria-keyshortcuts "Control+K" / "Control+\\"; Meta+K, Control+Alt+K (AltGr) and Control+Meta+K do not open the switcher',
    () => ({
      ok:
        hint === "Ctrl K" &&
        aria.jump === "Control+K" &&
        aria.toggle === "Control+\\" &&
        !metaK &&
        !ctrlAltK &&
        !ctrlMetaK,
      detail: J({ hint, aria, metaK, ctrlAltK, ctrlMetaK }),
    }),
  );
});

await block(
  "F2",
  { hash: `#/c/${C.id}`, ui: { expandedRows: ["root", C.id] } },
  async ({ page }) => {
    await openPanel(page);
    await row(page, "Cards", "C1").focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).focus();
    await page.keyboard.press("Enter");
    await frames(page, 3);
    const a1 = await active(page);
    const hidden1 = await visible(navPanel(page), "hidden");
    const cov1 = await coveredActive(page);
    const menus1 = await menu(page).count();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("C1 renamed");
    await page.keyboard.press("Enter");
    await frames(page, 3);
    const a2 = await active(page);
    const sane2 = await focusSane(page);
    const saved = await waitStored(page, (s) => JSON.stringify(s.tree).includes('"C1 renamed"'));
    const s2 = await stageId(page);
    await R.check(
      'F2a cards 1000, overlay open, C1 row → Shift+F10 → Enter on "Rename": panel closes, menu gone, focus in the C1 tile title input, not covered; Enter commits (saved), stage unchanged, focus on the visible title',
      () => ({
        ok:
          a1.tag === "INPUT" &&
          a1.inMain &&
          hidden1 &&
          cov1 === null &&
          menus1 === 0 &&
          !!saved &&
          s2 === C.id &&
          a2.inMain &&
          a2.tag === "BUTTON" &&
          a2.label === "C1 renamed" &&
          sane2,
        detail: J({ a1, hidden1, covered: cov1, menus1, saved: !!saved, stage: s2, a2, sane2 }),
      }),
    );
    await openPanel(page);
    await row(page, "Cards", "C2").click({ button: "right" });
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    const a3 = await active(page);
    const cov3 = await coveredActive(page);
    await page.keyboard.type("zzz");
    await page.keyboard.press("Escape");
    await frames(page, 3);
    await sleep(150);
    const a4 = await active(page);
    const s4 = await stageId(page);
    const p4 = await navPanel(page).isVisible();
    const t4 = await thumb(page, C2.id).locator("[data-tile-title] button").textContent();
    await R.check(
      'F2b overlay open, C2 row right-click → "Rename" (click): input focused and not covered; Escape cancels ("C2" kept), stays on C, panel stays closed, focus on C2\'s title',
      () => ({
        ok:
          a3.tag === "INPUT" &&
          cov3 === null &&
          s4 === C.id &&
          !p4 &&
          t4 === "C2" &&
          a4.tag === "BUTTON" &&
          a4.label === "C2" &&
          a4.inMain,
        detail: J({ a3, covered: cov3, a4, stage: s4, panelVisible: p4, title: t4 }),
      }),
    );
    await openPanel(page);
    await row(page, "Cards", "C").click({ button: "right" });
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    const a5 = await active(page);
    const cov5 = await coveredActive(page);
    const inH1 = await page.locator("main h1 input").count();
    await page.keyboard.press("Escape");
    await frames(page, 2);
    await R.check(
      'F2c overlay open, row "C" (the stage card) → "Rename": the H1 title input is focused and not covered by the panel',
      () => ({
        ok: a5.tag === "INPUT" && inH1 === 1 && cov5 === null,
        detail: J({ a5, covered: cov5, inH1 }),
      }),
    );
    await page.mouse.move(700, 400);
    await page.mouse.move(2, 400);
    const peek = !!(await until(async () => (await panelState(page)).peek));
    await row(page, "Cards", "C3").click({ button: "right" });
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    const a6 = await active(page);
    const st6 = await panelState(page);
    const cov6 = await coveredActive(page);
    await page.keyboard.type("x");
    await page.keyboard.press("Enter");
    await frames(page, 2);
    const t6 = await thumb(page, C3.id).locator("[data-tile-title] button").textContent();
    await R.check(
      "F2d peek: a row's \"Rename\" ends the peek, focus in C3's title input (not covered); Enter commits",
      () => ({
        ok: peek && a6.tag === "INPUT" && st6.hidden && cov6 === null && t6 === "x",
        detail: J({ peek, a6, state: st6, covered: cov6, title: t6 }),
      }),
    );
  },
);
await block(
  "F2",
  {
    hash: `#/c/${C.id}`,
    ui: { expandedRows: ["root", C.id] },
    viewport: { width: 375, height: 667 },
    hasTouch: true,
  },
  async ({ page }) => {
    await openPanel(page);
    await row(page, "Cards", "C1").focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    const a = await active(page);
    const cov = await coveredActive(page);
    const scrim = await page.locator("[data-panel-scrim]").count();
    await page.keyboard.type("Q");
    await page.keyboard.press("Enter");
    await frames(page, 2);
    const t = await thumb(page, C1.id).locator("[data-tile-title] button").textContent();
    await R.check(
      'F2e 375px sheet + scrim: a row\'s "Rename" closes the sheet and scrim; the input is focused, not covered; Enter commits',
      () => ({
        ok: a.tag === "INPUT" && cov === null && scrim === 0 && t === "Q",
        detail: J({ a, covered: cov, scrim, title: t }),
      }),
    );
  },
);
await block(
  "F2",
  { hash: `#/c/${C.id}`, ui: { shellLayout: "classic", expandedRows: ["root", C.id] } },
  async ({ page }) => {
    await row(page, "Cards", "C1").focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    const a1 = await active(page);
    const docked1 = await panelState(page);
    await page.keyboard.press("Escape");
    await frames(page, 3);
    const a2 = await active(page);
    const s2 = await stageId(page);
    await row(page, "Cards", "C2").focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await menu(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
    await frames(page, 3);
    await page.keyboard.type("C2x");
    await page.keyboard.press("Enter");
    await frames(page, 3);
    const a3 = await active(page);
    await R.check(
      'F2f classic docked: a row\'s "Rename" leaves the panel docked and open, focus in the input; Escape → focus back on the row (no zoom out); Enter commits → focus back on the row',
      () => ({
        ok:
          a1.tag === "INPUT" &&
          docked1.mode === "docked" &&
          !docked1.hidden &&
          a2.role === "treeitem" &&
          a2.label === "C1" &&
          s2 === C.id &&
          a3.role === "treeitem" &&
          a3.label === "C2x",
        detail: J({ a1, docked1, a2, stage: s2, a3 }),
      }),
    );
  },
);
await block(
  "F2",
  { hash: `#/c/${C.id}`, ui: { expandedRows: ["root", C.id] } },
  async ({ page }) => {
    await page.getByRole("button", { name: "Cards in Workspace", exact: true }).click();
    await waitMenu(page);
    await thumb(page, C3.id).locator("[data-tile-title] button").click();
    await frames(page, 3);
    const menus = await menu(page).count();
    const a1 = await active(page);
    await page.keyboard.type("M");
    await page.keyboard.press("Enter");
    await frames(page, 2);
    const t = await thumb(page, C3.id).locator("[data-tile-title] button").textContent();
    const a2 = await active(page);
    await R.check(
      "F2g a crumb menu open, click on C3's title (C1's, under the menu: the title is in the tile's bar): menu closes, title in edit mode; Enter commits, focus on the title",
      () => ({
        ok:
          menus === 0 && a1.tag === "INPUT" && t === "M" && a2.tag === "BUTTON" && a2.label === "M",
        detail: J({ menus, a1, title: t, a2 }),
      }),
    );
  },
);

await block(
  "F3",
  { hash: `#/c/${C.id}`, ui: { shellLayout: "classic", expandedRows: ["root", C.id] } },
  async ({ page }) => {
    const h1 = (a) => a.tag === "H1" && a.inMain;
    const out = {};
    await row(page, "Cards", "C1").focus();
    await page.keyboard.press("Control+Backslash");
    await frames(page, 3);
    out.ctrlBackslash = await active(page);
    await page.keyboard.press("Control+Backslash");
    await frames(page, 3);
    await navPanel(page)
      .getByRole("button", { name: "Hide navigation panel", exact: true })
      .click();
    await frames(page, 3);
    out.hideButton = await active(page);
    await page.keyboard.press("Control+Backslash");
    await frames(page, 3);
    await page.setViewportSize({ width: 900, height: 800 });
    await frames(page, 4);
    out.narrowed = await active(page);
    out.narrowedSane = await focusSane(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await frames(page, 4);
    await R.check(
      "F3a classic docked, focus on a row: Control+Backslash, the Hide button and narrowing below 1024px each hide the panel and focus the stage H1",
      () => ({
        ok: h1(out.ctrlBackslash) && h1(out.hideButton) && h1(out.narrowed) && out.narrowedSane,
        detail: J(out),
      }),
    );
    await row(page, "Cards", "C2").focus();
    await page.keyboard.press("Shift+F10");
    await waitMenu(page);
    await page.keyboard.press("Control+Backslash");
    await frames(page, 3);
    const a = await active(page);
    const menus = await menu(page).count();
    const sane = await focusSane(page);
    const hidden = (await panelState(page)).hidden;
    await R.check(
      "F3b classic docked: a row's card menu open, Control+Backslash → panel hidden, the menu closes with it, focus on the stage H1 (not on a hidden or removed element)",
      () => ({
        ok: hidden && menus === 0 && h1(a) && sane,
        detail: J({ hidden, menus, a, sane }),
      }),
    );
  },
);
await block("F3", { hash: `#/c/${C.id}` }, async ({ page }) => {
  await titleBar(page).getByRole("button", { name: "Add card", exact: true }).focus();
  await page.keyboard.press("Control+Backslash");
  await visible(navPanel(page));
  await frames(page, 2);
  await page.keyboard.press("Shift+F10");
  await waitMenu(page);
  await page.keyboard.press("Control+Backslash");
  await frames(page, 3);
  const a = await active(page);
  const menus = await menu(page).count();
  const hidden = (await panelState(page)).hidden;
  await R.check(
    'F3c cards overlay opened from "Add card": a row\'s card menu open, Control+Backslash → panel and menu close, focus back on "Add card"',
    () => ({
      ok: hidden && menus === 0 && a.label === "Add card" && a.inMain,
      detail: J({ hidden, menus, a }),
    }),
  );
});

await block("F3", { hash: `#/c/${C.id}` }, async ({ page }) => {
  await page.evaluate(() => document.activeElement?.blur());
  const before = await page.evaluate(() => document.activeElement === document.body);
  await page.mouse.move(700, 400);
  await page.mouse.move(2, 400);
  const peek = !!(await until(async () => (await panelState(page)).peek));
  await page.mouse.move(700, 400);
  await until(async () => (await panelState(page)).hidden);
  const st = await panelState(page);
  const after = await page.evaluate(() => document.activeElement?.tagName);
  await R.check(
    "F3d nothing focused, a peek shows and hides (pointer leaves): focus is still on <body>, not moved to the H1",
    () => ({
      ok: before && peek && st.hidden && after === "BODY",
      detail: J({ before, peek, state: st, after }),
    }),
  );
});

/* ------------------------------------------------------------------ app gates (323–325) */
/** The labels of the workspace menu, opened from the panel's workspace header. */
async function workspaceMenuLabels(page) {
  await openPanel(page);
  await page.getByRole("button", { name: "Workspace menu: Workspace", exact: true }).click();
  await waitMenu(page);
  const labels = (await menuItems(page)).map((item) => item.name);
  await page.keyboard.press("Escape");
  return labels;
}
const startsAny = (labels, prefixes) => prefixes.filter((p) => labels.some((l) => l.startsWith(p)));

await block("G1", { url: appUrl("?builtInTypes=container,note,link") }, async ({ page }) => {
  const labels = await workspaceMenuLabels(page);
  const shown = startsAny(labels, [
    "Templates",
    "Activity",
    "Keyboard shortcuts",
    "Tool approvals",
    "Debug",
  ]);
  const why = {
    shortcuts: await check(page, "ui.shortcuts.open", {}),
    dock: await check(page, "ui.card.dock", { cardId: C.id }),
  };
  await row(page, "Cards", "C").focus();
  await page.keyboard.press("Shift+F10");
  await waitMenu(page);
  const cardMenu = (await menuItems(page)).map((item) => item.name);
  await page.keyboard.press("Escape");
  await R.check(
    `G1 [${SHELL.id}] builtInTypes: false with container, note and link only (decision 323): the workspace menu leaves Templates, Activity, Keyboard shortcuts, Tool approvals and Debug out (not disabled), the card menu has no Dock item, the tools stay refused unknownType`,
    () => ({
      ok:
        labels.some((l) => l.startsWith("Jump to card")) &&
        shown.length === 0 &&
        cardMenu.length > 0 &&
        !cardMenu.some((l) => l.startsWith("Dock")) &&
        why.shortcuts === "unknownType" &&
        why.dock === "unknownType",
      detail: J({ labels, shown, cardMenu, why }),
    }),
  );
});

await block("G2", { url: appUrl("?manages=false") }, async ({ page }) => {
  const labels = await workspaceMenuLabels(page);
  await page.getByRole("button", { name: "Workspace menu: Workspace", exact: true }).click();
  await waitMenu(page);
  await page.getByRole("menuitem", { name: "Manage workspaces…" }).click();
  const dialog = page.getByRole("dialog", { name: "Manage workspaces" });
  await dialog.waitFor({ timeout: 3000 });
  const seen = {
    labels,
    newButton: await dialog.getByRole("button", { name: "New workspace…" }).count(),
    rename: await dialog.getByRole("button", { name: "Rename", exact: true }).count(),
    remove: await dialog.getByRole("button", { name: "Delete workspace" }).count(),
    rows: await dialog.locator("[data-workspace-row]").count(),
  };
  await page.keyboard.press("Escape");
  const id = (await call(page, "workspace.directory.list", {})).data.workspaces[0]?.id;
  seen.rename = [
    seen.rename,
    await check(page, "workspace.directory.rename", { workspaceId: id, title: "X" }),
  ];
  await call(page, "ui.switcher.open", { query: ">New workspace" });
  await switcher(page).waitFor({ timeout: 2000 });
  seen.palette = await switcher(page)
    .getByRole("option")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") ?? e.textContent.trim()));
  await page.keyboard.press("Escape");
  await R.check(
    `G2 [${SHELL.id}] a directory that does not manage workspaces (decision 324): no New workspace… in the workspace menu or the palette; Manage workspaces lists the rows with no New, Rename or Delete; workspace.directory.rename refused`,
    () => ({
      ok:
        labels.includes("Manage workspaces…") &&
        !labels.includes("New workspace…") &&
        seen.newButton === 0 &&
        seen.rename[0] === 0 &&
        seen.rename[1] === "refused" &&
        seen.remove === 0 &&
        seen.rows >= 1 &&
        !seen.palette.some((o) => /^New workspace/.test(o ?? "")),
      detail: J(seen),
    }),
  );
});

for (const [half, query, gone, kept] of [
  ["import", '{"import":false}', ["Import…"], ["Export", "Export as Markdown"]],
  ["export", '{"export":false}', ["Export", "Export as Markdown"], ["Import…"]],
]) {
  await block(
    "G3",
    { url: appUrl(`?transfer=${encodeURIComponent(query)}`), ui: { shellLayout: "classic" } },
    async ({ page }) => {
      const labels = await workspaceMenuLabels(page);
      const buttons = {
        export: await page.getByRole("button", { name: "Export", exact: true }).count(),
        import: await page.getByRole("button", { name: "Import", exact: true }).count(),
      };
      const tools =
        half === "import"
          ? [
              await check(page, "workspace.import", {}),
              await check(page, "workspace.import", {}, "assistant"),
            ]
          : [
              await check(page, "workspace.export", {}),
              await check(page, "workspace.export.markdown", {}),
            ];
      await R.check(
        `G3 [${SHELL.id}] transfer: { ${half}: false } (decision 325): the workspace menu and the classic top bar leave ${half} out, its tools refuse every caller; the other half stays`,
        () => ({
          ok:
            gone.every((l) => !labels.includes(l)) &&
            kept.every((l) => labels.includes(l)) &&
            buttons[half] === 0 &&
            buttons[half === "import" ? "export" : "import"] === 1 &&
            tools.every((t) => t === "refused"),
          detail: J({ labels, buttons, tools }),
        }),
      );
    },
  );
}

await block(
  "G4",
  { ui: { recent: [C.id, C2.id] }, url: appUrl("?chrome=-recent") },
  async ({ page }) => {
    await openPanel(page);
    const headings = (await navPanel(page).locator("h2").allTextContents()).map((t) => t.trim());
    const recent = (await stored(page))?.ui.recent ?? [];
    await R.check(
      `G4 [${SHELL.id}] chrome: { recent: false } (decision 325): the navigation panel has no Recent section while ui.recent holds cards; Cards stays`,
      () => ({
        ok: !headings.includes("Recent") && headings.includes("Cards") && recent.length > 0,
        detail: J({ headings, recent }),
      }),
    );
  },
);

await browser.close();
consoleCheck(R, log, "console: no errors or pageerrors in any page");
R.info(`target: dev server ${BASE_URL}`);
R.finish();
