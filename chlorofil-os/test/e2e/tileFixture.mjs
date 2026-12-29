/**
 * The page helpers of the tile shape and responsive span suites (tile-shapes-criteria.mjs,
 * tiles-responsive-criteria.mjs; decisions 257–260): a fresh context on a shell's host page with
 * empty storage, the mount option `tiles` through `?tiles=<json>` and the `fxts-*` fixture types
 * (fixtures/tiles/types.ts) registered in the page; a container "Bento" focused on the stage;
 * tool calls through the page's registry; a tile's frame, box, shape attributes and `ctx.tile`;
 * the `workspace.card.setTile` calls made; the card menu's Size submenu.
 */
import { frames, J, settleAnimations, untilWith, openStage, call } from "./lib.mjs";

/**
 * In-page helpers (`window.__ts`): a tile's info, a hit test and the `workspace.card.setTile`
 * calls.
 */
const HELPERS = () => {
  const { registry, all } = window.__e2e;
  const tile = (id) => all(`[data-chlorofil-card="${id}"][data-tile-span]`)[0] ?? null;
  const gridOf = (el) =>
    el.closest("[data-tile-grid]") ?? el.getRootNode().host?.closest("[data-tile-grid]") ?? null;
  const info = (id) => {
    const el = tile(id);
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    const before = getComputedStyle(el, "::before");
    const after = getComputedStyle(el, "::after");
    const view = el.querySelector('[data-size="thumbnail"]');
    const vbox = view?.getBoundingClientRect();
    const raw = el.querySelector("[data-shape-tile]")?.getAttribute("data-shape-tile");
    const grid = gridOf(el);
    return {
      span: el.getAttribute("data-tile-span"),
      shape: el.getAttribute("data-tile-shape"),
      breakpoint: el.getAttribute("data-tile-breakpoint"),
      gridBreakpoint: grid?.getAttribute("data-tile-breakpoint") ?? null,
      gridWidth: grid?.clientWidth ?? null,
      box: { x: box.x, y: box.y, width: box.width, height: box.height },
      view: vbox ? { x: vbox.x, y: vbox.y, width: vbox.width, height: vbox.height } : null,
      padding: {
        top: parseFloat(style.paddingTop),
        left: parseFloat(style.paddingLeft),
      },
      pointerEvents: style.pointerEvents,
      before: {
        content: before.content,
        radius: before.borderTopLeftRadius,
        clip: before.clipPath,
      },
      after: { display: after.display, clip: after.clipPath, radius: after.borderTopLeftRadius },
      ctxTile: raw ? JSON.parse(raw) : null,
    };
  };
  /** Whether the element at (x, y), through shadow roots, is inside card `id`'s tile. */
  const hits = (id, x, y) => {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    const frame = tile(id);
    if (!el || !frame) return false;
    let node = el;
    while (node) {
      if (node === frame || node === frame.getRootNode().host) return true;
      node = node.parentElement ?? node.getRootNode().host ?? null;
    }
    return false;
  };
  const calls = [];
  let listening = false;
  const watchSetTile = () => {
    if (!listening) {
      listening = true;
      registry().onToolCalled((c) => {
        if (c.detail.tool === "workspace.card.setTile") calls.push(c.args ?? null);
      });
    }
    calls.length = 0;
  };
  window.__ts = { tile, info, hits, watchSetTile, calls };
};

/** Polls up to 5s. */
export const until = untilWith({ timeout: 5000 });

export { call };

/** Card `id`'s tile info once animations settled, or null. */
export const info = async (page, id) => {
  await settleAnimations(page);
  return page.evaluate((i) => window.__ts.info(i), id);
};

/** Waits until card `id`'s tile info satisfies `ok`, then returns it (undefined on timeout). */
export const tileWhen = (page, id, ok) =>
  until(async () => {
    const t = await info(page, id);
    return t && ok(t) ? t : undefined;
  });

/** Card `id` in the store, or null. */
export const nodeOf = (page, id) =>
  page.evaluate((i) => {
    const find = (n) => (n.id === i ? n : n.children.map(find).find(Boolean));
    return find(window.__e2e.store().getState().tree) ?? null;
  }, id);

/** Starts counting `workspace.card.setTile` calls; `setTileCalls` reads their arguments. */
export const watchSetTile = (page) => page.evaluate(() => window.__ts.watchSetTile());
export const setTileCalls = (page) => page.evaluate(() => [...window.__ts.calls]);

/** Card `id`'s tile frame (Playwright CSS pierces open shadow roots). */
export const tileLoc = (page, id) =>
  page.locator(`[data-chlorofil-card="${id}"][data-tile-span]`).first();

/** The stage of `shell` with the mount option `tiles` and the fixture types; `width` the viewport. */
export async function openTiles(browser, log, shell, { tiles, width = 1400 } = {}) {
  const query = tiles ? `?tiles=${encodeURIComponent(J(tiles))}` : "";
  const opened = await openStage(browser, {
    hash: shell.path + query,
    viewport: { width, height: 900 },
    consoleLog: log,
    tag: shell.id,
    initScripts: [HELPERS],
  });
  await opened.page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const { TILE_FIXTURE_TYPES } = await import("/test/e2e/fixtures/tiles/types.ts");
    for (const def of TILE_FIXTURE_TYPES)
      if (!core.getCardType(def.type)) core.registerCardType(def);
  });
  await frames(opened.page, 2);
  return opened;
}

/**
 * A container "Bento" under root, focused, with the children `children` (`[title, type]`);
 * returns `{ box, ids }`, the ids by title.
 */
export async function seedBento(page, children) {
  const create = async (parentId, title, type) => {
    const r = await call(page, "workspace.card.create", { parentId, type, title });
    if (r.isError) throw new Error(`create ${title}: ${r.text}`);
    return r.data.id;
  };
  const box = await create("root", "Bento", "container");
  const ids = {};
  for (const [title, type] of children) ids[title] = await create(box, title, type);
  await call(page, "workspace.nav.focus", { cardId: box });
  const first = Object.values(ids)[0];
  if (first) await until(() => info(page, first));
  return { box, ids };
}

/**
 * Opens card `id`'s menu by a right-click on its tile's body, chooses "Size" and returns the
 * Size submenu (named `name`): its items' labels, roles and checked state, and the Size item's
 * second line.
 */
export async function sizeMenu(page, id, name) {
  await until(() => page.evaluate(() => window.__e2e.all("[data-menu-item]").length === 0));
  await tileLoc(page, id).locator(":scope > header + div").click({ button: "right" });
  const size = await until(() =>
    page.evaluate(() => {
      const el = window.__e2e.all('[data-menu-item][data-label="Size"]')[0];
      return el ? (el.textContent ?? "") : undefined;
    }),
  );
  await page.evaluate(() => window.__e2e.all('[data-menu-item][data-label="Size"]')[0]?.click());
  const items =
    (await until(() =>
      page.evaluate((n) => {
        const menu = window.__e2e.all(`[role="menu"][aria-label="${n}"]`)[0];
        if (!menu) return undefined;
        return [...menu.querySelectorAll("[data-menu-item]")].map((el) => ({
          label: el.getAttribute("data-label"),
          role: el.getAttribute("role"),
          checked: el.getAttribute("aria-checked") === "true",
        }));
      }, name),
    )) ?? [];
  return { size: size ?? "", items };
}

/** Clicks the open menu item labelled `label` (a submenu's item closes both menus). */
export const chooseItem = (page, label) =>
  page.evaluate(
    (l) => window.__e2e.all(`[data-menu-item][data-label="${l}"]`).at(-1)?.click(),
    label,
  );
