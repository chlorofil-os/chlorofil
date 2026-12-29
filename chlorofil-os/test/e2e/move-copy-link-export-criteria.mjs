/**
 * Phase 5 — Move/re-parent, copy/duplicate, link cards, export/import. Exit criteria of
 * plan phase 5, plus scope checks.
 * IDs: M<n> = move/link/export criteria 1–9; C<n> = copy and duplicate criteria 1–6; N<n> =
 * auto-naming and palette criteria 1–2; S* = scope checks (keys, menus, refusals, live titles,
 * controls, dialogs). Drags are synthetic HTML5 DragEvents dispatched on the tiles (a constructed
 * DataTransfer), so the no-drop / copy cursor is read as `defaultPrevented` + `dropEffect` of the
 * dragover; S12's real-mouse drags check the browser path. Target: BASE_URL, the dev server started
 * by setup.mjs, on the shell host page of `suiteShell` (`react` unless E2E_SHELL names one).
 * Usage: npm run test:e2e -- move-copy-link-export-criteria   (env: ONLY=M1,C1,..., E2E_SHELL=<host>)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  OUT,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  settleAnimations,
  waitStage,
  J,
  registryCall,
  untilWith,
  appUrl,
  cardHash,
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
const note = (title, text) => card(title, [], { type: "note", data: { text } });
const link = (title, targetId, autoTitle = true) =>
  card(title, [], { type: "link", data: { target: { ref: targetId } }, autoTitle });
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

const SHELL = await suiteShell();
const R = createReporter("move-copy-link-export-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
async function open({ seedJson = null, hash = "" } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    acceptDownloads: true,
  });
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
const call = registryCall({ key: "structured", argsDefault: false });
const canCall = (page, name, args) =>
  page.evaluate(([n, a]) => window.__chlorofil.registry.checkCall(n, a, "ui"), [name, args]);
/** The live tree, read through the registry (no storage debounce). */
const tree = (page) =>
  page.evaluate(async () => {
    const walk = async (id) => {
      const r = await window.__chlorofil.registry.callTool(
        "workspace.card.get",
        { cardId: id },
        "ui",
      );
      const meta = r.structuredContent.meta;
      const list = await window.__chlorofil.registry.callTool(
        "workspace.card.list",
        { parentId: id },
        "ui",
      );
      const children = [];
      for (const c of list.structuredContent.cards) children.push(await walk(c.meta.id));
      return {
        id,
        title: meta.title,
        type: meta.type,
        number: meta.number,
        data: r.structuredContent.data,
        children,
      };
    };
    return walk("root");
  });
const findIn = (node, pred) =>
  pred(node) ? node : (node.children.map((c) => findIn(c, pred)).find(Boolean) ?? null);
const byTitle = (t, title) => findIn(t, (n) => n.title === title);
const titlesOf = (node) => node.children.map((c) => c.title);
const shape = (n) => ({ id: n.id, title: n.title, type: n.type, children: n.children.map(shape) });
const focusOf = (page) =>
  page
    .evaluate(
      async () =>
        (await window.__chlorofil.registry.readResource("chlorofil://focus", "ui")).contents[0]
          .text,
    )
    .then((t) => JSON.parse(t).id);
const focus = async (page, id) => {
  await call(page, "workspace.nav.focus", { cardId: id });
  await waitStage(page, id);
};
/**
 * The texts of the toasts of `level` (spec 05-shell §5): a trash, move or copy from the UI is a
 * success toast with Undo instead of an announcement.
 */
const toasts = async (page, level = "success") =>
  (await page.locator(`[data-chlorofil-toast][data-level="${level}"] p`).allInnerTexts()).join(
    "\n",
  );
const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const iconWrapSel = (id) => `main button[data-chlorofil-card="${id}"]`;
const until = untilWith({ timeout: 3000, step: 25, swallow: false });

/**
 * Synthetic HTML5 drag from `src` onto `dst` at `xFrac` of its width: dragstart, dragover (the
 * cursor: `prevented` and `dropEffect`), drop when the dragover accepted it, dragend. `src`/`dst`:
 * CSS selectors; `icon: true` resolves a selector of an icon button to its draggable wrapper.
 */
async function drag(
  page,
  src,
  dst,
  { xFrac = 0.5, alt = false, srcIcon = false, dstIcon = false, drop = true } = {},
) {
  await settleAnimations(page);
  const r = await page.evaluate(
    ([src, dst, xFrac, alt, srcIcon, dstIcon, drop]) => {
      const pick = (sel, icon) => {
        const el = document.querySelector(sel);
        return icon ? el?.parentElement : el;
      };
      const s = pick(src, srcIcon);
      const d = pick(dst, dstIcon);
      if (!s || !d) return { error: `missing ${!s ? src : dst}` };
      const dt = new DataTransfer();
      const effects = { dropEffect: "none", effectAllowed: "none" };
      for (const key of Object.keys(effects)) {
        Object.defineProperty(dt, key, {
          get: () => effects[key],
          set: (v) => {
            effects[key] = v;
          },
        });
      }
      const rect = d.getBoundingClientRect();
      const x = rect.left + rect.width * xFrac;
      const y = rect.top + rect.height / 2;
      const opts = {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: dt,
        clientX: x,
        clientY: y,
        altKey: alt,
      };
      s.dispatchEvent(new DragEvent("dragstart", { ...opts, clientX: 0, clientY: 0 }));
      const types = [...dt.types];
      const effectAllowed = effects.effectAllowed;
      effects.dropEffect = "none";
      const over = new DragEvent("dragover", opts);
      d.dispatchEvent(over);
      const res = {
        prevented: over.defaultPrevented,
        dropEffect: effects.dropEffect,
        types,
        effectAllowed,
      };
      if (drop && over.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(new DragEvent("dragend", opts));
      return res;
    },
    [src, dst, xFrac, alt, srcIcon, dstIcon, drop],
  );
  await frames(page, 2);
  return r;
}
/** Tab from the stage H1 until focus is inside `selector` (at most 80 presses). */
async function tabInto(page, selector) {
  await page
    .locator("main h1")
    .focus()
    .catch(() => {});
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => !!document.activeElement?.closest(s), selector)) return true;
  }
  return false;
}
const menu = (page) => page.locator("#chlorofil-card-menu");
/** Focused menu item → ArrowDown until its text starts with `label`; returns whether found. */
async function menuTo(page, label) {
  for (let i = 0; i < 20; i++) {
    const t = await page.evaluate(() => document.activeElement?.innerText?.trim() ?? "");
    if (t.startsWith(label)) return true;
    await page.keyboard.press("ArrowDown");
  }
  return false;
}
const picker = (page) => page.getByRole("dialog").filter({ has: page.getByRole("listbox") });
/** In the picker's listbox: ArrowDown until the active option's id is `id`. */
async function pickerTo(page, id) {
  for (let i = 0; i < 60; i++) {
    const at = await page.evaluate(() => {
      const lb = document.querySelector('[role="dialog"] [role="combobox"]');
      const act = lb && document.getElementById(lb.getAttribute("aria-activedescendant") ?? "");
      return act?.getAttribute("data-picker-id") ?? null;
    });
    if (at === id) return true;
    await page.keyboard.press("ArrowDown");
  }
  return false;
}
const pickerRows = (page) =>
  page.locator('[role="listbox"] [role="option"]').evaluateAll((els) =>
    els.map((e) => ({
      id: e.getAttribute("data-picker-id"),
      title: e.innerText.trim(),
      disabled: e.getAttribute("aria-disabled") === "true",
      reason: e.getAttribute("aria-description"),
    })),
  );

/* ================================================================== M1–M4 drag and drop */

const m = {};
const moveSeed = () => {
  k = 0;
  m.one = card("One");
  m.twoA = card("Two A");
  m.two = card("Two", [m.twoA]);
  m.x = card("Three A x");
  m.y = card("Three A y");
  m.threeA = card("Three A", [m.x, m.y]);
  m.threeB = card("Three B");
  m.three = card("Three", [m.threeA, m.threeB]);
  m.four = card("Four");
  m.five = card("Five");
  return seedOf([m.one, m.two, m.three, m.four, m.five]);
};

await block("M1", { seedJson: moveSeed() }, async ({ page }) => {
  const r = await drag(page, tileSel(m.one.id), tileSel(m.two.id), { xFrac: 0.5 });
  const t = await tree(page);
  const one = byTitle(t, "One");
  const nums = Object.fromEntries(t.children.map((c) => [c.title, c.number]));
  const badge = await page.locator(`${tileSel(m.two.id)} header`).innerText();
  await call(page, "ui.panel.toggle", { open: true });
  await call(page, "ui.tree.setExpanded", { cardId: m.two.id, expanded: true });
  await frames(page, 3);
  const row = await page
    .locator(`[data-tree-id="${m.one.id}"]`)
    .first()
    .evaluate((el) => ({
      level:
        el.closest("[aria-level]")?.getAttribute("aria-level") ?? el.getAttribute("aria-level"),
    }))
    .catch(() => null);
  R.record(
    "M1 drag card 1 onto the centre of card 2: card 1 becomes 2.x (here 1.2 after renumbering), following top-level numbers update, the tree panel shows it under Two",
    r.prevented &&
      r.dropEffect === "move" &&
      one?.number === "1.2" &&
      J(titlesOf(t)) === J(["Two", "Three", "Four", "Five"]) &&
      nums.Two === "1" &&
      nums.Five === "4" &&
      /^1\s/.test(badge.trim()) &&
      row?.level === "3",
    J({ r, one: one?.number, nums, badge: badge.trim(), row }),
  );
});

await block("M2", { seedJson: moveSeed() }, async ({ page }) => {
  const r = await drag(page, tileSel(m.four.id), tileSel(m.two.id), { xFrac: 0.1 });
  const t = await tree(page);
  const r2 = await drag(page, tileSel(m.one.id), tileSel(m.three.id), { xFrac: 0.9 });
  const t2 = await tree(page);
  const r3 = await drag(page, tileSel(m.four.id), "main > div.relative > div.bg-chlorofil-desktop");
  const t3 = await tree(page);
  R.record(
    "M2 drag a tile onto the left edge of a sibling: order changes, no nest (Four before Two; then One onto Three's right edge: after Three); onto the stage body outside the tiles: last (Four)",
    r.prevented &&
      J(titlesOf(t)) === J(["One", "Four", "Two", "Three", "Five"]) &&
      byTitle(t, "Two").children.length === 1 &&
      r2.prevented &&
      J(titlesOf(t2)) === J(["Four", "Two", "Three", "One", "Five"]) &&
      r3.prevented &&
      J(titlesOf(t3)) === J(["Two", "Three", "One", "Five", "Four"]),
    J({ order: titlesOf(t), order2: titlesOf(t2), order3: titlesOf(t3) }),
  );
});

await block("M3", { seedJson: moveSeed() }, async ({ page }) => {
  await focus(page, m.three.id);
  const crumb = 'main nav[aria-label="Card path"] button[data-crumb]';
  const crumbText = await page.locator(crumb).first().innerText();
  const r = await drag(page, iconWrapSel(m.y.id), crumb, { srcIcon: true });
  const t = await tree(page);
  const stage = await focusOf(page);
  R.record(
    "M3 zoom into 3, drag icon 3.1.2 (inside thumbnail 3.1) onto the root crumb: it becomes the last top-level card; focus stays on 3",
    crumbText === "Workspace" &&
      r.prevented &&
      t.children.at(-1)?.title === "Three A y" &&
      t.children.at(-1)?.number === "6" &&
      J(titlesOf(byTitle(t, "Three A"))) === J(["Three A x"]) &&
      stage === m.three.id,
    J({ crumbText, r, last: t.children.at(-1), stage }),
  );
});

await block("M4", { seedJson: moveSeed() }, async ({ page }) => {
  const before = J(shape(await tree(page)));
  const centre = await drag(page, tileSel(m.two.id), iconWrapSel(m.twoA.id), { dstIcon: true });
  const edge = await drag(page, tileSel(m.two.id), iconWrapSel(m.twoA.id), {
    dstIcon: true,
    xFrac: 0.1,
  });
  const self = await drag(page, tileSel(m.two.id), tileSel(m.two.id));
  await page.evaluate(
    ([src, dst]) => {
      const s = document.querySelector(src);
      const d = document.querySelector(dst)?.parentElement;
      const dt = new DataTransfer();
      s.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: dt }));
      d.dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          dataTransfer: dt,
          clientX: d.getBoundingClientRect().left + 30,
          clientY: d.getBoundingClientRect().top + 10,
        }),
      );
      s.dispatchEvent(new DragEvent("dragend", { bubbles: true, dataTransfer: dt }));
    },
    [tileSel(m.two.id), iconWrapSel(m.twoA.id)],
  );
  await frames(page, 2);
  const after = J(shape(await tree(page)));
  const why = await canCall(page, "workspace.card.move", {
    cardId: m.two.id,
    newParentId: m.twoA.id,
  });
  R.record(
    'M4 drag card 2 onto its own child: no-drop (dragover not accepted, dropEffect "none"), also at the child\'s edges and on itself; a forced drop changes nothing; refusal intoItself',
    !centre.prevented &&
      centre.dropEffect === "none" &&
      !edge.prevented &&
      !self.prevented &&
      after === before &&
      why?.code === "intoItself",
    J({ centre, edge, self, why }),
  );
});

await block("M5", { seedJson: moveSeed() }, async ({ page }) => {
  const inTile = await tabInto(page, tileSel(m.four.id));
  await page.keyboard.press("Shift+F10");
  await menu(page).waitFor({ timeout: 2000 });
  const items = await menu(page).getByRole("menuitem").allInnerTexts();
  const found = await menuTo(page, "Move to…");
  await page.keyboard.press("Enter");
  await picker(page).waitFor({ timeout: 2000 });
  const name = await picker(page).getByRole("heading").innerText();
  const listFocused = await page.evaluate(() => document.activeElement?.getAttribute("role"));
  const reached = await pickerTo(page, m.two.id);
  await page.keyboard.press("Enter");
  await picker(page).waitFor({ state: "detached", timeout: 2000 });
  const t = await tree(page);
  const said = await until(async () => /Moved Four to Two/.test(await toasts(page)), 1500);
  R.record(
    'M5 keyboard only: Tab to the tile, Shift+F10, "Move to…", Enter, arrow to the destination, Enter → moved (Four is now Two\'s last child; a success toast "Moved Four to Two"); the stage stays',
    inTile &&
      found &&
      listFocused === "combobox" &&
      reached &&
      J(titlesOf(byTitle(t, "Two"))) === J(["Two A", "Four"]) &&
      !!said &&
      /Move “Four” to…/.test(name) &&
      (await focusOf(page)) === "root",
    J({ inTile, items, name, listFocused, reached, two: titlesOf(byTitle(t, "Two")) }),
  );
});

/* ================================================================== M6–M7 link cards */

const l = {};
const linkSeed = () => {
  k = 100;
  l.alpha = card("Alpha");
  l.n = note("Beta note", "hello");
  l.beta = card("Beta", [l.n]);
  l.parent = card("Parent", [l.beta]);
  l.other = card("Other parent");
  return seedOf([l.alpha, l.parent, l.other]);
};

await block("M6", { seedJson: linkSeed() }, async ({ page }) => {
  await focus(page, l.alpha.id);
  await page.getByRole("button", { name: "Link to existing card…" }).click();
  await picker(page).waitFor({ timeout: 2000 });
  const heading = await picker(page).getByRole("heading").innerText();
  const toggle = await picker(page).getByRole("radiogroup").count();
  await page.locator(`[role="option"][data-picker-id="${l.beta.id}"]`).click();
  await picker(page).waitFor({ state: "detached", timeout: 2000 });
  const t = await tree(page);
  const ln = byTitle(t, "Alpha").children[0];
  l.link = ln?.id;
  const thumb = await page.locator(tileSel(ln.id)).innerText();
  await page.locator(tileSel(ln.id)).getByRole("button", { name: "Open" }).click();
  await waitStage(page, l.beta.id);
  const h1 = await page.locator("main h1").innerText();
  const crumbs = await page.locator('main nav[aria-label="Card path"] li').allInnerTexts();
  await page.goBack();
  const back = await waitStage(page, l.alpha.id);
  R.record(
    "M6 link in Alpha to Beta: the thumbnail shows Beta's title, home path and summary; Open → stage shows Beta with its real path; Back returns to Alpha",
    heading === "Link to an existing card" &&
      toggle === 0 &&
      ln?.type === "link" &&
      ln.title === "Beta" &&
      ln.data?.target?.ref === l.beta.id &&
      /Beta/.test(thumb) &&
      thumb.includes("Workspace › Parent › Beta") &&
      /1 card/.test(thumb) &&
      /Link/.test(thumb) &&
      h1 === "Beta" &&
      J(crumbs.map((c) => c.trim())) === J(["Workspace", "Parent", "Beta"]) &&
      back === l.alpha.id,
    J({ heading, ln, thumb: thumb.replace(/\n/g, " | "), h1, crumbs, back }),
  );
});

await block(
  "M7",
  {
    seedJson: (() => {
      const s = JSON.parse(linkSeed());
      l.link = uid();
      s.tree.children[0].children.push({
        id: l.link,
        title: "Beta",
        type: "link",
        data: { target: { ref: l.beta.id } },
        autoTitle: true,
        capabilities: {},
        children: [],
      });
      return JSON.stringify(s);
    })(),
  },
  async ({ page }) => {
    await call(page, "workspace.card.move", { cardId: l.beta.id, newParentId: l.other.id });
    await focus(page, l.alpha.id);
    const path = await page.locator(`${tileSel(l.link)} [data-link-path]`).innerText();
    await focus(page, l.other.id);
    await page.locator(tileSel(l.beta.id)).getByRole("button", { name: "Card actions" }).click();
    await menu(page).getByRole("menuitem", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 2000 });
    const message = await dialog.innerText();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await focus(page, l.alpha.id);
    const thumb = await page.locator(tileSel(l.link)).innerText();
    const t = await tree(page);
    R.record(
      'M7 move Beta to a new parent: the link\'s home path updates; delete Beta: the dialog says 1 link card will point to nothing; the link shows "Target deleted" (and is kept)',
      path === "Workspace › Other parent › Beta" &&
        /1 link card will point to nothing\./.test(message) &&
        /Delete 'Beta' and 1 card inside it\?/.test(message) &&
        /Target deleted/.test(thumb) &&
        byTitle(t, "Alpha").children.length === 1,
      J({ path, message: message.replace(/\n/g, " | "), thumb: thumb.replace(/\n/g, " | ") }),
    );
  },
);

/* ================================================================== M8–M9 export / import */

async function workspaceMenuItem(page, name) {
  await page.getByRole("button", { name: "Workspace menu" }).first().click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

await block("M8", { seedJson: moveSeed() }, async ({ page }) => {
  const before = shape(await tree(page));
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 5000 }),
    workspaceMenuItem(page, "Export"),
  ]);
  const file = join(OUT, "fxmc-export.json");
  await download.saveAs(file);
  const name = download.suggestedFilename();
  const json = JSON.parse(readFileSync(file, "utf8"));
  for (const c of before.children) await call(page, "workspace.card.delete", { cardId: c.id });
  const emptied = (await tree(page)).children.length;
  const dialog = page.getByRole("dialog");
  const chooseFile = async () => {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      workspaceMenuItem(page, "Import…"),
    ]);
    await chooser.setFiles(file);
    await dialog.waitFor({ timeout: 3000 });
  };
  await chooseFile();
  const focused = await page.evaluate(() => document.activeElement?.textContent.trim());
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached", timeout: 2000 });
  const kept = (await tree(page)).children.length;
  await chooseFile();
  const message = await dialog.innerText();
  await dialog.getByRole("button", { name: "Replace" }).click();
  await dialog.waitFor({ state: "detached", timeout: 2000 });
  const after = shape(await tree(page));
  await page.goto(appUrl(`#/c/${m.y.id}`));
  const deep = await waitStage(page, m.y.id);
  const undo = await canCall(page, "workspace.undo", {});
  R.record(
    "M8 Export downloads the file; delete everything; Import it → the confirm dialog (Cancel focused, on wc Import as new workspace; Escape keeps the workspace) shows counts → identical titles, order and UUIDs (#/c/<uuid> of a card opens it again); history voided",
    /^chlorofil-workspace-\d{4}-\d{2}-\d{2}\.json$/.test(name) &&
      json.format === "chlorofil.workspace" &&
      typeof json.exportedAt === "string" &&
      !("ui" in json) &&
      emptied === 0 &&
      focused === (SHELL.id === "wc" ? "Import as new workspace" : "Cancel") &&
      kept === 0 &&
      /Replace the workspace\?/.test(message) &&
      /Replace the current workspace \(0 cards\) with the imported one \(10 cards\)\?/.test(
        message,
      ) &&
      J(after) === J(before) &&
      deep === m.y.id &&
      undo?.code === "nothingToUndo",
    J({
      name,
      keys: Object.keys(json),
      focused,
      kept,
      emptied,
      message: message.replace(/\n/g, " | "),
      same: J(after) === J(before),
      deep,
      undo,
    }),
  );
});

await block("M9", { seedJson: moveSeed() }, async ({ page }) => {
  const before = J(shape(await tree(page)));
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 5000 }),
    workspaceMenuItem(page, "Export"),
  ]);
  const exported = join(OUT, "fxmc-m9-export.json");
  await download.saveAs(exported);
  const bad = JSON.parse(readFileSync(exported, "utf8"));
  bad.tree.children[1].id = bad.tree.children[0].id;
  const file = join(OUT, "fxmc-duplicate.json");
  writeFileSync(file, JSON.stringify(bad));
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 5000 }),
    workspaceMenuItem(page, "Import…"),
  ]);
  await chooser.setFiles(file);
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 3000 });
  const message = await dialog.innerText();
  await dialog.getByRole("button", { name: "Close" }).click();
  const after = J(shape(await tree(page)));
  const junk = join(OUT, "fxmc-not-json.json");
  writeFileSync(junk, "{ not json");
  const [chooser2] = await Promise.all([
    page.waitForEvent("filechooser", { timeout: 5000 }),
    workspaceMenuItem(page, "Import…"),
  ]);
  await chooser2.setFiles(junk);
  await dialog.waitFor({ timeout: 3000 });
  const notJson = await dialog.innerText();
  await dialog.getByRole("button", { name: "Close" }).click();
  const tool = await call(page, "workspace.import", { file: bad }, "assistant");
  R.record(
    'M9 import a file with a duplicate id: error dialog with the first validation error, workspace unchanged; a non-JSON file: "The file is not JSON."; assistant call: refused before confirmation, code invalidImport',
    /This file cannot be imported/.test(message) &&
      /duplicate id/.test(message) &&
      /The file is not JSON\./.test(notJson) &&
      after === before &&
      tool.isError &&
      tool.structured?.code === "invalidImport",
    J({ message: message.replace(/\n/g, " | "), tool }),
  );
});

/* ================================================================== C1–C6 copy and duplicate */

const c = {};
const copySeed = () => {
  k = 200;
  c.other = card("Other");
  c.gamma = card("Gamma");
  c.lg = link("Gamma", c.gamma.id);
  c.lo = link("Other", c.other.id);
  c.beta = card("Beta", [c.gamma, c.lg, c.lo]);
  c.alpha = card("Alpha", [c.beta]);
  c.first = card("First");
  c.last = card("Last");
  return seedOf([c.first, c.alpha, c.other, c.last]);
};

await block("C1-C4", { seedJson: copySeed() }, async ({ page }) => {
  const numsBefore = (await tree(page)).children.map((x) => `${x.number} ${x.title}`);
  const inTile = await tabInto(page, tileSel(c.alpha.id));
  const activeBefore = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
  await page.evaluate(() => {
    window.__keydownPrevented = new Promise((res) => {
      setTimeout(() => res("timeout"), 3000);
      window.addEventListener("keydown", function on(e) {
        if (e.key.length > 1 && !e.key.startsWith("Arrow")) return;
        window.removeEventListener("keydown", on);
        res(e.defaultPrevented);
      });
    });
  });
  await page.keyboard.press("Control+d");
  const dp = await page.evaluate(() => window.__keydownPrevented);
  await frames(page, 3);
  const t = await tree(page);
  const copy = t.children[2];
  const said = await until(async () => (await toasts(page)).includes("Copied 5 cards"), 1500);
  const activeAfter = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 80));
  const focusAfter = await focusOf(page);
  R.record(
    'C1 Tab to Alpha\'s tile, Ctrl+D: default prevented (no bookmark dialog); "Alpha (copy)" right after Alpha; following numbers +1; a success toast "Copied 5 cards"; stage and keyboard focus unchanged',
    inTile &&
      dp &&
      copy?.title === "Alpha (copy)" &&
      J(t.children.map((x) => `${x.number} ${x.title}`)) ===
        J(["1 First", "2 Alpha", "3 Alpha (copy)", "4 Other", "5 Last"]) &&
      !!said &&
      activeAfter === activeBefore &&
      focusAfter === "root",
    J({
      numsBefore,
      after: t.children.map((x) => `${x.number} ${x.title}`),
      said: await toasts(page),
      activeBefore,
      activeAfter,
    }),
  );
  const cb = copy.children[0];
  const cg = cb?.children[0];
  await focus(page, cb.id);
  const hash = await page.evaluate(() => location.hash);
  await page.locator("main > header").getByRole("button", { name: "Card actions" }).click();
  await menu(page).getByRole("menuitem", { name: "Settings" }).click();
  const uuid = await page.locator("[data-settings-uuid]").innerText();
  await page.keyboard.press("Escape");
  R.record(
    'C2 the copy\'s Beta and Gamma have new UUIDs (Settings, #/w/<ws>/c/<uuid>); titles "Beta" and "Gamma" without " (copy)"; links inside re-pointed / kept',
    cb.title === "Beta" &&
      cg?.title === "Gamma" &&
      cb.id !== c.beta.id &&
      cg.id !== c.gamma.id &&
      uuid === cb.id &&
      hash === cardHash(cb.id) &&
      cb.children[1]?.data?.target?.ref === cg.id &&
      cb.children[2]?.data?.target?.ref === c.other.id,
    J({ cb: cb.id, cg: cg?.id, uuid, hash, links: cb.children.slice(1).map((x) => x.data) }),
  );
  await page.locator(tileSel(cb.children[1].id)).getByRole("button", { name: "Open" }).click();
  await waitStage(page, cg.id);
  const crumbs = (await page.locator('main nav[aria-label="Card path"] li').allInnerTexts()).map(
    (s) => s.trim(),
  );
  await focus(page, cb.id);
  await page.locator(tileSel(cb.children[2].id)).getByRole("button", { name: "Open" }).click();
  const toOther = await waitStage(page, c.other.id);
  await focus(page, c.beta.id);
  await page.locator(tileSel(c.lg.id)).getByRole("button", { name: "Open" }).click();
  const toGamma = await waitStage(page, c.gamma.id);
  R.record(
    "C3 in the copy, the link to Gamma opens the copy's Gamma (Workspace › Alpha (copy) › Beta › Gamma); the copy's link to Other opens Other; the original's link opens the original Gamma",
    J(crumbs) === J(["Workspace", "Alpha (copy)", "Beta", "Gamma"]) &&
      toOther === c.other.id &&
      toGamma === c.gamma.id,
    J({ crumbs, toOther, toGamma }),
  );
  await focus(page, "root");
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+z");
  await frames(page, 3);
  const t2 = await tree(page);
  await call(page, "ui.panel.toggle", { open: true });
  await frames(page, 2);
  const rows = await page.locator(`[data-tree-id="${copy.id}"]`).count();
  R.record(
    "C4 Ctrl+Z once: the whole copy disappears (tree panel too); numbers back to their values before the copy",
    J(t2.children.map((x) => `${x.number} ${x.title}`)) === J(numsBefore) &&
      !findIn(t2, (n) => n.id === copy.id || n.id === cg.id) &&
      rows === 0,
    J({ after: t2.children.map((x) => `${x.number} ${x.title}`), rows }),
  );
});

await block("C5", { seedJson: copySeed() }, async ({ page }) => {
  const r = await drag(page, tileSel(c.other.id), tileSel(c.alpha.id), { alt: true });
  const t = await tree(page);
  const alpha = byTitle(t, "Alpha");
  const r2 = await drag(page, tileSel(c.other.id), tileSel(c.alpha.id));
  const t2 = await tree(page);
  R.record(
    'C5 drag Other onto the centre of Alpha with Alt: dropEffect "copy" (effectAllowed copyMove); Other stays, Alpha gains a last child "Other"; the same drag without Alt moves Other',
    r.prevented &&
      r.dropEffect === "copy" &&
      r.effectAllowed === "copyMove" &&
      r.types.includes("application/x-chlorofil-card") &&
      t.children.some((x) => x.id === c.other.id) &&
      alpha.children.at(-1)?.title === "Other" &&
      alpha.children.at(-1)?.id !== c.other.id &&
      r2.dropEffect === "move" &&
      !t2.children.some((x) => x.id === c.other.id) &&
      byTitle(t2, "Alpha").children.at(-1)?.id === c.other.id,
    J({ r, alpha: titlesOf(alpha), r2, top2: titlesOf(t2) }),
  );
});

await block("C6", { seedJson: copySeed() }, async ({ page }) => {
  await tabInto(page, tileSel(c.alpha.id));
  await page.keyboard.press("Shift+F10");
  await menu(page).waitFor({ timeout: 2000 });
  await menuTo(page, "Move to…");
  await page.keyboard.press("Enter");
  await picker(page).waitFor({ timeout: 2000 });
  const moveRows = await pickerRows(page);
  await page.keyboard.press("Shift+Tab");
  const onToggle = await page.evaluate(() => document.activeElement?.getAttribute("role"));
  await page.keyboard.press("ArrowRight");
  const checked = await picker(page).getByRole("radio", { checked: true }).innerText();
  const heading = await picker(page).getByRole("heading").innerText();
  const copyRows = await pickerRows(page);
  await page.keyboard.press("Tab");
  const reached = await pickerTo(page, c.gamma.id);
  await page.keyboard.press("Enter");
  await picker(page).waitFor({ state: "detached", timeout: 2000 });
  const t = await tree(page);
  const g = findIn(t, (n) => n.id === c.gamma.id);
  const dis = (rows, id) => rows.find((r) => r.id === id)?.disabled;
  const sub = g?.children[0];
  R.record(
    'C6 Move picker on Alpha by keyboard, toggle Copy: Alpha, Beta, Gamma enabled (disabled in Move mode), link cards disabled; choose Gamma → Gamma gains "Alpha" whose subtree is Beta › Gamma, no further copy',
    onToggle === "radio" &&
      checked === "Copy" &&
      /Copy “Alpha” to…/.test(heading) &&
      reached &&
      dis(moveRows, c.alpha.id) &&
      dis(moveRows, c.beta.id) &&
      dis(moveRows, c.gamma.id) &&
      dis(moveRows, c.lg.id) &&
      !dis(copyRows, c.alpha.id) &&
      !dis(copyRows, c.beta.id) &&
      !dis(copyRows, c.gamma.id) &&
      dis(copyRows, c.lg.id) &&
      dis(copyRows, c.lo.id) &&
      g?.children.length === 1 &&
      sub?.title === "Alpha" &&
      J(sub.children.map((x) => x.title)) === J(["Beta"]) &&
      J(sub.children[0].children.map((x) => x.title)) === J(["Gamma", "Gamma", "Other"]) &&
      sub.children[0].children[0].children.length === 0,
    J({ onToggle, checked, heading, reached, sub: sub && shape(sub) }),
  );
});

await block(
  "N1",
  {
    seedJson: (() => {
      k = 300;
      const f = card("Finances");
      const tx = card("Taxes");
      c.fin = f.id;
      c.tax = tx.id;
      return seedOf([f, tx]);
    })(),
  },
  async ({ page }) => {
    const a = (await call(page, "workspace.card.create", { parentId: c.fin })).structured.id;
    const b = (await call(page, "workspace.card.create", { parentId: c.fin })).structured.id;
    const named = titlesOf(byTitle(await tree(page), "Finances"));
    await call(page, "workspace.card.rename", { cardId: b, title: "Rent" });
    await call(page, "workspace.card.move", { cardId: a, newParentId: c.tax });
    await call(page, "workspace.card.move", { cardId: b, newParentId: c.tax });
    const taxes = titlesOf(byTitle(await tree(page), "Taxes"));
    R.record(
      'N1 under Finances Plus twice ("Finances 1", "Finances 2"), rename the second "Rent"; move both to Taxes: the untouched one becomes "Taxes 1", "Rent" keeps its name',
      J(named) === J(["Finances 1", "Finances 2"]) && J(taxes) === J(["Taxes 1", "Rent"]),
      J({ named, taxes }),
    );
  },
);

await block(
  "N2",
  {
    seedJson: (() => {
      k = 320;
      c.f1 = card("Finances 1", [], { autoTitle: true });
      const f = card("Finances", [c.f1, card("Rent")]);
      return seedOf([f]);
    })(),
  },
  async ({ page }) => {
    await focus(page, c.f1.id);
    await page.locator("main h1").focus();
    await page.keyboard.press("Control+k");
    const sw = page.getByRole("dialog", { name: "Jump to card" });
    await sw.waitFor({ timeout: 2000 });
    await page.keyboard.type(">duplicate");
    await until(async () => (await sw.getByRole("option").count()) > 0, 2000);
    const opts = (await sw.getByRole("option").allInnerTexts()).map((s) =>
      s.replace(/\s+/g, " ").trim(),
    );
    await page.keyboard.press("Enter");
    await sw.waitFor({ state: "detached", timeout: 2000 });
    await until(async () => titlesOf(byTitle(await tree(page), "Finances")).length === 3, 2000);
    const fin = titlesOf(byTitle(await tree(page), "Finances"));
    const stay = await focusOf(page);
    await page.locator("main h1").focus();
    await page.keyboard.press("Control+k");
    await sw.waitFor({ timeout: 2000 });
    await page.keyboard.type(">copy to");
    await until(async () => (await sw.getByRole("option").count()) > 0, 2000);
    const opts2 = (await sw.getByRole("option").allInnerTexts()).map((s) =>
      s.replace(/\s+/g, " ").trim(),
    );
    await page.keyboard.press("Enter");
    await picker(page).waitFor({ timeout: 2000 });
    const checked = await picker(page).getByRole("radio", { checked: true }).innerText();
    await picker(page).getByRole("radio", { name: "Move" }).click();
    const clicked = await picker(page).getByRole("radio", { checked: true }).innerText();
    R.record(
      'N2 on "Finances 1" (beside "Rent"): Ctrl+K >duplicate lists "Duplicate card"; Enter adds "Finances 3" right after "Finances 1"; the stage stays; >copy to opens the Move picker with Copy selected, a click on Move selects it',
      opts.some((o) => o.startsWith("Duplicate card")) &&
        J(fin) === J(["Finances 1", "Finances 3", "Rent"]) &&
        stay === c.f1.id &&
        opts2.some((o) => o.startsWith("Copy to…")) &&
        checked === "Copy" &&
        clicked === "Move",
      J({ opts, fin, stay: stay === c.f1.id, opts2, checked, clicked }),
    );
  },
);

await block("S1", { seedJson: moveSeed() }, async ({ page }) => {
  await tabInto(page, tileSel(m.three.id));
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await frames(page, 2);
  const a = titlesOf(await tree(page));
  const still = await page.evaluate(
    (s) => !!document.activeElement?.closest(s),
    tileSel(m.three.id),
  );
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await frames(page, 2);
  const b = titlesOf(await tree(page));
  const inOne = await tabInto(page, tileSel(m.one.id));
  await page.evaluate(() => {
    window.__s1Key = new Promise((res) => {
      setTimeout(() => res("timeout"), 3000);
      window.addEventListener("keydown", function on(e) {
        if (e.key.length > 1 && !e.key.startsWith("Arrow")) return;
        window.removeEventListener("keydown", on);
        res(e.defaultPrevented);
      });
    });
  });
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  const firstPrevented = await page.evaluate(() => window.__s1Key);
  const c2 = titlesOf(await tree(page));
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+d");
  const onStage = titlesOf(await tree(page));
  R.record(
    "S1 Alt+Shift+→/← on a focused tile reorder it among its siblings (focus stays on the tile); at the first sibling ← is not consumed; Ctrl+D on the stage H1 (not a tile) copies nothing",
    J(a) === J(["One", "Two", "Four", "Three", "Five"]) &&
      still &&
      J(b) === J(["One", "Three", "Two", "Four", "Five"]) &&
      inOne &&
      !firstPrevented &&
      J(c2) === J(b) &&
      J(onStage) === J(b),
    J({ a, b, c2, still, inOne, firstPrevented, onStage }),
  );
});

await block("S2", { seedJson: moveSeed() }, async ({ page }) => {
  await page.locator(tileSel(m.two.id)).getByRole("button", { name: "Card actions" }).click();
  const items = await menu(page)
    .getByRole("menuitem")
    .evaluateAll((els) =>
      els.map((e) => ({
        t: e.innerText.replace(/\s+/g, " ").trim(),
        d: e.getAttribute("aria-disabled"),
        ks: e.getAttribute("aria-keyshortcuts"),
      })),
    );
  await page.keyboard.press("Escape");
  await page.locator("main > header").getByRole("button", { name: "Card actions" }).click();
  const rootItems = await menu(page)
    .getByRole("menuitem")
    .evaluateAll((els) =>
      els.map((e) => ({
        t: e.innerText.replace(/\s+/g, " ").trim(),
        d: e.getAttribute("aria-disabled"),
        why: e.getAttribute("aria-description"),
      })),
    );
  await page.keyboard.press("Escape");
  const order = items.map((i) => i.t);
  const at = (label) => order.indexOf(label);
  const mv = rootItems.find((i) => i.t === "Move to…");
  const dup = rootItems.find((i) => i.t.startsWith("Duplicate"));
  await page.locator(tileSel(m.two.id)).getByRole("button", { name: "Card actions" }).click();
  await menu(page).getByRole("menuitem", { name: "Duplicate" }).click();
  const copied = await until(async () => titlesOf(await tree(page))[2] === "Two (copy)");
  R.record(
    "S2 card menu: Move to… and Duplicate (hint Ctrl D, aria-keyshortcuts Control+D) between Copy link and Settings, Duplicate copies the card beside it; on root both disabled with their reasons",
    at("Copy link") >= 0 &&
      at("Copy link") < at("Move to…") &&
      at("Move to…") < at("Duplicate Ctrl D") &&
      at("Duplicate Ctrl D") < at("Settings") &&
      items.find((i) => i.t.startsWith("Duplicate"))?.ks === "Control+D" &&
      copied &&
      mv?.d === "true" &&
      /cannot be moved/.test(mv.why ?? "") &&
      dup?.d === "true" &&
      /root cannot be copied/.test(dup.why ?? ""),
    J({ order, copied, mv, dup }),
  );
});

await block("S3", { seedJson: copySeed() }, async ({ page }) => {
  await call(page, "workspace.card.rename", { cardId: c.gamma.id, title: "Gamma renamed" });
  const t = await tree(page);
  const followed = findIn(t, (n) => n.id === c.lg.id)?.title;
  await call(page, "workspace.card.rename", { cardId: c.lg.id, title: "My link" });
  await call(page, "workspace.card.rename", { cardId: c.gamma.id, title: "Gamma again" });
  const kept = findIn(await tree(page), (n) => n.id === c.lg.id)?.title;
  await page.evaluate(
    (id) => window.__chlorofil.registry.callTool("ui.settings.open", { cardId: id }, "ui"),
    c.other.id,
  );
  await page.locator("[data-settings-uuid]").waitFor({ timeout: 2000 });
  const settings = await page.getByRole("dialog").innerText();
  await page.keyboard.press("Escape");
  const retarget = await call(page, "card.link.retarget", {
    cardId: c.lo.id,
    targetId: c.first.id,
  });
  const lo = findIn(await tree(page), (n) => n.id === c.lo.id);
  const create = await call(page, "workspace.card.create", {
    parentId: c.alpha.id,
    type: "link",
    data: { target: { ref: c.lg.id } },
  });
  const resolved = findIn(await tree(page), (n) => n.id === create.structured?.id);
  const missing = await call(page, "workspace.card.create", {
    parentId: c.alpha.id,
    type: "link",
    data: { target: { ref: "nope" } },
  });
  R.record(
    'S3 link title follows its target while autoTitle; a renamed link keeps its name; Settings "Links to this card" counts links to the card; card.link.retarget repoints (title follows); a link to a link resolves to its target; a missing target is refused (linkTargetMissing)',
    followed === "Gamma renamed" &&
      kept === "My link" &&
      /Links to this card\s*1/.test(settings) &&
      !retarget.isError &&
      lo?.data?.target?.ref === c.first.id &&
      lo?.title === "First" &&
      resolved?.data?.target?.ref === c.gamma.id &&
      missing.isError &&
      missing.structured?.code === "linkTargetMissing",
    J({
      followed,
      kept,
      settings: settings.replace(/\n/g, " | ").slice(0, 300),
      lo,
      resolved: resolved?.data,
      missing: missing.structured,
    }),
  );
});

await block("S4", { seedJson: moveSeed() }, async ({ page }) => {
  await page.getByRole("button", { name: "Workspace menu" }).first().click();
  const groups = await page
    .locator('[data-menu-popup] [role="group"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const items = await page.locator('[data-menu-popup] [role="menuitem"]').allInnerTexts();
  await page.keyboard.press("Escape");
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 5000 }),
    workspaceMenuItem(page, "Export as Markdown"),
  ]);
  const md = readFileSync(await download.path(), "utf8");
  const { file } = (await call(page, "workspace.export.markdown", {})).structured;
  R.record(
    "S4b Export as Markdown downloads chlorofil-<workspace title slug>-YYYY-MM-DD.md (decision 250), the outline workspace.export.markdown returns (# root, ## cards) as text/markdown",
    /^chlorofil-workspace-\d{4}-\d{2}-\d{2}\.md$/.test(download.suggestedFilename()) &&
      md.startsWith("# Workspace") &&
      md.includes("## Two") &&
      file.text === md &&
      file.mime === "text/markdown",
    J({ name: download.suggestedFilename(), mime: file.mime, md: md.slice(0, 80) }),
  );
  await call(page, "ui.layout.set", { layout: "classic" });
  await frames(page, 3);
  const bar = page.locator("header").first();
  const buttons = await bar
    .getByRole("button")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  R.record(
    'S4 workspace menu has a Data group with Export and Import…, no "This card" group; layout classic: the top bar has Export and Import buttons',
    groups.includes("Data") &&
      !groups.includes("This card") &&
      items.map((s) => s.trim()).includes("Export") &&
      items.map((s) => s.trim()).includes("Import…") &&
      buttons.includes("Export") &&
      buttons.includes("Import"),
    J({ groups, items, buttons }),
  );
});

await block("S5", { seedJson: moveSeed() }, async ({ page }) => {
  const codes = {
    self: (await canCall(page, "workspace.card.move", { cardId: m.two.id, newParentId: m.two.id }))
      ?.code,
    root: (await canCall(page, "workspace.card.move", { cardId: "root", newParentId: m.one.id }))
      ?.code,
    copyRoot: (await canCall(page, "workspace.card.copy", { cardId: "root" }))?.code,
    intoSelfCopy: await canCall(page, "workspace.card.copy", {
      cardId: m.two.id,
      newParentId: m.twoA.id,
    }),
  };
  const a = await call(page, "workspace.card.move", {
    cardId: m.five.id,
    newParentId: m.two.id,
    index: 0,
  });
  const t1 = titlesOf(byTitle(await tree(page), "Two"));
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+z");
  await frames(page, 2);
  const t2 = titlesOf(await tree(page));
  const noop = await call(page, "workspace.card.move", { cardId: m.five.id, newParentId: "root" });
  const imp = await call(page, "workspace.import", {}, "assistant");
  const outside = await page.evaluate(async (id) => {
    await window.__chlorofil.registry.callTool("workspace.nav.focus", { cardId: id }, "ui");
    return window.__chlorofil.registry.checkCall(
      "workspace.card.copy",
      { cardId: id },
      "assistant",
    );
  }, m.twoA.id);
  R.record(
    "S5 refusals: move into itself intoItself, root notMovable, copy root notCopyable, copy into own subtree allowed; move with index; Ctrl+Z puts it back; move to its own place is a no-op success; assistant import without file refused; assistant duplicate of the focused card is outside its scope (the copy lands in the parent)",
    codes.self === "intoItself" &&
      codes.root === "notMovable" &&
      codes.copyRoot === "notCopyable" &&
      codes.intoSelfCopy === true &&
      !a.isError &&
      J(t1) === J(["Five", "Two A"]) &&
      J(t2) === J(["One", "Two", "Three", "Four", "Five"]) &&
      !noop.isError &&
      imp.isError &&
      imp.structured?.code === "invalidArguments" &&
      outside?.code === "outsideScope",
    J({ codes, t1, t2, noop, imp: imp.structured, outside }),
  );
});

await block("S6", { seedJson: moveSeed() }, async ({ page }) => {
  await page.evaluate(() => {
    window.__chlorofil.registerCardType({
      type: "fxmc-fixed",
      label: "Fixed",
      icon: { name: "folder" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: () => ({ text: "fixed" }),
      controls: { move: "never", copy: "never" },
      views: {
        thumbnail: {
          mount: (el) => ({
            update() {},
            unmount() {
              el.textContent = "";
            },
          }),
        },
        full: { mount: () => ({ update() {}, unmount() {} }) },
      },
    });
  });
  const id = (await call(page, "workspace.card.create", { parentId: "root", type: "fxmc-fixed" }))
    .structured.id;
  await frames(page, 3);
  await page.locator(tileSel(id)).getByRole("button", { name: "Card actions" }).click();
  const items = await menu(page).getByRole("menuitem").allInnerTexts();
  await page.keyboard.press("Escape");
  const sw = page.getByRole("dialog", { name: "Jump to card" });
  const paletteOn = async (cardId) => {
    await focus(page, cardId);
    await page.locator("main h1").focus();
    await page.keyboard.press("Control+k");
    await sw.waitFor({ timeout: 2000 });
    await page.keyboard.type(">dup");
  };
  await paletteOn(m.one.id);
  const offered = await until(
    async () =>
      (await sw.getByRole("option").allInnerTexts()).some((t) => /Duplicate card/.test(t)),
    2000,
  );
  await page.keyboard.press("Escape");
  await sw.waitFor({ state: "detached", timeout: 2000 });
  await paletteOn(id);
  const answered = await until(
    async () =>
      (await sw.innerText()).includes("No commands match.") ||
      (await sw.getByRole("option").allInnerTexts()).some((t) => /dup/i.test(t)),
    2000,
  );
  const opts = await sw.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  await focus(page, "root");
  const draggable = await page.locator(tileSel(id)).getAttribute("draggable");
  const count = (await tree(page)).children.length;
  await tabInto(page, tileSel(id));
  await page.evaluate(() => {
    window.__keydownPrevented = new Promise((res) => {
      setTimeout(() => res("timeout"), 3000);
      window.addEventListener("keydown", function on(e) {
        if (e.key !== "d") return;
        window.removeEventListener("keydown", on);
        res(e.defaultPrevented);
      });
    });
  });
  await page.keyboard.press("Control+d");
  const dConsumed = await page.evaluate(() => window.__keydownPrevented);
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await frames(page, 2);
  const t = await tree(page);
  R.record(
    'S6 a type with controls { move: "never", copy: "never" }: no Move to… or Duplicate in its card menu, no "Duplicate card" in the palette (>dup lists it for a plain card, and for this one answers without it), its tile is not draggable, Ctrl+D (still consumed: no bookmark dialog) and Alt+Shift+← on it do nothing',
    !items.some((t) => /Move to|Duplicate/.test(t)) &&
      !!offered &&
      !!answered &&
      !opts.some((t) => /Duplicate card/.test(t)) &&
      draggable === "false" &&
      t.children.length === count &&
      t.children.at(-1)?.id === id &&
      dConsumed,
    J({ items, offered, answered, opts, draggable, count, after: t.children.length, dConsumed }),
  );
});

await block(
  "S7",
  {
    seedJson: (() => {
      k = 400;
      const a = card("Lonely");
      c.lonely = a.id;
      c.ll = uid();
      return seedOf([
        a,
        {
          id: c.ll,
          title: "Lonely",
          type: "link",
          data: { target: { ref: a.id } },
          autoTitle: true,
          capabilities: {},
          children: [],
        },
      ]);
    })(),
  },
  async ({ page }) => {
    await page.locator(tileSel(c.lonely)).getByRole("button", { name: "Card actions" }).click();
    await menu(page).getByRole("menuitem", { name: "Delete" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 2000 });
    const message = await dialog.innerText();
    await dialog.getByRole("button", { name: "Delete" }).click();
    await focus(page, c.ll);
    const strip = await page.locator("main [data-recommended-actions]").innerText();
    const full = await page.locator("main").innerText();
    await page
      .locator("main [data-recommended-actions]")
      .getByRole("button", { name: "Delete link" })
      .click();
    await frames(page, 3);
    const gone = !findIn(await tree(page), (n) => n.id === c.ll);
    const back = await focusOf(page);
    R.record(
      'S7 deleting a leaf with an inbound link confirms: "Delete \'Lonely\'? 1 link card will point to nothing."; the broken link\'s full view says "Target deleted" and offers "Delete link", which deletes it (focus to its parent)',
      /Delete 'Lonely'\? 1 link card will point to nothing\./.test(message) &&
        /Target deleted/.test(full) &&
        /Delete link/.test(strip) &&
        gone &&
        back === "root",
      J({
        message: message.replace(/\n/g, " | "),
        full: full.replace(/\n/g, " | ").slice(0, 200),
        gone,
        back,
      }),
    );
  },
);

await block(
  "S7b",
  {
    seedJson: (() => {
      k = 420;
      c.bin = uid();
      c.bl = uid();
      return seedOf([
        card("Trash", [], {
          id: c.bin,
          type: "trash",
          data: { retentionDays: 30 },
          autoTitle: true,
        }),
        {
          id: c.bl,
          title: "Gone",
          type: "link",
          data: { target: { ref: "00000000-0000-4000-8000-0000000fffff" } },
          autoTitle: false,
          capabilities: {},
          children: [],
        },
      ]);
    })(),
  },
  async ({ page }) => {
    await focus(page, c.bl);
    const strip = await page.locator("main [data-recommended-actions]").innerText();
    await page
      .locator("main [data-recommended-actions]")
      .getByRole("button", { name: "Delete link" })
      .click();
    await frames(page, 3);
    const t = await tree(page);
    const trashed = (findIn(t, (n) => n.id === c.bin)?.children ?? []).map((n) => n.id);
    const back = await focusOf(page);
    R.record(
      "S7b with a trash, a broken link's \"Delete link\" moves it to the trash (workspace.card.trash, the card menu's tool), not refused notInTrash; focus to its parent",
      /Delete link/.test(strip) &&
        trashed.includes(c.bl) &&
        !t.children.some((n) => n.id === c.bl) &&
        back === "root",
      J({ strip, trashed, back }),
    );
  },
);

await block("S8", { seedJson: seedOf([]) }, async ({ page }) => {
  const id = (await call(page, "workspace.card.create", { parentId: "root" })).structured.id;
  await focus(page, id);
  const nested = await page
    .locator('main [data-recommended-actions] [role="group"] button')
    .allInnerTexts();
  await focus(page, "root");
  await page.locator(tileSel(id)).getByRole("button", { name: "Add card" }).click();
  const plus = await page.locator('[data-menu-popup] [role="menuitem"]').allInnerTexts();
  await page
    .locator('[data-menu-popup] [role="menuitem"]', { hasText: "Link to existing card…" })
    .click();
  const linkDialog = await picker(page)
    .getByRole("heading")
    .innerText()
    .catch(() => "");
  await page.keyboard.press("Escape");
  R.record(
    'S8 an empty nested card: "Add card", "Add note", "Link to existing card…"; Plus lists the link type as "Link to existing card…", which opens the picker in link mode',
    J(nested.map((s) => s.trim())) === J(["Add card", "Add note", "Link to existing card…"]) &&
      plus.map((s) => s.trim()).includes("Link to existing card…") &&
      linkDialog === "Link to an existing card",
    J({ nested, plus, linkDialog }),
  );
});

await block(
  "S9",
  {
    seedJson: (() => {
      k = 500;
      c.fa = card("Finances 1", [], { autoTitle: true });
      c.fin2 = card("Finances", [
        c.fa,
        card("Finances 2"),
        card("Finances 3"),
        card("Finances 5"),
        note("Note 2", ""),
      ]);
      return seedOf([c.fin2]);
    })(),
  },
  async ({ page }) => {
    await focus(page, c.fin2.id);
    await tabInto(page, tileSel(c.fa.id));
    await page.keyboard.press("Control+d");
    await frames(page, 3);
    const n = (await call(page, "workspace.card.create", { parentId: c.fin2.id, type: "note" }))
      .structured?.id;
    const kids = titlesOf(byTitle(await tree(page), "Finances"));
    R.record(
      'S9 auto-titles skip numbers a sibling already uses: Ctrl+D on "Finances 1" beside "Finances 2", "3", "5" gives "Finances 6" (not a second "Finances 5"); a new note beside "Note 2" is "Note 3"',
      J(kids) ===
        J([
          "Finances 1",
          "Finances 6",
          "Finances 2",
          "Finances 3",
          "Finances 5",
          "Note 2",
          "Note 3",
        ]) && !!n,
      J(kids),
    );
  },
);

await block(
  "S10",
  {
    seedJson: (() => {
      const s = JSON.parse(copySeed());
      const beta = s.tree.children[1].children[0];
      beta.children[2].data.target.ref = c.lg.id;
      return JSON.stringify(s);
    })(),
  },
  async ({ page }) => {
    const loop = await call(page, "card.link.retarget", { cardId: c.lg.id, targetId: c.lo.id });
    await call(page, "card.link.retarget", { cardId: c.lo.id, targetId: c.other.id });
    const toLink = await call(page, "card.link.retarget", { cardId: c.lo.id, targetId: c.lg.id });
    const lo = findIn(await tree(page), (n) => n.id === c.lo.id);
    const self = await call(page, "card.link.retarget", { cardId: c.lo.id, targetId: c.lo.id });
    const setSelf = await call(page, "workspace.card.setData", {
      cardId: c.lo.id,
      data: { target: { ref: c.lo.id } },
    });
    const setLink = await call(page, "workspace.card.setData", {
      cardId: c.lo.id,
      data: { target: { ref: c.lg.id } },
    });
    const inbound = await page.evaluate(
      (id) =>
        window.__chlorofil.registry.callToolSync("workspace.card.get", { cardId: id }, "ui")
          .structuredContent.meta.title,
      c.gamma.id,
    );
    const after = findIn(await tree(page), (n) => n.id === c.lo.id);
    R.record(
      "S10 links never store a link: retarget to a link card stores its target; to itself (directly, or through a stored link-to-link back to it) refused linkToSelf; setData likewise",
      !toLink.isError &&
        lo?.data?.target?.ref === c.gamma.id &&
        self.structured?.code === "linkToSelf" &&
        loop.structured?.code === "linkToSelf" &&
        setSelf.structured?.code === "linkToSelf" &&
        !setLink.isError &&
        after?.data?.target?.ref === c.gamma.id &&
        inbound === "Gamma",
      J({
        lo: lo?.data,
        self: self.structured,
        loop: loop.structured,
        setSelf: setSelf.structured,
        after: after?.data,
      }),
    );
  },
);

await block("S11", { seedJson: moveSeed() }, async ({ page }) => {
  await call(page, "ui.movePicker.open", { cardId: m.x.id });
  await picker(page).waitFor({ timeout: 2000 });
  const rows0 = await pickerRows(page);
  const parentRow = rows0.find((r) => r.id === m.threeA.id);
  const activeId = () =>
    page.evaluate(() => {
      const c = document.querySelector('[role="dialog"] [role="combobox"]');
      return document
        .getElementById(c.getAttribute("aria-activedescendant") ?? "")
        ?.getAttribute("data-picker-id");
    });
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("role"));
  await page.keyboard.press("End");
  const end = await activeId();
  const seen = [];
  await page.keyboard.press("Home");
  for (let i = 0; i < rows0.length; i++) {
    seen.push(await activeId());
    await page.keyboard.press("ArrowDown");
  }
  const disabledSeen = seen.some((id) => rows0.find((r) => r.id === id)?.disabled);
  await page.keyboard.type("Three A");
  await frames(page, 2);
  const filtered = await pickerRows(page);
  const act = await activeId();
  await page.locator(`[role="option"][data-picker-id="${m.threeA.id}"]`).hover();
  const inline = await page
    .locator(`[role="option"][data-picker-id="${m.threeA.id}"] [data-picker-reason]`)
    .innerText()
    .catch(() => "");
  await page.locator(`[role="option"][data-picker-id="${m.threeA.id}"]`).click({ force: true });
  const live = await picker(page).locator("p[aria-live]").innerText();
  await page.keyboard.press("Enter");
  await picker(page).waitFor({ state: "detached", timeout: 2000 });
  const t = await tree(page);
  R.record(
    "S11 Move picker: focus in the filter field; the current parent is disabled (alreadyThere) with its reason; Home/End/arrows skip disabled rows (End lands on the last enabled one)",
    focused === "combobox" &&
      parentRow?.disabled &&
      /already in this card/i.test(parentRow.reason ?? "") &&
      !disabledSeen &&
      end === m.five.id,
    J({
      focused,
      parentRow,
      end,
      seen: seen.length,
      filtered: filtered.map((r) => [r.title, r.disabled]),
      act,
      inline,
      live,
      moved:
        findIn(t, (n) => n.id === m.x.id) && titlesOf(byTitle(t, "Three A y") ?? { children: [] }),
    }),
  );
  R.record(
    "S11b filtered: only titles containing the text; the active row is the first enabled match; inline and live reason text shown for the refused current parent; Enter moved the card there",
    filtered.length === 3 &&
      filtered.every((r) => /Three A/.test(r.title)) &&
      act === m.y.id &&
      /already in this card/i.test(inline) &&
      /already in this card/i.test(live) &&
      J(titlesOf(byTitle(t, "Three A y"))) === J(["Three A x"]),
    J({ filtered, act, inline, live }),
  );
});

await block("S12", { seedJson: moveSeed() }, async ({ page }) => {
  const real = async (src, dst, fx, alt = false) => {
    await settleAnimations(page);
    const sb = await page.locator(tileSel(src)).locator("header").boundingBox();
    const db = await page.locator(tileSel(dst)).boundingBox();
    await page.mouse.move(sb.x + 18, sb.y + sb.height / 2);
    await page.mouse.down();
    await page.mouse.move(sb.x + 50, sb.y + 20, { steps: 5 });
    if (alt) await page.keyboard.down("Alt");
    await page.mouse.move(db.x + db.width * fx, db.y + db.height * 0.85, { steps: 15 });
    await page.mouse.move(db.x + db.width * fx + 2, db.y + db.height * 0.85, { steps: 2 });
    await page.mouse.up();
    if (alt) await page.keyboard.up("Alt");
    await frames(page, 3);
    return titlesOf(await tree(page));
  };
  const left = await real(m.five.id, m.two.id, 0.08);
  const right = await real(m.one.id, m.three.id, 0.92);
  const centre = await real(m.four.id, m.three.id, 0.5);
  const three = titlesOf(byTitle(await tree(page), "Three"));
  const copy = await real(m.one.id, m.two.id, 0.5, true);
  const two = titlesOf(byTitle(await tree(page), "Two"));
  R.record(
    "S12 real mouse drags (page.mouse down / stepped moves / up): onto a tile's left edge (Five before Two), right edge (One after Three), centre (Four into Three), and with Alt held a copy (One copied into Two)",
    J(left) === J(["One", "Five", "Two", "Three", "Four"]) &&
      J(right) === J(["Five", "Two", "Three", "One", "Four"]) &&
      J(centre) === J(["Five", "Two", "Three", "One"]) &&
      three.at(-1) === "Four" &&
      copy.includes("One") &&
      two.at(-1) === "One",
    J({ left, right, centre, three, copy, two }),
  );
});

await block("S13", { seedJson: moveSeed() }, async ({ page }) => {
  await page.getByRole("button", { name: "Workspace menu" }).first().click();
  await page.getByRole("menuitemradio", { name: "Light" }).press("Enter");
  const transitions = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.constructor.name === "CSSTransition")
      .map((a) => {
        const el = a.effect?.target;
        return `${el?.tagName?.toLowerCase()}[${el?.getAttribute("aria-label") ?? el?.getAttribute("role") ?? el?.className?.toString().slice(0, 40)}] ${a.transitionProperty}`;
      }),
  );
  const running = transitions.length;
  const quiet = await page.evaluate(
    () =>
      new Promise((res) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => res(document.documentElement.className)),
        ),
      ),
  );
  await page.locator(tileSel(m.two.id)).getByRole("button", { name: "Open", exact: true }).click();
  const opened = await waitStage(page, m.two.id);
  R.record(
    "S13 switching to light starts no CSS transitions (no fade of every control), the quiet class is gone a frame later, and the next click works at once",
    running === 0 && !/transition-none/.test(quiet) && opened === m.two.id,
    J({ running, transitions, quiet, opened }),
  );
});

consoleCheck(
  R,
  log.filter((l) => !/Download the React DevTools/.test(l.text)),
);
await browser.close();
R.finish();
