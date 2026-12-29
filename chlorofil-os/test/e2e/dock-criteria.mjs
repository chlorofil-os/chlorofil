/**
 * The dock (decisions 93, 94, 123, 239, 247; spec 05-shell §1.4, §2.4). Series: A the `canDock`
 * capability, S one state at a time, B layout and focus, R the resize handle, K drag and drop, BD the
 * bottom slot (`?dock=bottom`), H without placeholder tiles (`dock.placeholder` off). After every K drop
 * the card stays docked, the stage stays and keyboard focus stays on the stage H1.
 */
import {
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  sleep,
  waitStage,
  J,
  untilWith,
  appUrl,
  suiteShell,
  openStage,
  call,
  createTitled as create,
  check,
  stageId,
  registryReady,
} from "./lib.mjs";
import { cards, seedOf } from "./seed.mjs";
import { drag, dragOver, dragEnd } from "./drag.mjs";

await suiteShell();
const R = createReporter("dock-criteria");
const { want } = R;
const DOCK = "aside[data-docked-card]";
const ASIDE = "[data-chlorofil-assistant]";

const log = [];
const browser = await launch();

const until = untilWith({ timeout: 5000, swallow: false });

const fresh = ({ viewport, query = "" } = {}) =>
  openStage(browser, { hash: query, viewport, consoleLog: log });

const focus = (page, cardId) => call(page, "workspace.nav.focus", { cardId });
const docked = (page) =>
  page.evaluate(
    () =>
      document.querySelector("aside[data-docked-card]")?.getAttribute("data-docked-card") ?? null,
  );
/** The stored workspace's `ui.dockedCardId`; null while nothing is stored or docked. */
const storedDock = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:workspace:e2e-ws");
    return raw === null ? null : (JSON.parse(raw).ui.dockedCardId ?? null);
  });
/** Where keyboard focus is: inside the dock, the card id of a stage tile it is on, the tag. */
const active = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return {
      inDock: !!el?.closest("aside[data-docked-card]"),
      tile: el?.matches("main article[data-chlorofil-card]")
        ? el.getAttribute("data-chlorofil-card")
        : null,
      tag: el?.tagName ?? null,
      dockFocus: el?.hasAttribute("data-dock-focus") ?? false,
    };
  });
/** Waits for the stage and a few frames for the deferred focus work (two frames plus a tile). */
const settle = (page) => frames(page, 6);

/**
 * Sets `capabilities.canDock = false` on `ids` as another tab would: writes the stored workspace
 * and fires the `storage` event that tab's write fires here.
 */
const lockDock = (page, ids) =>
  page.evaluate((ids) => {
    const key = "chlorofil:workspace:e2e-ws";
    const s = JSON.parse(localStorage.getItem(key));
    const walk = (n) => {
      if (ids.includes(n.id)) n.capabilities = { ...n.capabilities, canDock: false };
      n.children.forEach(walk);
    };
    walk(s.tree);
    const value = JSON.stringify(s);
    localStorage.setItem(key, value);
    window.dispatchEvent(
      new StorageEvent("storage", { key, newValue: value, storageArea: localStorage }),
    );
  }, ids);

/** The stored workspace's card ids. */
const storedIds = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:workspace:e2e-ws");
    const ids = [];
    const walk = (n) => {
      ids.push(n.id);
      n.children.forEach(walk);
    };
    if (raw !== null) walk(JSON.parse(raw).tree);
    return ids;
  });

/**
 * Patches the stored workspace's `ui` with `patch` at the start of the context's next page load
 * (once, marked `mark` in sessionStorage), after this page's own last write.
 */
const storeUiOnLoad = (context, mark, patch) =>
  context.addInitScript(
    ([mark, patch]) => {
      if (sessionStorage.getItem(mark) !== null) return;
      sessionStorage.setItem(mark, "1");
      const key = "chlorofil:workspace:e2e-ws";
      const s = JSON.parse(localStorage.getItem(key));
      localStorage.setItem(key, JSON.stringify({ ...s, ui: { ...s.ui, ...patch } }));
    },
    [mark, patch],
  );

/** A full load of the app without a hash (the stored focus applies), the dev API ready. */
async function loadFresh(page) {
  await page.goto(appUrl(), { waitUntil: "load" });
  await settleStage(page);
  await registryReady(page);
  await settle(page);
}

/** The card menu's item names for the tile of `id` on the stage (opened by right-click). */
async function menuItems(page, id) {
  await page.locator(`main article[data-chlorofil-card="${id}"]`).click({ button: "right" });
  const menu = page.getByRole("menu");
  await menu.waitFor({ state: "visible", timeout: 3000 });
  const names = await menu.getByRole("menuitem").allInnerTexts();
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  return names.map((n) => n.split("\n")[0].trim());
}

await R.run("A", async () => {
  const { context, page } = await fresh();
  const p = await create(page, "root", "Folder P");
  const n = await create(page, p, "Note N", "note", { text: "n" });
  const x = await create(page, "root", "Locked helper", "assistant");
  await focus(page, p);
  await call(page, "ui.card.dock", { cardId: n });
  await settle(page);
  const before = await docked(page);
  await until(async () => (await storedDock(page)) === n, 5000);
  await lockDock(page, [n, x]);
  await settle(page);
  const after = await docked(page);
  R.record(
    "A4 setting canDock: false on the docked card (another tab's write) undocks it",
    before === n && after === null,
    J({ before, after }),
  );
  const items = await menuItems(page, n);
  R.record(
    'A1 canDock: false — the card menu leaves "Dock to side" out',
    items.length > 0 && !items.includes("Dock to side") && !items.includes("Undock"),
    J({ items }),
  );
  const refused = await check(page, "ui.card.dock", { cardId: n });
  const result = await call(page, "ui.card.dock", { cardId: n });
  const root = await check(page, "ui.card.dock", { cardId: "root" });
  R.record(
    'A2 ui.card.dock refuses notDockable ("This card cannot be docked"); root is refused the same way',
    refused === "notDockable" &&
      result.isError &&
      /cannot be docked/.test(result.text) &&
      root === "notDockable",
    J({ refused, text: result.text, root }),
  );
  await focus(page, "root");
  await page.evaluate(() => window.__chlorofil.assistant.useStub([]));
  const open = await call(page, "ui.assistant.open");
  await settle(page);
  R.record(
    "A3 ui.assistant.open skips the non-dockable assistant and, none other being dockable, adds one and docks it",
    !open.isError &&
      open.data?.created === true &&
      open.data?.id !== x &&
      (await docked(page)) === open.data?.id,
    J({ open: open.data, x }),
  );
  await call(page, "ui.card.undock");
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await registryReady(page);
  await page.evaluate(() => window.__chlorofil.assistant.useStub([]));
  const reCheck = await check(page, "ui.card.dock", { cardId: n });
  const reDocked = await docked(page);
  await focus(page, p);
  await settle(page);
  const reItems = await menuItems(page, n);
  await focus(page, "root");
  const reOpen = await call(page, "ui.assistant.open");
  R.record(
    "A5 after a reload canDock: false still holds: refused, no menu item, ui.assistant.open does not pick it",
    reCheck === "notDockable" &&
      reDocked === null &&
      !reItems.includes("Dock to side") &&
      !reOpen.isError &&
      reOpen.data?.id !== x,
    J({ reCheck, reDocked, reItems, reOpen: reOpen.data }),
  );
  const d = await create(page, p, "Dockable D");
  await until(async () => (await storedIds(page)).includes(d), 5000);
  await call(page, "ui.card.undock");
  await storeUiOnLoad(context, "lockedDock", { dockedCardId: n });
  await loadFresh(page);
  const locked = { docked: await docked(page), undock: await check(page, "ui.card.undock", {}) };
  await storeUiOnLoad(context, "focusDock", { focusId: d, dockedCardId: d });
  await loadFresh(page);
  const self = {
    docked: await docked(page),
    undock: await check(page, "ui.card.undock", {}),
    stage: await stageId(page),
  };
  R.record(
    "A6 load drops a stored dock whose card has canDock: false, or is the stored focus (that card stays on the stage)",
    locked.docked === null &&
      locked.undock === "refused" &&
      self.docked === null &&
      self.undock === "refused" &&
      self.stage === d,
    J({ locked, self, d }),
  );
  await context.close();
});

await R.run("S", async () => {
  const { context, page } = await fresh();
  const c = await create(page, "root", "Dock C");
  const kid = await create(page, c, "Kid K");
  const other = await create(page, "root", "Other O");
  const link = await create(page, "root", "To C", "link", { target: { ref: c } });
  await settle(page);
  /** The tile bar's number, and whether it shows the title (a new card may be editing it). */
  const footerOf = (id) =>
    page.locator(`main article[data-chlorofil-card="${id}"] header`).evaluate((f) => ({
      number: f.querySelector("[data-card-number]")?.textContent ?? "",
      title: /Dock C/.test(f.textContent ?? ""),
    }));
  const footerBefore = await footerOf(c);
  await focus(page, c);
  await settle(page);
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const s1 = { stage: await stageId(page), dock: await docked(page) };
  await call(page, "ui.card.undock");
  await focus(page, kid);
  await settle(page);
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const s2 = { stage: await stageId(page), dock: await docked(page) };
  R.record(
    "S1 docking the stage card, or the card holding it, moves the stage to its parent first",
    s1.stage === "root" && s1.dock === c && s2.stage === "root" && s2.dock === c,
    J({ s1, s2 }),
  );

  const tile = page.locator(`main article[data-chlorofil-card="${c}"]`);
  const placeholder = await tile.evaluate((el) => ({
    marked: el.hasAttribute("data-docked-tile"),
    text: el.innerText,
    live: !!el.querySelector("[data-size]"),
  }));
  /** The card-actions button's effective opacity: its own and every ancestor's up to the tile. */
  const menuOpacity = () =>
    tile.locator(`[data-card-menu-button="${c}"]`).evaluate((b) => {
      let opacity = 1;
      for (let el = b; el && !el.hasAttribute("data-docked-tile"); el = el.parentElement)
        opacity *= Number(getComputedStyle(el).opacity);
      return String(opacity);
    });
  await page.locator("main h1").focus();
  await page.locator("main h1").hover();
  await sleep(250);
  const menuIdleOpacity = await menuOpacity();
  await tile.getByRole("button", { name: "Show in dock" }).hover();
  await sleep(250);
  const menuHoverOpacity = await menuOpacity();
  await page.locator("main h1").hover();
  await frames(page, 2);
  const footerAfter = await footerOf(c);
  const items = await menuItems(page, c);
  R.record(
    'S2 the docked card\'s tile is a placeholder ("Docked", no live view, number and title kept); its menu offers Undock',
    placeholder.marked &&
      /Docked/.test(placeholder.text) &&
      !placeholder.live &&
      footerAfter.number === footerBefore.number &&
      footerAfter.title &&
      items.includes("Undock") &&
      !items.includes("Dock to side"),
    J({ placeholder, footerBefore, footerAfter, items }),
  );
  R.record(
    "S2b the docked placeholder tile's card-actions button hides at rest and reveals on hover, matching regular tiles",
    menuIdleOpacity === "0" && menuHoverOpacity === "1",
    J({ menuIdleOpacity, menuHoverOpacity }),
  );

  /**
   * Opens the docked card one way; returns whether the stage stayed, C stayed docked, focus moved
   * in.
   */
  const opens = async (how) => {
    await page.locator("main h1").focus();
    const before = await stageId(page);
    await how();
    await settle(page);
    const a = await active(page);
    return { ok: (await stageId(page)) === before && (await docked(page)) === c && a.inDock, a };
  };
  const viaTile = await opens(() => tile.getByRole("button", { name: "Show in dock" }).click());
  const viaTool = await opens(async () => {
    const r = await call(page, "workspace.nav.focus", { cardId: c });
    if (r.data?.docked !== true) throw new Error(J(r));
  });
  const viaTree = await opens(async () => {
    await call(page, "ui.panel.toggle", { open: true });
    await page.locator(`[role="tree"] [data-tree-id="${c}"]`).first().click();
  });
  const viaSwitcher = await opens(async () => {
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Jump to card" });
    await dialog.waitFor({ state: "visible", timeout: 3000 });
    await page.keyboard.type("Dock C");
    await until(
      async () => (await dialog.getByRole("option").allInnerTexts()).some((t) => /Dock C/.test(t)),
      3000,
    );
    await page.keyboard.press("Enter");
  });
  const viaLink = await opens(() =>
    page
      .locator(`main article[data-chlorofil-card="${link}"]`)
      .getByRole("button", { name: "Open" })
      .click(),
  );
  await focus(page, kid);
  await settle(page);
  const kidOnStage = (await stageId(page)) === kid && (await docked(page)) === c;
  const viaCrumb = await opens(() =>
    page.locator(`button[data-crumb][title="Dock C"]`).first().click(),
  );
  R.record(
    "S3 opening the docked card — its tile, workspace.nav.focus ({docked:true}), the tree, the switcher, a link card, a crumb — keeps the stage and the dock and moves focus into the dock (its H2); its children still open on the stage",
    viaTile.ok &&
      viaTile.a.tag === "H2" &&
      viaTool.ok &&
      viaTree.ok &&
      viaSwitcher.ok &&
      viaLink.ok &&
      viaCrumb.ok &&
      kidOnStage,
    J({ viaTile, viaTool, viaTree, viaSwitcher, viaLink, viaCrumb, kidOnStage }),
  );

  const zoom = await call(page, "workspace.nav.zoomOut");
  await settle(page);
  R.record(
    "S4 Zoom out from a child of the docked card skips it (to its parent); the docked card is never the stage card",
    !zoom.isError && (await stageId(page)) === "root" && (await docked(page)) === c,
    J({ zoom: zoom.data, stage: await stageId(page) }),
  );

  await focus(page, other);
  await settle(page);
  await page.locator(DOCK).getByRole("button", { name: "Undock", exact: true }).click();
  await settle(page);
  const undone = { stage: await stageId(page), dock: await docked(page), a: await active(page) };
  R.record(
    "S5 Undock returns the card to its own parent: the stage goes to the parent (root) and focus to the card's restored tile there",
    undone.stage === "root" && undone.dock === null && undone.a.tile === c,
    J(undone),
  );
  await context.close();
});

await R.run("B1", async () => {
  const { context, page } = await fresh({ viewport: { width: 900, height: 700 } });
  const c = await create(page, "root", "Wide C");
  const n = await create(page, c, "Memo", "note", { text: "x" });
  await focus(page, c);
  await call(page, "ui.card.dock", { cardId: n });
  await settle(page);
  /** Every control in `scope` whose centre point hits something outside it (covered). */
  const covered = (scope) =>
    page.evaluate((scope) => {
      const out = [];
      for (const el of document.querySelectorAll(`${scope} button`)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!hit || !el.contains(hit)) out.push(el.getAttribute("aria-label") ?? el.innerText);
      }
      return out;
    }, scope);
  const visible = await page.locator(DOCK).isVisible();
  const cards = await covered("main > header");
  const cardsCount = await page.locator("main > header button").count();
  await call(page, "ui.layout.set", { layout: "classic" });
  await page.locator(`${DOCK}`).waitFor({ state: "visible", timeout: 3000 });
  await settle(page);
  const top = await covered("[data-chlorofil-workspace] > header");
  const topCount = await page.locator("[data-chlorofil-workspace] > header button").count();
  const stageBar = await covered("main > header");
  R.record(
    "B1 classic at 900px: the dock overlays the stage below the top bar; no top-bar or stage title-bar control is covered",
    visible && top.length === 0 && topCount > 0 && stageBar.length === 0,
    J({ top, topCount, stageBar }),
  );
  R.record(
    "B2 cards at 900px: the dock overlays the stage body below the stage title bar; Add card, Share, Card actions, Zoom out and the workspace menu stay reachable",
    visible && cards.length === 0 && cardsCount >= 5,
    J({ cards, cardsCount }),
  );
  await context.close();
});

await R.run("B3", async () => {
  const { context, page } = await fresh();
  const c = await create(page, "root", "Folder Z");
  await create(page, c, "Inner");
  await focus(page, c);
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const labels = await page
    .locator(`${DOCK} > header button`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const named = await page
    .locator(DOCK)
    .evaluate((el) => el.getAttribute("aria-labelledby") === el.querySelector("h2")?.id);
  R.record(
    "B3 the dock's title bar has no stage navigation (no Zoom out); Add, Share, Card actions and Undock are there; the dock is named by its H2",
    named &&
      !labels.includes("Zoom out") &&
      labels.includes("Add card") &&
      labels.includes("Card actions") &&
      labels.includes("Share") &&
      labels.at(-1) === "Undock",
    J({ labels, named }),
  );
  await context.close();
});

await R.run("B4", async () => {
  const { context, page } = await fresh();
  const c = await create(page, "root", "Esc C");
  const n = await create(page, c, "Esc note", "note", { text: "x" });
  await focus(page, c);
  await call(page, "ui.card.dock", { cardId: n });
  await settle(page);
  await page.locator(`${DOCK} h2`).focus();
  await page.keyboard.press("Escape");
  await settle(page);
  const afterEsc = { stage: await stageId(page), a: await active(page) };
  await page.locator(`${DOCK} h2`).focus();
  await page.keyboard.press("Alt+ArrowUp");
  await settle(page);
  const afterAlt = { stage: await stageId(page), a: await active(page) };
  await page.locator("main h1").focus();
  await page.keyboard.press("Escape");
  await settle(page);
  const outside = await stageId(page);
  R.record(
    "B4 Escape (and Alt+↑) with focus in the dock does nothing: the stage stays, focus stays in the dock; outside it Escape still zooms out",
    afterEsc.stage === c &&
      afterEsc.a.inDock &&
      afterAlt.stage === c &&
      afterAlt.a.inDock &&
      outside === "root",
    J({ afterEsc, afterAlt, outside }),
  );
  await context.close();
});

await R.run("B5", async () => {
  const { context, page } = await fresh();
  const p = await create(page, "root", "Parent P");
  const n = await create(page, p, "Undock me", "note", { text: "x" });
  await call(page, "ui.card.dock", { cardId: n });
  await settle(page);
  await page.locator(`${DOCK} button[aria-label="Card actions"]`).click();
  await page.getByRole("menuitem", { name: "Undock" }).click();
  await settle(page);
  const menu = { stage: await stageId(page), a: await active(page) };
  await focus(page, "root");
  await settle(page);
  await page.evaluate(() => window.__chlorofil.assistant.useStub([]));
  await page.locator("[data-workspace-menu-button]").first().click();
  await page.getByRole("menuitemcheckbox", { name: "Assistant", exact: true }).click();
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  const composer = await until(async () => (await active(page)).dockFocus, 4000);
  const sparkle = await active(page);
  await call(page, "ui.card.undock");
  await settle(page);
  await page.locator("main h1").focus();
  await page.keyboard.press("Control+k");
  await page
    .getByRole("dialog", { name: "Jump to card" })
    .waitFor({ state: "visible", timeout: 3000 });
  await page.keyboard.type(">assistant");
  await until(
    async () =>
      (
        await page.getByRole("dialog", { name: "Jump to card" }).getByRole("option").allInnerTexts()
      ).some((t) => /assistant/i.test(t)),
    3000,
  );
  await page.keyboard.press("Enter");
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  const palette = await until(async () => (await active(page)).dockFocus, 4000);
  R.record(
    "B5a after Undock from the dock's card menu the stage is on the card's parent and focus on its tile there",
    menu.stage === p && menu.a.tile === n,
    J({ menu }),
  );
  R.record(
    'B5b after the workspace menu "Assistant" and Ctrl+K ">assistant" focus is in the assistant\'s composer',
    composer && palette,
    J({ composer, palette, sparkle }),
  );
  await context.close();
});

await R.run("B6", async () => {
  const { context, page } = await fresh({ viewport: { width: 360, height: 740 } });
  const results = {};
  for (const [title, type, data] of [
    ["A container with a long title for the narrow dock", "container", undefined],
    ["A note with a long title for the narrow dock", "note", { text: "x" }],
  ]) {
    const id = await create(page, "root", title, type, data);
    await call(page, "ui.card.dock", { cardId: id });
    await settle(page);
    results[type] = await page.locator(`${DOCK} > header`).evaluate((header) => {
      const kids = [...header.children].filter((el) => el.getBoundingClientRect().height > 0);
      const mids = kids.map((el) => {
        const r = el.getBoundingClientRect();
        return Math.round(r.top + r.height / 2);
      });
      const buttons = [...header.querySelectorAll("button")];
      const last = buttons.at(-1);
      const hr = header.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      return {
        oneRow: Math.max(...mids) - Math.min(...mids) <= 4,
        lastIsUndock: last.getAttribute("aria-label") === "Undock",
        rightEdge: Math.round(hr.right - lr.right),
        height: Math.round(hr.height),
      };
    });
  }
  const ok = Object.values(results).every((r) => r.oneRow && r.lastIsUndock && r.rightEdge <= 20);
  R.record(
    "B6 at 360px the dock title bar is one row with Undock last, at its right edge, for a container and a note",
    ok,
    J(results),
  );
  await context.close();
});

await R.run("B7", async () => {
  const { context, page } = await fresh();
  const c = await create(page, "root", "Ring C");
  const t = await create(page, c, "Ring tile");
  await create(page, "root", "Stage tile");
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  await page.locator("main h1").focus();
  await page.keyboard.press("Shift");
  /** Focuses the tile, waits out its shadow transition, reads whether a 2px ring is drawn. */
  const ring = (sel) =>
    page.evaluate(async (sel) => {
      const el = document.querySelector(sel);
      el.focus();
      await new Promise((r) => setTimeout(r, 400));
      const shadow = getComputedStyle(el).boxShadow;
      return {
        focused: document.activeElement === el,
        visible: el.matches(":focus-visible"),
        ring: /rgb\([^)]*\) 0px 0px 0px 2px/.test(shadow),
        shadow,
      };
    }, sel);
  const stageTile = await ring(`main article[data-chlorofil-card]:not([data-docked-tile])`);
  await page.keyboard.press("Shift");
  const dockTile = await ring(`${DOCK} article[data-chlorofil-card="${t}"]`);
  R.record(
    "B7 a focused tile in the dock shows the same focus ring as a stage tile",
    stageTile.ring && dockTile.focused && dockTile.ring && dockTile.shadow === stageTile.shadow,
    J({ stageTile, dockTile }),
  );
  await context.close();
});

/** The stored device prefs' `dockWidth` (decision 250); null while unset. */
const storedWidth = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:device");
    return raw === null ? null : (JSON.parse(raw).dockWidth ?? null);
  });
/** The dock frame's rendered width and its handle's ARIA. */
const dockFrame = (page) =>
  page.evaluate(() => {
    const aside = document.querySelector("aside[data-docked-card]");
    const handle = aside?.querySelector("[data-dock-resize]");
    let rowEl = aside?.parentElement ?? null;
    while (rowEl && getComputedStyle(rowEl).display === "contents") rowEl = rowEl.parentElement;
    const row = rowEl?.getBoundingClientRect();
    const r = aside?.getBoundingClientRect();
    return {
      width: r ? Math.round(r.width) : null,
      right: r ? Math.round(r.right) : null,
      row: row ? Math.round(row.width) : null,
      role: handle?.getAttribute("role") ?? null,
      label: handle?.getAttribute("aria-label") ?? null,
      orientation: handle?.getAttribute("aria-orientation") ?? null,
      now: handle ? Number(handle.getAttribute("aria-valuenow")) : null,
      min: handle ? Number(handle.getAttribute("aria-valuemin")) : null,
      max: handle ? Number(handle.getAttribute("aria-valuemax")) : null,
    };
  });
/** Waits until the stored width is `want`; returns what is stored then. */
const storedAs = async (page, want) => {
  await until(async () => (await storedWidth(page)) === want, 4000);
  return storedWidth(page);
};
const near = (a, b) => typeof a === "number" && Math.abs(a - b) <= 1;

await R.run("R1", async () => {
  const { context, page } = await fresh({ viewport: { width: 1600, height: 900 } });
  const c = await create(page, "root", "Resize me");
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const f = await dockFrame(page);
  R.record(
    'R1 the dock is 360px at first, its left-edge handle a vertical separator "Resize dock" valued 360 within 280–640',
    near(f.width, 360) &&
      f.role === "separator" &&
      f.label === "Resize dock" &&
      f.orientation === "vertical" &&
      f.now === 360 &&
      f.min === 280 &&
      f.max === 640,
    J(f),
  );
  await context.close();
});

await R.run("R2", async () => {
  const { context, page } = await fresh({ viewport: { width: 1600, height: 900 } });
  const c = await create(page, "root", "Keys");
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const handle = page.locator(`${DOCK} [data-dock-resize]`);
  await handle.focus();
  const steps = {};
  await page.keyboard.press("ArrowLeft");
  steps.left = { stored: await storedAs(page, 376), frame: (await dockFrame(page)).width };
  await page.keyboard.press("Shift+ArrowLeft");
  steps.shiftLeft = { stored: await storedAs(page, 440), frame: (await dockFrame(page)).width };
  await page.keyboard.press("ArrowRight");
  steps.right = { stored: await storedAs(page, 424), frame: (await dockFrame(page)).width };
  await page.keyboard.press("End");
  steps.end = { stored: await storedAs(page, 640), frame: (await dockFrame(page)).width };
  await page.keyboard.press("Home");
  steps.home = { stored: await storedAs(page, 280), frame: (await dockFrame(page)).width };
  const listed = await call(page, "workspace.history.list", {});
  const history = listed.data?.entries ?? [];
  const stage = await page.locator("main").getAttribute("data-chlorofil-card");
  R.record(
    "R2 ← widens by 16, Shift+← by 64, → narrows by 16, End 640, Home 280: stored as ui.dockWidth, the frame follows, the stage stays",
    steps.left.stored === 376 &&
      near(steps.left.frame, 376) &&
      steps.shiftLeft.stored === 440 &&
      near(steps.shiftLeft.frame, 440) &&
      steps.right.stored === 424 &&
      steps.end.stored === 640 &&
      near(steps.end.frame, 640) &&
      steps.home.stored === 280 &&
      near(steps.home.frame, 280) &&
      stage === "root",
    J({ steps, stage }),
  );
  R.record(
    "R2b a resize is a device pref: the history lists the card's creation and no resize entry, so Undo does not undo it",
    !listed.isError &&
      history.some((e) => e.tool === "workspace.card.create") &&
      !history.some((e) => e.tool === "ui.dock.setWidth"),
    J(history.map((e) => e.tool)),
  );
  await context.close();
});

await R.run("R3", async () => {
  const { context, page } = await fresh({ viewport: { width: 1600, height: 900 } });
  const c = await create(page, "root", "Drag");
  await call(page, "ui.card.dock", { cardId: c });
  await settle(page);
  const box = await page.locator(`${DOCK} [data-dock-resize]`).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 50, y, { steps: 5 });
  await page.mouse.move(x - 100, y, { steps: 5 });
  const during = { frame: (await dockFrame(page)).width, stored: await storedWidth(page) };
  await page.mouse.up();
  const stored = await storedAs(page, 460);
  const after = await dockFrame(page);
  await loadFresh(page);
  await page.locator(DOCK).waitFor({ state: "visible", timeout: 5000 });
  const reloaded = await dockFrame(page);
  R.record(
    "R3 a pointer drag 100px left previews the width (nothing stored yet), stores 460 on release, kept after a reload",
    near(during.frame, 460) &&
      during.stored === null &&
      stored === 460 &&
      near(after.width, 460) &&
      near(reloaded.width, 460) &&
      reloaded.now === 460,
    J({ during, stored, after: after.width, reloaded }),
  );
  await context.close();
});

await R.run("R4", async () => {
  const { context, page } = await fresh({ viewport: { width: 1600, height: 900 } });
  const c = await create(page, "root", "Reset");
  await call(page, "ui.card.dock", { cardId: c });
  await call(page, "ui.dock.setWidth", { width: 520 });
  await settle(page);
  const before = (await dockFrame(page)).width;
  await page.locator(`${DOCK} [data-dock-resize]`).dblclick();
  const stored = await storedAs(page, 360);
  const after = (await dockFrame(page)).width;
  const refused = await call(page, "ui.dock.setWidth", { width: 100 });
  R.record(
    "R4 a double click on the handle goes back to 360px; ui.dock.setWidth refuses a width outside 280–640",
    near(before, 520) && stored === 360 && near(after, 360) && refused.isError,
    J({ before, stored, after, refused: refused.text }),
  );
  await context.close();
});

await R.run("R5", async () => {
  const { context, page } = await fresh({ viewport: { width: 1100, height: 800 } });
  const c = await create(page, "root", "Half");
  await call(page, "ui.card.dock", { cardId: c });
  await call(page, "ui.dock.setWidth", { width: 640 });
  await settle(page);
  const beside = await dockFrame(page);
  await page.setViewportSize({ width: 900, height: 740 });
  await settle(page);
  const overlay = await dockFrame(page);
  const main = await page.locator("main").boundingBox();
  R.record(
    "R5 beside the stage the dock takes at most half its row (640 asked at 1100px); at 900px the overlay stays inside the stage",
    beside.width <= Math.ceil(beside.row / 2) + 1 &&
      beside.width < 640 &&
      overlay.width <= Math.round(main.width) - 16 + 1 &&
      overlay.right <= Math.round(main.x + main.width),
    J({ beside, overlay, main }),
  );
  await context.close();
});

/* ------------------------------------------------------------------ drag and drop (K): seed */
const { card, typed } = cards();
const note = (title) => typed(title, "note", { text: title });

const D1a = card("D1a");
const D1 = card("D1", [D1a]);
const D2 = note("D2");
const D3 = card("D3");
const L = card("Locked", [], { capabilities: { canMove: false } });
const D = card("Dock", [D1, D2, D3, L]);
const A1 = note("A1");
const A = card("A", [A1]);
const B = note("B");
const E = card("E");
const C = card("C", [E]);
const T = card("Trash", [], { type: "trash", data: { retentionDays: 30 }, autoTitle: true });
const S = card("Stage", [A, D, B, C, T]);
const N = note("Memo");
const SEED = seedOf([S, N], { focusId: S.id });

/* ------------------------------------------------------------------ drag and drop (K): helpers */
const DOCK_BODY = `${DOCK} > div.relative > div.bg-chlorofil-desktop`;
const STAGE_BODY = "main > div.relative > div.bg-chlorofil-desktop";
const PLACEHOLDER = "main article[data-docked-tile]";
const ROOT_CRUMB = 'main nav[aria-label="Card path"] button[data-crumb]';
const stageTile = (id) => `main article[data-chlorofil-card="${id}"]`;
const dockTile = (id) => `${DOCK} article[data-chlorofil-card="${id}"]`;
const dockIcon = (id) => `${DOCK} button[data-chlorofil-card="${id}"]`;

const get = async (page, id) => {
  const r = await call(page, "workspace.card.get", { cardId: id });
  return r.isError ? null : r.data;
};
const parentOf = async (page, id) => (await get(page, id))?.path.at(-1)?.id ?? null;
const kids = async (page, id) =>
  (await call(page, "workspace.card.list", { parentId: id })).data.cards.map((c) => c.meta.id);
/** The whole tree as nested ids (titles for copies), read through the registry. */
const shape = async (page, id = "root") => {
  const out = [];
  for (const c of await kids(page, id)) out.push([c, await shape(page, c)]);
  return out;
};

/**
 * A fresh context with the seed stored, stage on S, `dock` docked, focus on the stage H1; `width`
 * is the viewport's (below 1024px the dock overlays the stage body).
 */
async function open(dock = D.id, width = 1280) {
  const opened = await openStage(browser, {
    seed: SEED,
    viewport: { width, height: 800 },
    consoleLog: log,
  });
  const { page } = opened;
  await waitStage(page, S.id);
  const r = await call(page, "ui.card.dock", { cardId: dock });
  if (r.isError) throw new Error(`dock: ${r.text}`);
  await page.locator(`${DOCK}[data-docked-card="${dock}"]`).waitFor({ timeout: 5000 });
  await frames(page, 4);
  await page.locator("main h1").focus();
  return opened;
}

const block = (id, dock, body, width) =>
  R.block(
    id,
    () => open(dock, width),
    ({ page }) => body(page),
  );

const classOf = (page, sel) =>
  page.evaluate((sel) => document.querySelector(sel)?.className ?? "", sel);
const hasRing = (cls, tone) => cls.split(/\s+/).includes(`ring-${tone}`);
/** The dock, the stage and whether keyboard focus is still on the stage H1. */
const steady = (page) =>
  page.evaluate(() => ({
    docked: document.querySelector("aside[data-docked-card]")?.getAttribute("data-docked-card"),
    stage: document.querySelector("main")?.getAttribute("data-chlorofil-card"),
    h1: document.activeElement === document.querySelector("main h1"),
  }));
const steadyOk = (s, dock = D.id) => s.docked === dock && s.stage === S.id && s.h1;
/** Whether the element's (or with `icon`, its parent's) `draggable` attribute is not "true". */
const notDraggable = (page, sel, icon = false) =>
  page.evaluate(
    ([sel, icon]) => {
      const el = document.querySelector(sel);
      const t = icon ? el?.parentElement : el;
      return !!t && t.getAttribute("draggable") !== "true";
    },
    [sel, icon],
  );

await block("K1", D.id, async (page) => {
  const o = await dragOver(page, stageTile(A.id), DOCK_BODY);
  const ring = hasRing(await classOf(page, DOCK), "primary");
  await dragEnd(page);
  const parent = await parentOf(page, A.id);
  const last = (await kids(page, D.id)).at(-1);
  const meta = (await get(page, A.id))?.meta;
  const footer = await page
    .locator(`${dockTile(A.id)} header`)
    .innerText()
    .catch(() => "");
  const s = await steady(page);
  R.record(
    "K1 a stage tile dropped on the docked card's body is its last child, drawn in the dock with its new number; accent ring on the dock during drag-over; dock, stage and focus unchanged",
    o.prevented &&
      o.dropEffect === "move" &&
      ring &&
      parent === D.id &&
      last === A.id &&
      footer.includes(meta?.number ?? "?") &&
      steadyOk(s),
    J({ o, ring, parent, last, number: meta?.number, footer, s }),
  );
});

await block("K2", D.id, async (page) => {
  const edge = await drag(page, stageTile(B.id), dockTile(D2.id), { xFrac: 0.1 });
  const afterEdge = await kids(page, D.id);
  const centre = await dragOver(page, stageTile(C.id), dockTile(D3.id));
  const ring = hasRing(await classOf(page, dockTile(D3.id)), "primary");
  await dragEnd(page);
  const cParent = await parentOf(page, C.id);
  const inside = await drag(page, dockTile(D3.id), dockTile(D1.id), { xFrac: 0.9 });
  const afterInside = await kids(page, D.id);
  const s = await steady(page);
  R.record(
    "K2 a docked child tile: left edge reorders before it (cross-parent), centre nests with the accent ring, right edge reorders inside the dock; dock, stage and focus unchanged",
    edge.prevented &&
      J(afterEdge) === J([D1.id, B.id, D2.id, D3.id, L.id]) &&
      centre.prevented &&
      ring &&
      cParent === D3.id &&
      inside.prevented &&
      J(afterInside) === J([D1.id, D3.id, B.id, D2.id, L.id]) &&
      steadyOk(s),
    J({ edge, afterEdge, centre, ring, cParent, inside, afterInside, s }),
  );
});

await block("K3", D.id, async (page) => {
  const centre = await dragOver(page, stageTile(A.id), PLACEHOLDER);
  const ring = hasRing(await classOf(page, PLACEHOLDER), "primary");
  const dockRing = hasRing(await classOf(page, DOCK), "primary");
  await dragEnd(page);
  const aLast = (await kids(page, D.id)).at(-1) === A.id;
  const edge = await drag(page, stageTile(C.id), PLACEHOLDER, { xFrac: 0.9 });
  const order = await kids(page, S.id);
  const before = J(await shape(page));
  const fromTile = await drag(page, PLACEHOLDER, STAGE_BODY);
  const fromFrame = await drag(page, DOCK, STAGE_BODY);
  const same = J(await shape(page)) === before;
  const attrs = {
    tile: await notDraggable(page, PLACEHOLDER),
    frame: await notDraggable(page, DOCK),
  };
  const s = await steady(page);
  R.record(
    "K3 placeholder: centre nests into the docked card (accent ring on the placeholder and the dock frame), right edge reorders after its slot; neither the placeholder nor the dock frame is draggable or starts a drag",
    centre.prevented &&
      ring &&
      dockRing &&
      aLast &&
      edge.prevented &&
      J(order) === J([D.id, C.id, B.id, T.id]) &&
      !fromTile.prevented &&
      !fromFrame.prevented &&
      same &&
      attrs.tile &&
      attrs.frame &&
      steadyOk(s),
    J({ centre, ring, dockRing, aLast, edge, order, fromTile, fromFrame, same, attrs, s }),
  );
});

await block("K4", D.id, async (page) => {
  const grid = await drag(page, dockTile(D2.id), STAGE_BODY);
  const d2 = await parentOf(page, D2.id);
  const d2Last = (await kids(page, S.id)).at(-1) === D2.id;
  const crumb = await dragOver(page, dockTile(D3.id), ROOT_CRUMB);
  const crumbRing = hasRing(await classOf(page, ROOT_CRUMB), "primary");
  await dragEnd(page);
  const d3 = await parentOf(page, D3.id);
  const trash = await dragOver(page, dockTile(D1.id), stageTile(T.id));
  const danger = hasRing(await classOf(page, stageTile(T.id)), "destructive");
  await dragEnd(page);
  const d1 = await parentOf(page, D1.id);
  const s = await steady(page);
  R.record(
    "K4 a dock child dragged out: onto the stage grid (last child of the stage card), onto the root crumb (top level, accent ring on the crumb), onto the trash tile (soft delete, destructive ring); dock, stage and focus unchanged",
    grid.prevented &&
      d2 === S.id &&
      d2Last &&
      crumb.prevented &&
      crumbRing &&
      d3 === "root" &&
      trash.prevented &&
      danger &&
      d1 === T.id &&
      steadyOk(s),
    J({ grid, d2, d2Last, crumb, crumbRing, d3, trash, danger, d1, s }),
  );
});

await block("K5", T.id, async (page) => {
  const alt = await dragOver(page, stageTile(B.id), DOCK_BODY, { alt: true });
  await dragEnd(page, { force: true });
  const bStays = (await parentOf(page, B.id)) === S.id;
  const o = await dragOver(page, stageTile(B.id), DOCK_BODY);
  const cls = await classOf(page, DOCK);
  const label = await page.evaluate(
    (sel) => document.querySelector(`${sel} [role="status"]`)?.textContent ?? "",
    DOCK,
  );
  await dragEnd(page);
  const b = await parentOf(page, B.id);
  const s = await steady(page);
  R.record(
    'K5 a docked trash\'s body soft-deletes: destructive ring (no accent ring) and "Drop to move to the trash" during drag-over; Alt shows no-drop and a forced drop does nothing; trash stays docked, stage and focus unchanged',
    !alt.prevented &&
      alt.dropEffect === "none" &&
      bStays &&
      o.prevented &&
      o.dropEffect === "move" &&
      hasRing(cls, "destructive") &&
      !hasRing(cls, "primary") &&
      label === "Drop to move to the trash" &&
      b === T.id &&
      steadyOk(s, T.id),
    J({ alt, bStays, o, cls, label, b, s }),
  );
});

await block("K5", T.id, async (page) => {
  const o = await dragOver(page, stageTile(B.id), PLACEHOLDER, { xFrac: 0.1 });
  const cls = await classOf(page, PLACEHOLDER);
  const label = await page.evaluate(
    (sel) => document.querySelector(`${sel} [role="status"]`)?.textContent ?? "",
    PLACEHOLDER,
  );
  await dragEnd(page);
  const b = await parentOf(page, B.id);
  const order = await kids(page, S.id);
  const s = await steady(page);
  R.record(
    'K5b a docked trash\'s placeholder soft-deletes on a drop at its edge (whole tile, no reorder): destructive ring, no accent ring, "Drop to move to the trash"; trash stays docked, stage and focus unchanged',
    o.prevented &&
      o.dropEffect === "move" &&
      hasRing(cls, "destructive") &&
      !hasRing(cls, "primary") &&
      label === "Drop to move to the trash" &&
      b === T.id &&
      J(order) === J([A.id, D.id, C.id, T.id]) &&
      steadyOk(s, T.id),
    J({ o, cls, label, b, order, s }),
  );
});

if (want("K6")) {
  await block("K6", N.id, async (page) => {
    const before = J(await shape(page));
    const o = await dragOver(page, stageTile(A.id), DOCK_BODY);
    const ring = hasRing(await classOf(page, DOCK), "primary");
    await dragEnd(page, { force: true });
    const same = J(await shape(page)) === before;
    const s = await steady(page);
    R.record(
      "K6a a docked note's body: no-drop (dropEffect none, no ring); a forced drop changes nothing",
      !o.prevented && o.dropEffect === "none" && !ring && same && steadyOk(s, N.id),
      J({ o, ring, same, s }),
    );
  });
  await block("K6", E.id, async (page) => {
    const before = J(await shape(page));
    const o = await drag(page, stageTile(C.id), DOCK_BODY, { force: true });
    const same = J(await shape(page)) === before;
    const s = await steady(page);
    R.record(
      "K6b a card dropped on its docked descendant's body: no-drop; a forced drop changes nothing",
      !o.prevented && o.dropEffect === "none" && same && steadyOk(s, E.id),
      J({ o, same, s }),
    );
  });
  await block("K6", D.id, async (page) => {
    const control = await dragOver(page, stageTile(B.id), dockIcon(D1a.id), { dstIcon: true });
    await dragEnd(page, { drop: false });
    const before = J(await shape(page));
    const desc = await drag(page, dockTile(D1.id), dockIcon(D1a.id), {
      dstIcon: true,
      force: true,
    });
    const self = await drag(page, dockTile(D1.id), dockTile(D1.id), { force: true });
    const locked = await drag(page, dockTile(L.id), STAGE_BODY, { force: true });
    const lockedTrash = await drag(page, dockTile(L.id), stageTile(T.id), { force: true });
    const same = J(await shape(page)) === before;
    const s = await steady(page);
    R.record(
      "K6c in the dock: a tile onto the centre of its own child container's icon (which takes another card) or onto itself, and a canMove:false tile onto the stage grid or the trash, all no-drop; forced drops change nothing",
      control.prevented &&
        [desc, self, locked, lockedTrash].every((r) => !r.prevented && r.dropEffect === "none") &&
        same &&
        steadyOk(s),
      J({ control, desc, self, locked, lockedTrash, same, s }),
    );
  });
  await block("K6", D.id, async (page) => {
    const before = J(await shape(page));
    const o = await drag(page, stageTile(A.id), `${DOCK} > header`, { force: true });
    const ring = hasRing(await classOf(page, DOCK), "primary");
    const same = J(await shape(page)) === before;
    const s = await steady(page);
    R.record(
      "K6d the dock's title bar is not a drop target: no-drop, no ring; a forced drop changes nothing",
      !o.prevented && o.dropEffect === "none" && !ring && same && steadyOk(s),
      J({ o, ring, same, s }),
    );
  });
}

await block("K7", D.id, async (page) => {
  const into = await drag(page, stageTile(B.id), DOCK_BODY, { alt: true });
  const dKids = await kids(page, D.id);
  const copyId = dKids.at(-1);
  const copy = await get(page, copyId);
  const bStays = (await parentOf(page, B.id)) === S.id;
  const out = await drag(page, dockTile(D2.id), STAGE_BODY, { alt: true });
  const sLast = (await kids(page, S.id)).at(-1);
  const outCopy = await get(page, sLast);
  const d2Stays = (await parentOf(page, D2.id)) === D.id;
  const s = await steady(page);
  R.record(
    "K7 Alt copies: a stage tile onto the dock body (dropEffect copy, original stays), a dock child onto the stage grid (original stays in the dock); dock, stage and focus unchanged",
    into.prevented &&
      into.dropEffect === "copy" &&
      dKids.length === 5 &&
      copyId !== B.id &&
      copy?.meta.type === "note" &&
      bStays &&
      out.prevented &&
      out.dropEffect === "copy" &&
      sLast !== D2.id &&
      outCopy?.meta.type === "note" &&
      d2Stays &&
      steadyOk(s),
    J({ into, dKids, copy: copy?.meta, bStays, out, outCopy: outCopy?.meta, d2Stays, s }),
  );
});

await block("K8", A1.id, async (page) => {
  const icon = `${stageTile(A.id)} button[data-chlorofil-card="${A1.id}"]`;
  const attr = await notDraggable(page, icon, true);
  const before = J(await shape(page));
  const o = await drag(page, icon, STAGE_BODY, { srcIcon: true });
  const same = J(await shape(page)) === before;
  const kept = await steady(page);
  await page.locator(icon).click();
  await frames(page, 4);
  const opened = await page.evaluate(() => ({
    docked: document.querySelector("aside[data-docked-card]")?.getAttribute("data-docked-card"),
    stage: document.querySelector("main")?.getAttribute("data-chlorofil-card"),
    inDock: !!document.activeElement?.closest("aside[data-docked-card]"),
  }));
  R.record(
    "K8 the docked card's icon in its parent's thumbnail: not draggable; a drag from it starts nothing (no move of it or of the parent tile); activating it moves focus into the dock, stage and dock unchanged",
    attr &&
      !o.prevented &&
      same &&
      steadyOk(kept, A1.id) &&
      opened.docked === A1.id &&
      opened.stage === S.id &&
      opened.inDock,
    J({ attr, o, same, kept, opened }),
  );
});

await block(
  "K9",
  D.id,
  async (page) => {
    const overlay = (await classOf(page, DOCK)).split(/\s+/).includes("absolute");
    const o = await dragOver(page, stageTile(B.id), DOCK_BODY);
    const ring = hasRing(await classOf(page, DOCK), "primary");
    await dragEnd(page);
    const last = (await kids(page, D.id)).at(-1);
    const s = await steady(page);
    R.record(
      "K9 at 900px (dock overlays the stage body): a stage tile dropped on the docked body is its last child, accent ring on the dock; dock, stage and focus unchanged",
      overlay && o.prevented && o.dropEffect === "move" && ring && last === B.id && steadyOk(s),
      J({ overlay, o, ring, last, s }),
    );
  },
  900,
);

const storedHeight = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:device");
    return raw === null ? null : (JSON.parse(raw).dockHeight ?? null);
  });
const storedBottomDock = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:workspace:e2e-ws");
    return raw === null ? null : (JSON.parse(raw).ui.bottomDockedCardId ?? null);
  });
const bottomFrame = (page) =>
  page.evaluate(() => {
    const aside = document.querySelector('aside[data-docked-card][data-dock-position="bottom"]');
    const handle = aside?.querySelector("[data-dock-resize]");
    const root = document.querySelector("[data-chlorofil-workspace]")?.getBoundingClientRect();
    const r = aside?.getBoundingClientRect();
    return {
      height: r ? Math.round(r.height) : null,
      width: r ? Math.round(r.width) : null,
      top: r ? Math.round(r.top) : null,
      left: r ? Math.round(r.left) : null,
      right: r ? Math.round(r.right) : null,
      rootHeight: root ? Math.round(root.height) : null,
      role: handle?.getAttribute("role") ?? null,
      label: handle?.getAttribute("aria-label") ?? null,
      orientation: handle?.getAttribute("aria-orientation") ?? null,
      now: handle ? Number(handle.getAttribute("aria-valuenow")) : null,
      min: handle ? Number(handle.getAttribute("aria-valuemin")) : null,
      max: handle ? Number(handle.getAttribute("aria-valuemax")) : null,
    };
  });
const storedSlots = async (page) => ({
  side: await storedDock(page),
  bottom: await storedBottomDock(page),
});
const slotsStoredAs = async (page, side, bottom) => {
  await until(async () => {
    const now = await storedSlots(page);
    return now.side === side && now.bottom === bottom;
  }, 4000);
  return storedSlots(page);
};
const heightStoredAs = async (page, want) => {
  await until(async () => (await storedHeight(page)) === want, 4000);
  return storedHeight(page);
};

await R.run("BD1", async () => {
  const { context, page } = await fresh({
    viewport: { width: 1280, height: 800 },
    query: "?dock=bottom",
  });
  const a = await create(page, "root", "Alpha B");
  await create(page, a, "Inner", "note", { text: "x" });
  await settle(page);
  const items = await menuItems(page, a);
  await page.locator(`main article[data-chlorofil-card="${a}"]`).click({ button: "right" });
  const menu = page.getByRole("menu");
  await menu.getByRole("menuitem", { name: "Dock to bottom", exact: true }).click();
  await settle(page);
  const bottom = page.locator(`aside[data-docked-card="${a}"][data-dock-position="bottom"]`);
  await bottom.waitFor({ state: "visible", timeout: 4000 });
  const cardsMeasure = await page.evaluate((id) => {
    const aside = document.querySelector(`aside[data-docked-card="${id}"]`);
    const nav = document.querySelector("#chlorofil-nav-panel");
    let row = nav?.parentElement ?? null;
    while (row && getComputedStyle(row).display === "contents") row = row.parentElement;
    const main = document.querySelector("main");
    const ar = aside?.getBoundingClientRect();
    const rr = row?.getBoundingClientRect();
    const mr = main?.getBoundingClientRect();
    return {
      pos: aside?.getAttribute("data-dock-position"),
      h2: aside?.querySelector("h2")?.textContent?.trim(),
      undockCount: aside?.querySelectorAll('button[aria-label="Undock"]').length ?? 0,
      zoomOutCount: aside?.querySelectorAll('button[aria-label="Zoom out"]').length ?? 0,
      belowStage: !!ar && !!mr && ar.top >= mr.bottom - 2,
      underPanel: !!ar && !!rr && Math.abs(ar.left - rr.left) <= 2,
      fullWidth: !!ar && !!rr && Math.abs(ar.right - rr.right) <= 2,
    };
  }, a);
  const dockedItems = await menuItems(page, a);
  const placeholder = await page
    .locator(`main article[data-chlorofil-card="${a}"][data-docked-tile]`)
    .count();
  await call(page, "ui.layout.set", { layout: "classic" });
  await settle(page);
  const classicMeasure = await page.evaluate((id) => {
    const aside = document.querySelector(`aside[data-docked-card="${id}"]`);
    const nav = document.querySelector("#chlorofil-nav-panel");
    const main = document.querySelector("main");
    const ar = aside?.getBoundingClientRect();
    const nr = nav?.getBoundingClientRect();
    const mr = main?.getBoundingClientRect();
    return {
      besideNav: !!ar && !!nr && ar.left >= nr.right - 2,
      belowStage: !!ar && !!mr && ar.top >= mr.bottom - 2,
      stageWidth: !!ar && !!mr && Math.abs(ar.width - mr.width) <= 2,
    };
  }, a);
  await call(page, "ui.layout.set", { layout: "cards" });
  await page.setViewportSize({ width: 900, height: 700 });
  await settle(page);
  const narrow = await page.evaluate((id) => {
    const aside = document.querySelector(`aside[data-docked-card="${id}"]`);
    const main = document.querySelector("main");
    const ar = aside?.getBoundingClientRect();
    const mr = main?.getBoundingClientRect();
    const cls = (aside?.className ?? "").split(/\s+/);
    return {
      notOverlay: !cls.includes("absolute"),
      belowStage: !!ar && !!mr && ar.top >= mr.bottom - 2,
    };
  }, a);
  R.record(
    "BD1 ?dock=bottom adds Dock to bottom menu, bottom slot shows card with data-dock-position=bottom full-width in cards, under stage in classic, never an overlay at 900px, and updates menu/placeholder",
    items.includes("Dock to side") &&
      items.includes("Dock to bottom") &&
      cardsMeasure.pos === "bottom" &&
      cardsMeasure.h2 === "Alpha B" &&
      cardsMeasure.undockCount === 1 &&
      cardsMeasure.zoomOutCount === 0 &&
      cardsMeasure.belowStage &&
      cardsMeasure.underPanel &&
      cardsMeasure.fullWidth &&
      dockedItems.includes("Show in dock") &&
      dockedItems.includes("Undock") &&
      placeholder === 1 &&
      classicMeasure.besideNav &&
      classicMeasure.belowStage &&
      classicMeasure.stageWidth &&
      narrow.notOverlay &&
      narrow.belowStage,
    J({ items, cardsMeasure, dockedItems, placeholder, classicMeasure, narrow }),
  );
  await context.close();
});

await R.run("BD2", async () => {
  const { context, page } = await fresh({
    viewport: { width: 1400, height: 900 },
    query: "?dock=bottom",
  });
  const c = await create(page, "root", "Height dock");
  await call(page, "ui.card.dock", { cardId: c, position: "bottom" });
  await settle(page);
  const initial = await bottomFrame(page);
  const handleSel = 'aside[data-dock-position="bottom"] [data-dock-resize]';
  await page.locator(handleSel).focus();
  await page.keyboard.press("ArrowUp");
  const up = await heightStoredAs(page, 296);
  await page.keyboard.press("Shift+ArrowUp");
  const shiftUp = await heightStoredAs(page, 360);
  await page.keyboard.press("ArrowDown");
  const down = await heightStoredAs(page, 344);
  await page.keyboard.press("End");
  const end = await heightStoredAs(page, 480);
  await page.keyboard.press("Home");
  const home = await heightStoredAs(page, 200);
  const listed = await call(page, "workspace.history.list", {});
  const history = listed.data?.entries ?? [];
  const box = await page.locator(handleSel).boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 30, { steps: 5 });
  await page.mouse.move(x, y - 60, { steps: 5 });
  const during = { frame: (await bottomFrame(page)).height, stored: await storedHeight(page) };
  await page.mouse.up();
  const stored = await heightStoredAs(page, 260);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await registryReady(page);
  await page
    .locator('aside[data-dock-position="bottom"]')
    .waitFor({ state: "visible", timeout: 5000 });
  const reloaded = await bottomFrame(page);
  await page.locator(handleSel).dblclick();
  const reset = await heightStoredAs(page, 280);
  const refused = await call(page, "ui.dock.setHeight", { height: 50 });
  await call(page, "ui.dock.setHeight", { height: 480 });
  await page.setViewportSize({ width: 1200, height: 700 });
  await settle(page);
  const capped = await bottomFrame(page);
  R.record(
    "BD2 bottom dock starts at 280px with a top-edge horizontal separator (200-480), keyboard/drag/dblclick/reload persist ui.dockHeight without history, rejects out-of-range height, and caps to half the page",
    near(initial.height, 280) &&
      initial.role === "separator" &&
      initial.label === "Resize dock" &&
      initial.orientation === "horizontal" &&
      initial.now === 280 &&
      initial.min === 200 &&
      initial.max === 480 &&
      up === 296 &&
      shiftUp === 360 &&
      down === 344 &&
      end === 480 &&
      home === 200 &&
      !listed.isError &&
      history.some((e) => e.tool === "workspace.card.create") &&
      !history.some((e) => e.tool === "ui.dock.setHeight") &&
      near(during.frame, 260) &&
      during.stored === 200 &&
      stored === 260 &&
      near(reloaded.height, 260) &&
      reloaded.now === 260 &&
      reset === 280 &&
      refused.isError &&
      capped.height <= Math.ceil(capped.rootHeight / 2) + 1 &&
      capped.height < 480,
    J({ initial, up, shiftUp, down, end, home, during, stored, reloaded, reset, capped }),
  );
  await context.close();
});

await R.run("BD3", async () => {
  const tiles = encodeURIComponent(
    JSON.stringify({
      resize: { menu: true, handle: true },
      scope: { docked: false },
      presets: [{ label: "Wide", cols: 2, rows: 1 }],
    }),
  );
  const { context, page } = await fresh({
    viewport: { width: 1400, height: 900 },
    query: `?dock=bottom&tiles=${tiles}`,
  });
  const s = await create(page, "root", "Stage");
  const d1 = await create(page, s, "Bottom C");
  const d1a = await create(page, d1, "Inside C", "note", { text: "in" });
  const d2 = await create(page, "root", "Side C");
  await focus(page, s);
  await call(page, "ui.card.dock", { cardId: d1, position: "bottom" });
  await call(page, "ui.card.dock", { cardId: d2, position: "side" });
  await settle(page);
  const bothCount = await page.locator("aside[data-docked-card]").count();
  await page
    .locator(`aside[data-dock-position="bottom"] article[data-chlorofil-card="${d1a}"]`)
    .click({ button: "right" });
  const menu = page.getByRole("menu");
  await menu.waitFor({ state: "visible", timeout: 3000 });
  const innerMenu = (await menu.getByRole("menuitem").allInnerTexts()).map((n) =>
    n.split("\n")[0].trim(),
  );
  await page.keyboard.press("Escape");
  await menu.waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  await page
    .locator(`main article[data-chlorofil-card="${d1}"]`)
    .getByRole("button", { name: "Show in dock", exact: true })
    .click();
  await settle(page);
  const focusedBottom = await page.evaluate(() =>
    document.activeElement?.closest("[data-docked-card]")?.getAttribute("data-dock-position"),
  );
  await call(page, "ui.card.dock", { cardId: d1a, position: "side" });
  await settle(page);
  const innerPlaceholder = await page
    .locator(
      `aside[data-dock-position="bottom"] article[data-chlorofil-card="${d1a}"][data-docked-tile]`,
    )
    .count();
  await call(page, "ui.card.dock", { cardId: d1, position: "side" });
  await settle(page);
  const movedSlot = await slotsStoredAs(page, d1, null);
  await call(page, "ui.card.undock", { cardId: d1a });
  await call(page, "ui.card.dock", { cardId: d1, position: "bottom" });
  await call(page, "ui.card.dock", { cardId: d2, position: "side" });
  await settle(page);
  await call(page, "ui.card.undock", {});
  await settle(page);
  const afterFirstUndock = await slotsStoredAs(page, null, d1);
  await call(page, "ui.card.undock", {});
  await settle(page);
  const afterSecondUndock = {
    ...(await slotsStoredAs(page, null, null)),
    focusedTile: await page.evaluate(() =>
      document.activeElement?.getAttribute("data-chlorofil-card"),
    ),
  };
  await page.evaluate(() => window.__chlorofil.assistant.useStub([]));
  const opened = await call(page, "ui.assistant.open", {});
  await settle(page);
  await call(page, "ui.card.dock", { cardId: opened.data?.id, position: "bottom" });
  await page
    .locator(`aside[data-dock-position="bottom"] ${ASIDE}`)
    .waitFor({ state: "visible", timeout: 10000 });
  await page.locator("main h1").focus();
  await focus(page, opened.data?.id);
  const astBottom = await until(
    async () =>
      page.evaluate(() => {
        const el = document.activeElement;
        return (
          el?.hasAttribute("data-dock-focus") &&
          el.closest("[data-docked-card]")?.getAttribute("data-dock-position") === "bottom"
        );
      }),
    4000,
  );
  R.record(
    "BD3 side + bottom open simultaneously, disables Size in bottom dock when scope.docked=false, renders placeholder for child docked to side, moves across slots, undocks side before bottom and focuses restored tile, and targets bottom assistant focus",
    bothCount === 2 &&
      !innerMenu.includes("Size") &&
      focusedBottom === "bottom" &&
      innerPlaceholder === 1 &&
      movedSlot.side === d1 &&
      movedSlot.bottom === null &&
      afterFirstUndock.side === null &&
      afterFirstUndock.bottom === d1 &&
      afterSecondUndock.side === null &&
      afterSecondUndock.bottom === null &&
      afterSecondUndock.focusedTile === d1 &&
      astBottom === true,
    J({
      bothCount,
      innerMenu,
      focusedBottom,
      innerPlaceholder,
      movedSlot,
      afterFirstUndock,
      afterSecondUndock,
      astBottom,
    }),
  );
  await context.close();
});

await R.run("BD4", async () => {
  const { context, page } = await fresh({
    viewport: { width: 1400, height: 900 },
    query: "?dock=bottom",
  });
  const s = await create(page, "root", "Stage");
  const a = await create(page, s, "Tile A", "note", { text: "a" });
  const b = await create(page, s, "Tile B", "note", { text: "b" });
  const d = await create(page, s, "Dock D");
  const d1 = await create(page, d, "Child D1", "note", { text: "d1" });
  await focus(page, s);
  await call(page, "ui.card.dock", { cardId: d, position: "bottom" });
  await settle(page);
  const bottomAside = 'aside[data-docked-card][data-dock-position="bottom"]';
  const bottomBody = `${bottomAside} > div.relative > div.bg-chlorofil-desktop`;
  const stageBodySel = "main > div.relative > div.bg-chlorofil-desktop";
  const tileInStage = (id) => `main article[data-chlorofil-card="${id}"]`;
  const tileInBottom = (id) => `${bottomAside} article[data-chlorofil-card="${id}"]`;
  await page.locator("main h1").focus();
  const oInto = await dragOver(page, tileInStage(b), bottomBody);
  const ringInto = hasRing(await classOf(page, bottomAside), "primary");
  await dragEnd(page);
  const oOut = await drag(page, tileInBottom(d1), stageBodySel);
  const oPlaceholder = await drag(page, tileInStage(a), `${tileInStage(d)}[data-docked-tile]`);
  const notSrc = await page.evaluate(
    (sel) => document.querySelector(sel)?.getAttribute("draggable") !== "true",
    `${tileInStage(d)}[data-docked-tile]`,
  );
  const dKids = (await call(page, "workspace.card.list", { parentId: d })).data.cards.map(
    (c) => c.meta.id,
  );
  const sKids = (await call(page, "workspace.card.list", { parentId: s })).data.cards.map(
    (c) => c.meta.id,
  );
  R.record(
    "BD4 drag and drop works into the bottom dock body (with accent ring), onto its stage placeholder (non-draggable), and out of the bottom dock onto the stage",
    oInto.prevented &&
      oInto.dropEffect === "move" &&
      ringInto &&
      oOut.prevented &&
      oPlaceholder.prevented &&
      notSrc &&
      dKids.includes(b) &&
      dKids.includes(a) &&
      sKids.includes(d1),
    J({ oInto, ringInto, oOut, oPlaceholder, notSrc, dKids, sKids }),
  );
  await context.close();
});

await R.run("BD5", async () => {
  const { context, page } = await fresh({
    viewport: { width: 1400, height: 900 },
    query: "?dock=bottom",
  });
  const s = await create(page, "root", "Stage");
  const x = await create(page, s, "Tab X", "note", { text: "x" });
  const y = await create(page, s, "Tab Y", "note", { text: "y" });
  await focus(page, s);
  await call(page, "ui.card.dock", { cardId: x, position: "bottom" });
  await call(page, "ui.card.dock", { cardId: y, position: "bottom" });
  await settle(page);
  const bottomAside = 'aside[data-docked-card][data-dock-position="bottom"]';
  const shownOf = () =>
    page.evaluate(
      (sel) => document.querySelector(sel)?.getAttribute("data-docked-card") ?? null,
      bottomAside,
    );
  const placeholders = () =>
    page.evaluate(
      (ids) =>
        ids.map(
          (id) =>
            !!document.querySelector(`main article[data-chlorofil-card="${id}"][data-docked-tile]`),
        ),
      [x, y],
    );
  const two = { shown: await shownOf(), tiles: await placeholders() };
  await call(page, "ui.dock.activate", { cardId: x });
  await until(async () => (await shownOf()) === x, 4000);
  const activated = { shown: await shownOf(), tiles: await placeholders() };
  await call(page, "ui.card.undock", { cardId: x, position: "bottom" });
  await until(async () => (await shownOf()) === y, 4000);
  const closed = { shown: await shownOf(), tiles: await placeholders() };
  R.record(
    "BD5 two cards docked in the bottom slot: the frame names the active one, both stage tiles are placeholders, ui.dock.activate switches the shown card, undocking it shows the other and frees its tile (decision 247)",
    two.shown === y &&
      two.tiles.every(Boolean) &&
      activated.shown === x &&
      activated.tiles.every(Boolean) &&
      closed.shown === y &&
      closed.tiles[0] === false &&
      closed.tiles[1] === true,
    J({ two, activated, closed }),
  );
  await context.close();
});

/** `?dock=` with the placeholder tiles off. */
const noPlaceholder = (more = {}) =>
  `?dock=${encodeURIComponent(J({ placeholder: false, ...more }))}`;
/** The ids of the cards with a tile (or a placeholder) under `root`, in tree order. */
const tilesIn = (page, root = "main") =>
  page
    .locator(`${root} article[data-chlorofil-card]`)
    .evaluateAll((els) => els.map((el) => el.getAttribute("data-chlorofil-card")));
const ALL_DOCKED = "All cards here are docked.";

await R.run("H1", async () => {
  const { context, page } = await fresh({ query: noPlaceholder() });
  const p = await create(page, "root", "Folder P");
  const a = await create(page, p, "Ann");
  const b = await create(page, p, "Bo");
  await focus(page, p);
  await settle(page);
  const before = await tilesIn(page);
  await page.locator(`main article[data-chlorofil-card="${a}"]`).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Dock to side" }).click();
  const gone = await until(async () => J(await tilesIn(page)) === J([b]));
  const inDock = await until(async () => (await active(page)).inDock);
  await call(page, "ui.panel.toggle", { open: true });
  await call(page, "ui.tree.setExpanded", { cardId: p, expanded: true });
  const row = page.locator(`[role="tree"] [data-tree-id="${a}"]`);
  const tree = await until(async () => (await row.count()) === 1);
  R.record(
    "H1a dock.placeholder off: docking a card from its menu takes its tile off the stage, the other tile stays; focus goes into the dock; the Cards tree still lists it (decision 322)",
    J(before) === J([a, b]) &&
      gone === true &&
      (await docked(page)) === a &&
      inDock === true &&
      tree === true,
    J({ before, tiles: await tilesIn(page), inDock, tree }),
  );
  await call(page, "ui.card.dock", { cardId: b });
  const note = page.locator("main").getByText(ALL_DOCKED);
  const noted = await until(async () => (await note.count()) === 1);
  const none = await tilesIn(page);
  await call(page, "ui.card.undock", { cardId: a });
  const back = await until(async () => J(await tilesIn(page)) === J([a]));
  const focused = await until(async () => (await active(page)).tile === a);
  R.record(
    "H1b with every card docked the stage says so instead of staying blank; Undock brings the tile back in place, focused",
    noted === true &&
      none.length === 0 &&
      back === true &&
      focused === true &&
      (await note.count()) === 0,
    J({ noted, none, tiles: await tilesIn(page), active: await active(page) }),
  );
  await context.close();
});

await R.run("H2", async () => {
  const { context, page } = await fresh({
    viewport: { width: 1600, height: 900 },
    query: noPlaceholder({ bottom: true }),
  });
  const p = await create(page, "root", "Board", "container", { layout: "canvas" });
  const a = await create(page, p, "Ann");
  const b = await create(page, p, "Bo");
  await focus(page, p);
  await settle(page);
  const cells = () =>
    page
      .locator("main [data-canvas-item]")
      .evaluateAll((els) =>
        els.map((el) =>
          ["data-canvas-item", "data-canvas-x", "data-canvas-y"].map((k) => el.getAttribute(k)),
        ),
      );
  const before = await cells();
  await call(page, "ui.card.dock", { cardId: a });
  const alone = await until(async () => (await cells()).length === 1);
  const during = await cells();
  await call(page, "ui.card.undock", { cardId: a });
  await until(async () => (await cells()).length === 2);
  const after = await cells();
  R.record(
    "H2 on a canvas the docked card's tile goes too, the other keeps its cell, and Undock puts it back at its own",
    before.length === 2 &&
      alone === true &&
      J(during) === J(before.filter(([id]) => id === b)) &&
      J(after) === J(before),
    J({ before, during, after }),
  );
  const d = await create(page, "root", "Holder");
  const k = await create(page, d, "Kid");
  const m = await create(page, d, "Mate");
  await call(page, "ui.card.dock", { cardId: d });
  const SIDE = 'aside[data-dock-position="side"]';
  await until(async () => (await tilesIn(page, SIDE)).length === 2);
  const held = await tilesIn(page, SIDE);
  await call(page, "ui.card.dock", { cardId: k, position: "bottom" });
  const left = await until(async () => J(await tilesIn(page, SIDE)) === J([m]));
  R.record(
    "H2b a docked container's own grid leaves out a child docked in the other slot",
    J(held) === J([k, m]) && left === true,
    J({ held, now: await tilesIn(page, SIDE) }),
  );
  await context.close();
});

consoleCheck(R, log);
await browser.close();
R.finish();
