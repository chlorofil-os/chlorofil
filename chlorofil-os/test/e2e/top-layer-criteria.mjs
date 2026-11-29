/**
 * The native top layer and tile anatomy (plan decisions 181, 184), in each shell (`react` at `/`,
 * `wc` at test/e2e/fixtures/host/elements.html): C1 one bar per tile (title editable in it, no footer,
 * the rollup count in it, the body ≥ 40px taller than the 232px of the two-bar tile: 318 inner −
 * 49 header − 37 footer), C2 menus in the top layer (anchored under the opener, flipped above near
 * the viewport's bottom, an exit copy that fades out and is gone on a fast reopen; a context menu
 * at the pointer), C3 dialogs on native `<dialog>` opened modal (Escape, focus return, exit copy),
 * C4 zoom as a view transition (shared `chlorofil-zoom` element; the keyframe fallback without
 * `startViewTransition`; none under reduced motion; focus, history and announcements unchanged).
 * C5 the calendar: the opening month and today are both local.
 *
 * Runs on the dev server. Tool calls go through the page's registry (`window.__chlorofil.registry`,
 * or the element's `commands`). The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else
 * `react` and `wc`.
 * Usage: npm run test:e2e -- top-layer-criteria   (env: ONLY=react,wc,react-fallback,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  settleAnimations,
  sleep,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("top-layer-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
/** The body of a `regular` tile with a header and a footer. */
const OLD_BODY = 232;

const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__fxtl`): either shell's registry, queries through shadow roots, and a
 * recorder of view transitions (calls and the pseudo-elements their animations target).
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
  const vt = { calls: 0, pseudo: [] };
  const record = (owner) => {
    const animations =
      owner instanceof Element ? owner.getAnimations({ subtree: true }) : document.getAnimations();
    vt.pseudo.push(...animations.map((a) => a.effect?.pseudoElement).filter(Boolean));
    vt.duration = animations
      .find((a) => a.effect?.pseudoElement?.includes("chlorofil-zoom"))
      ?.effect.getTiming().duration;
  };
  for (const proto of [Document.prototype, Element.prototype]) {
    const start = proto.startViewTransition;
    if (typeof start !== "function") continue;
    proto.startViewTransition = function (...args) {
      vt.calls += 1;
      const t = start.apply(this, args);
      t.ready.then(() => setTimeout(() => record(this), 0)).catch((e) => (vt.error = String(e)));
      return t;
    };
  }
  window.__fxtl = { registry, all, active, vt };
};

/** Removes `startViewTransition` (document and element), the fallback case. */
const NO_VIEW_TRANSITIONS = () => {
  delete Document.prototype.startViewTransition;
  delete Element.prototype.startViewTransition;
};

const call = registryCall({ registry: "window.__fxtl.registry()" });

async function create(page, parentId, type, extra = {}) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.data.id;
}

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await until(async () => (await stageOf(page)) === id);
  await frames(page, 3);
}

let pageN = 0;

/** A fresh context on `kind` with empty storage; `init` adds init scripts. */
async function openShell(kind, extra = {}) {
  const { init = [], ...contextOptions } = extra;
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    ...contextOptions,
  });
  await context.addInitScript(() => {
    if (window.name === "__fxtl_cleared__") return;
    localStorage.clear();
    window.name = "__fxtl_cleared__";
  });
  for (const script of init) await context.addInitScript(script);
  await context.addInitScript(PAGE_HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}${++pageN}] `);
  await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fxtl?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
  return { context, page };
}

/** Root's children: "Folder" (three containers under it) and eleven more, so a third row exists. */
async function seed(page) {
  const F = await create(page, "root", "container", { title: "Folder" });
  const kids = [];
  for (const title of ["Alpha", "Beta", "Gamma"])
    kids.push(await create(page, F, "container", { title }));
  const more = [];
  for (let i = 1; i <= 11; i++)
    more.push(await create(page, "root", "container", { title: `Card ${i}` }));
  return { F, kids, more };
}

/** Parks the pointer on the stage, away from the left edge (its hover peeks the panel). */
const park = (page) => page.mouse.move(700, 120);

const tileSel = (id) => `article[data-chlorofil-card="${id}"]`;
const menuButton = (page, id) =>
  page
    .locator(`${tileSel(id)} [role="group"]`)
    .first()
    .getByRole("button", { name: "Card actions" });

/** C1: the tile of F (one bar), its body, and renaming in the bar. */
async function anatomyCheck(tag, page, t) {
  await focus(page, "root");
  await page.evaluate(() => window.__fxtl.active()?.blur());
  await page
    .locator(`${tileSel(t.F)} header [data-tile-title] button`)
    .first()
    .waitFor({ timeout: 3000 });
  const shape = await page.evaluate((sel) => {
    const tile = window.__fxtl.all(sel)[0];
    const bar = tile?.querySelector(":scope > header");
    const body = bar?.nextElementSibling;
    const title = bar?.querySelector("[data-tile-title]");
    const count = bar?.querySelector("[data-tile-count]");
    return {
      footers: tile?.querySelectorAll("footer").length ?? null,
      bars: tile?.querySelectorAll("header").length ?? null,
      titleButton: title?.querySelector("button")?.textContent ?? null,
      count: count?.getAttribute("title") ?? null,
      countText: count?.textContent ?? null,
      body: body ? Math.round(body.getBoundingClientRect().height) : null,
      labelledBy: tile?.getAttribute("aria-labelledby"),
    };
  }, tileSel(t.F));
  const title = page.locator(`${tileSel(t.F)} header [data-tile-title] button`).first();
  await title.click();
  const input = page.locator(`${tileSel(t.F)} header [data-tile-title] input`).first();
  const editing = await until(() => input.isVisible(), 2000);
  if (editing) {
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Folder renamed");
    await page.keyboard.press("Enter");
  }
  const renamed = await until(async () => {
    const text = await title.textContent().catch(() => null);
    return text === "Folder renamed" ? text : null;
  }, 3000);
  R.record(
    `${tag} C1a a tile has one bar: no footer element, the title edited in the header, the rollup count ("3 cards") in the header, the body ≥ ${OLD_BODY + 40}px (≥ 40px taller than before)`,
    shape.footers === 0 &&
      shape.bars === 1 &&
      shape.titleButton === "Folder" &&
      shape.count === "3 cards" &&
      /^3/.test(shape.countText ?? "") &&
      shape.body >= OLD_BODY + 40 &&
      !!editing &&
      !!renamed,
    J({ ...shape, editing, renamed }),
  );

  await call(page, "ui.card.dock", { cardId: t.more[0] });
  const docked = await until(() =>
    page.evaluate((sel) => {
      const tile = window.__fxtl.all(sel).find((e) => e.hasAttribute("data-docked-tile"));
      if (!tile) return null;
      return {
        footers: tile.querySelectorAll("footer").length,
        title: tile.querySelector("header [data-tile-title]")?.textContent ?? null,
      };
    }, tileSel(t.more[0])),
  );
  await call(page, "ui.card.undock", {});
  R.record(
    `${tag} C1b the docked card's placeholder tile follows: its title in the one bar, no footer`,
    !!docked && docked.footers === 0 && docked.title === "Card 1",
    J(docked),
  );
}

/** The open menu's geometry against its opener, and whether it is in the top layer. */
const menuGeometry = (page, id) =>
  page.evaluate((sel) => {
    const menu = window.__fxtl.all('[role="menu"]:not([hidden])')[0];
    const tile = window.__fxtl.all(sel)[0];
    const opener = [...tile.querySelectorAll('[role="group"] button')].find(
      (b) => b.getAttribute("aria-label") === "Card actions",
    );
    if (!menu || !opener) return null;
    const m = menu.getBoundingClientRect();
    const o = opener.getBoundingClientRect();
    return {
      popoverOpen: menu.matches(":popover-open"),
      top: Math.round(m.top),
      bottom: Math.round(m.bottom),
      right: Math.round(m.right),
      height: Math.round(m.height),
      openerTop: Math.round(o.top),
      openerBottom: Math.round(o.bottom),
      openerRight: Math.round(o.right),
      innerHeight,
    };
  }, `article[data-chlorofil-card="${id}"]`);

/** C2: the card menu of tiles F (room below) and the last tile (near the bottom). */
async function menuCheck(tag, page, t) {
  await focus(page, "root");
  await park(page);
  await menuButton(page, t.F).click();
  await page.getByRole("menu").first().waitFor({ timeout: 3000 });
  await sleep(250);
  const below = await menuGeometry(page, t.F);
  await page.keyboard.press("Escape");
  const exit = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const copy = window.__fxtl.all("[data-exit-copy]")[0];
        const menus = window.__fxtl.all('[role="menu"]:not([hidden])').length;
        if (!copy) {
          resolve({ copy: false, menus });
          return;
        }
        const first = Number(getComputedStyle(copy).opacity);
        const topLayer = copy.matches(":popover-open");
        let n = 0;
        let min = first;
        const step = () => {
          if (copy.isConnected) min = Math.min(min, Number(getComputedStyle(copy).opacity));
          if (++n < 6) requestAnimationFrame(step);
          else
            resolve({
              copy: true,
              menus,
              topLayer,
              hidden: copy.getAttribute("aria-hidden"),
              roles: copy.querySelectorAll("[role]").length,
              first,
              min,
            });
        };
        requestAnimationFrame(step);
      }),
  );
  await sleep(400);
  const left = await page.evaluate(() => window.__fxtl.all("[data-exit-copy]").length);
  R.record(
    `${tag} C2a an open menu is in the top layer (:popover-open) and sits under its opener (4px below, end-aligned); on close the menu is gone at once and a non-interactive copy fades out in the top layer, then is removed`,
    !!below &&
      below.popoverOpen &&
      below.top >= below.openerBottom &&
      below.top <= below.openerBottom + 6 &&
      Math.abs(below.right - below.openerRight) <= 1 &&
      exit.copy &&
      exit.menus === 0 &&
      exit.topLayer &&
      exit.hidden === "true" &&
      exit.roles === 0 &&
      exit.min < 1 &&
      left === 0,
    J({ below, exit, left }),
  );

  await menuButton(page, t.F).click();
  await page.getByRole("menu").first().waitFor({ timeout: 3000 });
  await page.keyboard.press("Escape");
  await menuButton(page, t.F).click();
  const reopen = await page.evaluate(() => ({
    menus: window.__fxtl.all('[role="menu"]:not([hidden])').length,
    copies: window.__fxtl.all("[data-exit-copy]").length,
  }));
  await page.keyboard.press("Escape");
  R.record(
    `${tag} C2b a fast reopen shows one menu and no exit copy beside it`,
    reopen.menus === 1 && reopen.copies === 0,
    J(reopen),
  );

  const last = t.more.at(-1);
  await page.locator(tileSel(last)).scrollIntoViewIfNeeded();
  await page.evaluate((sel) => {
    const tile = window.__fxtl.all(sel)[0];
    const scrolls = (e) =>
      /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1;
    let el = tile;
    while (el && !scrolls(el)) el = el.parentElement ?? el.getRootNode()?.host ?? null;
    if (!el) return;
    const bar = tile.querySelector(":scope > header").getBoundingClientRect();
    el.scrollTop += bar.bottom - (innerHeight - 40);
  }, tileSel(last));
  await park(page);
  await sleep(200);
  await menuButton(page, last).click();
  await page.getByRole("menu").first().waitFor({ timeout: 3000 });
  await sleep(250);
  const near = await menuGeometry(page, last);
  await page.keyboard.press("Escape");
  const room = near ? near.innerHeight - near.openerBottom : null;
  R.record(
    `${tag} C2c near the viewport's bottom (less room below than the menu's height) the menu flips above its opener`,
    !!near &&
      !!below &&
      room < below.height + 8 &&
      near.popoverOpen &&
      near.bottom <= near.openerTop &&
      near.bottom >= near.openerTop - 6,
    J({ near, room, menuHeight: below?.height }),
  );

  await focus(page, "root");
  await park(page);
  const box = await page.locator(tileSel(t.more[1])).boundingBox();
  const at = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2 + 30) };
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.getByRole("menu").first().waitFor({ timeout: 3000 });
  await sleep(250);
  const ctx = await page.evaluate(() => {
    const menu = window.__fxtl.all('[role="menu"]:not([hidden])')[0];
    const r = menu.getBoundingClientRect();
    return {
      popoverOpen: menu.matches(":popover-open"),
      left: Math.round(r.left),
      top: Math.round(r.top),
      height: Math.round(r.height),
      innerHeight,
    };
  });
  await page.keyboard.press("Escape");
  const flippedY = ctx.top === Math.max(8, at.y - ctx.height);
  R.record(
    `${tag} C2d a context menu opens at the pointer (its corner at the right-click point, flipped up only where it would cross the viewport's bottom)`,
    ctx.popoverOpen &&
      Math.abs(ctx.left - at.x) <= 1 &&
      (Math.abs(ctx.top - at.y) <= 1 || flippedY),
    J({ at, ctx }),
  );
}

/**
 * C3: the root's Settings dialog (the shortcut sheet is a card, decision 204): native modal,
 * Escape closes it, focus returns to the opener in both shells, exit copy.
 */
async function dialogCheck(tag, page) {
  await focus(page, "root");
  const opener = page.locator("main header").getByRole("button", { name: "Card actions" }).first();
  await opener.focus();
  await page.evaluate(
    () => void window.__fxtl.registry().callTool("ui.settings.open", { cardId: "root" }, "ui"),
  );
  const shown = await until(() =>
    page.evaluate(() => {
      const d = window.__fxtl.all("dialog[open]")[0];
      if (!d) return null;
      return {
        tag: d.tagName,
        modal: d.matches(":modal"),
        focusInside: d.contains(window.__fxtl.active()),
        backdrop: getComputedStyle(d, "::backdrop").backgroundColor,
      };
    }),
  );
  await page.keyboard.press("Escape");
  const after = await page.evaluate(
    () =>
      new Promise((resolve) => {
        let n = 0;
        const step = () => {
          const open = window.__fxtl.all("dialog[open]").length;
          if (open === 0 || ++n > 20) {
            resolve({
              open,
              copy: window.__fxtl.all("[data-exit-copy]").length,
              focus: window.__fxtl.active()?.getAttribute("aria-label") ?? null,
            });
          } else requestAnimationFrame(step);
        };
        step();
      }),
  );
  const stage = await stageOf(page);
  await sleep(400);
  const later = await page.evaluate(() => window.__fxtl.all("[data-exit-copy]").length);
  R.record(
    `${tag} C3 dialogs are <dialog open> opened modal (:modal, ::backdrop); Escape closes it (consumed: the stage does not zoom out) and focus returns to the opener; an exit copy fades out, then is removed`,
    !!shown &&
      shown.tag === "DIALOG" &&
      shown.modal &&
      shown.focusInside &&
      shown.backdrop !== "rgba(0, 0, 0, 0)" &&
      after.open === 0 &&
      after.copy === 1 &&
      after.focus === "Card actions" &&
      stage === "root" &&
      later === 0,
    J({ shown, after, stage, later }),
  );
}

/** The live region's text (either shell). */
const liveText = (page) =>
  page.evaluate(() =>
    window.__fxtl
      .all('[aria-live="polite"]')
      .map((e) => e.textContent)
      .join(" | "),
  );

/** Clicks Open on tile `id` and returns what the zoom did. */
async function zoomInto(page, id) {
  await park(page);
  await page.evaluate(() => {
    window.__fxtl.vt.calls = 0;
    window.__fxtl.vt.pseudo = [];
    window.__fxtl.vt.error = null;
    window.__fxtl.anim = [];
    const seen = window.__fxtl.anim;
    let n = 0;
    const step = () => {
      for (const body of window.__fxtl.all("main > div > div")) {
        for (const a of body.getAnimations()) if (a.animationName) seen.push(a.animationName);
      }
      if (++n < 30) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  await page
    .locator(`${tileSel(id)} [role="group"]`)
    .first()
    .getByRole("button", { name: "Open", exact: true })
    .click();
  await until(async () => (await stageOf(page)) === id, 3000);
  await sleep(500);
  await settleAnimations(page);
  await frames(page, 2);
  return page.evaluate(() => ({
    calls: window.__fxtl.vt.calls,
    pseudo: [...new Set(window.__fxtl.vt.pseudo)],
    duration: window.__fxtl.vt.duration ?? null,
    error: window.__fxtl.vt.error ?? null,
    animations: [...new Set(window.__fxtl.anim)],
    focus: window.__fxtl.active()?.tagName ?? null,
    hash: location.hash,
    names: window.__fxtl
      .all("[style*='view-transition-name']")
      .map((e) => e.style.viewTransitionName),
  }));
}

/** C4 with view transitions: zoom in and out run one, sharing `chlorofil-zoom`. */
async function zoomCheck(tag, page, t) {
  await focus(page, "root");
  const z = await zoomInto(page, t.F);
  const live = await liveText(page);
  R.record(
    `${tag} C4a zooming into a tile runs a view transition with the shared chlorofil-zoom element (220ms), no stage keyframes; focus goes to the H1, the hash and the announcement as before`,
    z.calls === 1 &&
      z.pseudo.some((p) => p.includes("chlorofil-zoom")) &&
      z.duration === 220 &&
      !z.animations.some((a) => a.startsWith("chlorofil-zoom")) &&
      z.focus === "H1" &&
      z.hash.includes(t.F) &&
      /Opened Folder/.test(live) &&
      z.names.length === 0,
    J({ ...z, live }),
  );
  await page.evaluate(() => {
    window.__fxtl.vt.calls = 0;
    window.__fxtl.vt.pseudo = [];
    window.__fxtl.vt.error = null;
  });
  await page.locator("main header").getByRole("button", { name: "Zoom out" }).first().click();
  await until(async () => (await stageOf(page)) === "root", 3000);
  await sleep(500);
  await settleAnimations(page);
  await frames(page, 2);
  const out = await page.evaluate((sel) => {
    const tile = window.__fxtl.all(sel)[0];
    return {
      calls: window.__fxtl.vt.calls,
      pseudo: [...new Set(window.__fxtl.vt.pseudo)],
      error: window.__fxtl.vt.error ?? null,
      focusInTile:
        !!tile && (tile === window.__fxtl.active() || tile.contains(window.__fxtl.active())),
    };
  }, tileSel(t.F));
  R.record(
    `${tag} C4b zooming out runs the reverse view transition (stage frame to the tile left, which is named as its new state); focus returns to that tile`,
    out.calls === 1 &&
      out.pseudo.includes("::view-transition-new(chlorofil-zoom)") &&
      out.focusInTile,
    J(out),
  );
  for (const docked of [false, true]) {
    if (docked) await call(page, "ui.card.dock", { cardId: t.more[0] });
    await focus(page, t.F);
    await zoomInto(page, t.kids[0]);
    await page.evaluate(() => {
      window.__fxtl.vt.calls = 0;
      window.__fxtl.vt.pseudo = [];
    });
    await page.locator("main header").getByRole("button", { name: "Zoom out" }).first().click();
    await until(async () => (await stageOf(page)) === t.F, 3000);
    await sleep(500);
    const inner = await page.evaluate(() => ({
      calls: window.__fxtl.vt.calls,
      pseudo: [...new Set(window.__fxtl.vt.pseudo)],
    }));
    R.record(
      `${tag} C4c zooming out to a card below the root${docked ? " with a card docked" : ""} morphs into the tile left (named as the new state)`,
      inner.calls === 1 && inner.pseudo.includes("::view-transition-new(chlorofil-zoom)"),
      J(inner),
    );
  }
}

/** C5: the calendar's opening month and today, at a time where UTC and local months differ. */
async function calendarCheck(tag, page) {
  const C = await create(page, "root", "container", {
    title: "Month",
    data: { layout: "calendar", layoutOptions: { date: { fact: "due" } } },
  });
  await create(page, C, "note", { title: "Undated" });
  await focus(page, C);
  const cal = await until(() =>
    page.evaluate(() => {
      const el = window.__fxtl.all("[data-layout-calendar]")[0];
      if (!el) return null;
      return {
        month: el.getAttribute("data-layout-calendar"),
        today: window.__fxtl.all('[data-today="true"]').map((e) => e.dataset.day),
        local: new Date().toString(),
      };
    }),
  );
  R.record(
    `${tag} C5 the calendar opens on the local month and marks the local today (UTC 2026-10-31 20:00 is 2026-11-01 in Pacific/Kiritimati)`,
    !!cal && cal.month === "2026-11" && J(cal.today) === J(["2026-11-01"]),
    J(cal),
  );
}

/** A fresh context per block; `body` gets the page and the seed. */
async function block(tag, kind, extra, body, { seeded = true } = {}) {
  if (ONLY && !ONLY.has(tag)) return;
  let c;
  try {
    c = await openShell(kind, extra);
    const t = seeded ? await seed(c.page) : null;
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
    await anatomyCheck(kind, page, t);
    await menuCheck(kind, page, t);
    await dialogCheck(kind, page);
    await zoomCheck(kind, page, t);
  });
  await block(`${kind}-fallback`, kind, { init: [NO_VIEW_TRANSITIONS] }, async (page, t) => {
    await focus(page, "root");
    const z = await zoomInto(page, t.F);
    R.record(
      `${kind}-fallback C4c without startViewTransition the zoom plays the fallback keyframes (chlorofil-zoom-in on the stage body); focus and hash unchanged`,
      z.calls === 0 &&
        z.animations.includes("chlorofil-zoom-in") &&
        z.focus === "H1" &&
        z.hash.includes(t.F),
      J(z),
    );
  });
  await block(`${kind}-reduced`, kind, { reducedMotion: "reduce" }, async (page, t) => {
    await focus(page, "root");
    const z = await zoomInto(page, t.F);
    await focus(page, "root");
    await park(page);
    await menuButton(page, t.F).click();
    await page.getByRole("menu").first().waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");
    const copies = await page.evaluate(() => window.__fxtl.all("[data-exit-copy]").length);
    R.record(
      `${kind}-reduced C4d under prefers-reduced-motion no view transition runs (the stage cross-fades, chlorofil-fade-in) and a closed menu leaves no exit copy`,
      z.calls === 0 &&
        z.animations.includes("chlorofil-fade-in") &&
        !z.animations.includes("chlorofil-zoom-in") &&
        z.focus === "H1" &&
        copies === 0,
      J({ ...z, copies }),
    );
  });
  await block(
    `${kind}-calendar`,
    kind,
    { timezoneId: "Pacific/Kiritimati" },
    async (page) => {
      await page.clock.setFixedTime(new Date("2026-10-31T20:00:00Z"));
      await calendarCheck(kind, page);
    },
    { seeded: false },
  );
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
