/**
 * Tiles: bento spans, the resize handle and Size menu, and `ctx.tile` (plan decisions 211–215;
 * DS §2.4.2, spec 03-views §1.1, 05-shell §1.6 and §3.1, 07-commands), in both shells: the React
 * host page (`/`) and the Web Components host page (test/e2e/fixtures/host/elements.html). Runs
 * on the dev server (BASE_URL).
 *
 * Tile spans (the mount option `tiles` set through `?tiles=<json>`); the tracks stretch from
 * `column` to share the grid's width (decision 218), so widths are measured in tracks: T1 default
 * geometry: a child tile is one track × 320 ("1x2"), the tracks equal and stretched from 288px,
 * rows 148px, gap 24px, flow `row`. T2 `workspace.card.setTile {cols: 2, rows: 3}` draws two
 * tracks and a gap × 492 with a matching `contain-intrinsic-size`; undo returns it to 1×2. T3
 * `tiles.column/row/gap` go on the mount as `--chlorofil-tile-*` and size the tiles (tracks from
 * 200px, 1×2 is 210 high, 2×3 320). T4 `packing: "dense"` and a
 * container's `packing` option flow `row dense`. T5 `maxCols`: 4 columns refused by default
 * (`invalidArguments`), allowed with `maxCols: 4`. T6 `clamp`: on a two-column stage a 3-column
 * tile shrinks to 2 by default and keeps 3 with `keep` (an implicit 288px column, the grid
 * overflows). T12 `fit: "row"`
 * (decision 217): on a two-column stage a 2×3 tile after a 1×1 draws 1x1 beside it in the same row
 * (no wrap) and ends at the grid's right edge (stretched tracks), the grid carries `data-fit="row"`
 * and the stored `tile` stays 2×3; T12c with no `tiles` option the default is `row`; the other
 * geometry blocks set `fit: "none"` to measure the plain row flow; T13 (decision 218) the
 * stretched tracks fill the grid (no leftover strip) and the stage body reserves the scrollbar on
 * both edges, so the space left and right of the grid is equal;
 * T12b a container's
 * `fit` option does the same over the mount's `none`, and `fit: "none"` brings the wrap back. T7
 * `spans: "off"` and a layout outside `scope.layouts` show 1×2 and refuse `layoutFixed`. T8
 * `storage: "parent"` writes the parent's `childSpans`, not `CardNode.tile`, and draws the span. T9
 * docked: a 1×3 tile keeps its rows in the dock, 1×2 with `scope.docked: false`. T10 refusals: the
 * root `notResizable`, cols 7 `invalidArguments`. T11 round trip: a set span survives a reload, and
 * the stored tree carries `tile`. T14 the Grid layout picker's settings and number fields: edits
 * persist across a reload, a refused value is marked and not stored; T14b an emptied field and Tile
 * sizes Uniform. The resize handle (spec 05-shell §1.6, DS §2.4.2): R1 a hovered tile shows the
 * corner handle (`nwse-resize`, a slider "Resize A" valued "1 by 2"). R2 dragging it 312px right
 * shows a dashed outline labelled "2×2" while the tile stays 1x2 and is not a card drag; the
 * release makes exactly one setTile {cols: 2, rows: 2}. R3 the probe type's `tileSpans` (1×2–2×2)
 * hold a far drag to 2×2 and back to 1×2. R4 `resize.handle: false` shows no handle. R5 Escape
 * mid-drag removes the outline and the release calls nothing. R6 Shift+arrows on the focused handle
 * step 2x2, 2x3, 1x3 (one call each); R6b with `resize.keys: false` the handle is out of the tab
 * order and keys do nothing. R7 dragging a tile by its body still reorders. The card menu's Size
 * submenu (spec 05-shell §3.1): S1 custom `tiles.presets` list in order, checked on the resolved
 * span, no Reset while not overridden. S2 a preset makes one setTile and is checked after; "Reset
 * to default" shows and clears `CardNode.tile`. S3 `presets: []` and `resize.menu: false` leave
 * Size out of the card menu. `ctx.tile` (decision 215): C1 a note's tile clamps to more lines as it
 * grows (1×1 < 1×2 < 1×3, `data-note-lines`).
 *
 * Tool calls go through the page's registry (`window.__chlorofil.registry`, or the element's
 * `commands`). Each block opens its own fresh context with empty storage and its own seed.
 * Usage: npm run test:e2e -- tiles-criteria   (env: ONLY=T1,R2,S1,C1,...;
 * E2E_SHELL=<host name of test/e2e/hosts.mjs>, DEBUG=1)
 */
import {
  BASE_URL,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleAnimations,
  J,
  sleep,
  until,
  untilWith,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";

const R = createReporter("tiles-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const SHELLS = shellHosts();

const log = [];
const browser = await launch();

/** Tile spans: spans, the resize handle, the Size submenu and `ctx.tile`, a block per check. */
async function bentoBlocks() {
  /**
   * In-page helpers (`window.__bt`): either shell's registry and store, queries through shadow
   * roots, a tile's frame, box and grid, and the mount element.
   */
  const HELPERS = () => {
    const ws = () => document.querySelector("chlorofil-workspace");
    const registry = () => ws()?.commands ?? window.__chlorofil?.registry;
    const store = () => ws()?.store ?? window.__chlorofil?.mount?.store;
    const mount = () => ws() ?? document.getElementById("root");
    const all = (selector, root = document) => {
      const out = [...root.querySelectorAll(selector)];
      for (const el of root.querySelectorAll("*")) {
        if (el.shadowRoot) out.push(...all(selector, el.shadowRoot));
      }
      return out;
    };
    const tile = (id, within) =>
      all(`[data-chlorofil-card="${id}"][data-tile-span]`).find(
        (el) => !within || !!el.closest(within) || !!el.getRootNode().host?.closest(within),
      );
    const gridOf = (el) =>
      el.closest("[data-tile-grid]") ?? el.getRootNode().host?.closest("[data-tile-grid]") ?? null;
    const info = (id, within) => {
      const el = tile(id, within);
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const grid = gridOf(el);
      const g = grid ? getComputedStyle(grid) : null;
      return {
        span: el.getAttribute("data-tile-span"),
        width: Math.round(box.width),
        height: Math.round(box.height),
        top: Math.round(box.top),
        rightGap: grid ? Math.round(grid.getBoundingClientRect().right - box.right) : null,
        leftGap: grid ? Math.round(box.left - grid.getBoundingClientRect().left) : null,
        gridWidth: grid ? grid.clientWidth : null,
        tracks: g ? g.gridTemplateColumns.split(" ").length : null,
        scroller: (() => {
          let s = grid;
          while (s && getComputedStyle(s).overflowY !== "auto") {
            s = s.parentElement ?? s.getRootNode().host ?? null;
          }
          if (!s || !grid) return null;
          const sr = s.getBoundingClientRect();
          const gr = grid.getBoundingClientRect();
          return {
            gutter: getComputedStyle(s).scrollbarGutter,
            left: Math.round(gr.left - sr.left),
            right: Math.round(sr.right - gr.right),
          };
        })(),
        fit: grid?.getAttribute("data-fit") ?? null,
        intrinsic: getComputedStyle(el).containIntrinsicSize,
        track: g?.gridTemplateColumns.split(" ")[0] ?? null,
        col: g ? parseFloat(g.gridTemplateColumns.split(" ")[0]) : null,
        even: g
          ? (() => {
              const w = g.gridTemplateColumns.split(" ").map(parseFloat);
              return Math.max(...w) - Math.min(...w) <= 1;
            })()
          : null,
        gapPx: g ? parseFloat(g.columnGap) : null,
        rows: g?.gridAutoRows ?? null,
        gap: g?.columnGap ?? null,
        flow: g?.gridAutoFlow ?? null,
        overflow: grid ? grid.scrollWidth > grid.clientWidth + 1 : null,
      };
    };
    const setTileCalls = [];
    let listening = false;
    const watchSetTile = () => {
      if (!listening) {
        listening = true;
        registry().onToolCalled((c) => {
          if (c.detail.tool === "workspace.card.setTile") setTileCalls.push(c.args ?? null);
        });
      }
      setTileCalls.length = 0;
    };
    const outline = () => {
      const el = all("[data-tile-resize-outline]")[0];
      if (!el) return null;
      const box = el.getBoundingClientRect();
      return {
        label: el.textContent,
        width: Math.round(box.width),
        height: Math.round(box.height),
        dashed: getComputedStyle(el).borderTopStyle,
      };
    };
    window.__bt = { registry, store, mount, all, tile, info, watchSetTile, setTileCalls, outline };
  };

  const until = untilWith({ timeout: 5000 });

  const call = (page, name, args = {}) =>
    page.evaluate(
      async ([n, a]) => {
        const r = await window.__bt.registry().callTool(n, a, "ui");
        return {
          isError: !!r.isError,
          code: r.structuredContent?.code ?? null,
          text: r.content[0]?.text ?? "",
          data: r.structuredContent,
        };
      },
      [name, args],
    );

  /** Whether two pixel sizes agree within a pixel (tracks stretch to fractional widths). */
  const near = (a, b) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= 1;

  /**
   * The width of `n` of tile info `t`'s stretched tracks and the gaps between them (decision 218).
   */
  const spanW = (t, n) => (t ? n * t.col + (n - 1) * t.gapPx : NaN);

  /**
   * Whether tile info `t`'s tracks are stretched from `column` (decision 218): all equal, at least
   * `column` wide and grown by at most (column + gap) ÷ count.
   */
  const stretched = (t, column = 288, gap = 24) =>
    !!t && t.even && t.col >= column - 0.5 && t.col <= column + (column + gap) / t.tracks + 0.5;

  /** Whether a computed `grid-auto-flow` is row dense (Chrome serialises it as `dense`). */
  const dense = (flow) => flow === "row dense" || flow === "dense";

  /** Card `id`'s tile info once the page's animations have settled (entry scales shrink boxes). */
  const info = async (page, id, within) => {
    await settleAnimations(page);
    return page.evaluate(([i, w]) => window.__bt.info(i, w), [id, within ?? null]);
  };

  /** Waits until card `id`'s tile shows span `span` ("2x3"), then returns its info. */
  const tileAt = (page, id, span, within) =>
    until(async () => {
      const t = await info(page, id, within);
      return t?.span === span ? t : undefined;
    });

  /** Card `id` as local storage holds it (the debounced save), or null. */
  const savedCard = (page, id) =>
    page.evaluate(
      ([key, i]) => {
        const tree = JSON.parse(localStorage.getItem(key) ?? "null")?.tree;
        const find = (n) => (n.id === i ? n : n.children.map(find).find(Boolean));
        return (tree && find(tree)) ?? null;
      },
      [V3_KEY, id],
    );

  /** Card `id`'s tile frame and its resize handle (Playwright CSS pierces open shadow roots). */
  const tileLoc = (page, id) =>
    page.locator(`[data-chlorofil-card="${id}"][data-tile-span]`).first();
  const handleLoc = (page, id) => tileLoc(page, id).locator("[data-tile-resize]");

  /** Starts counting `workspace.card.setTile` calls (their arguments). */
  const watchSetTile = (page) => page.evaluate(() => window.__bt.watchSetTile());
  const setTileCalls = (page) => page.evaluate(() => [...window.__bt.setTileCalls]);
  const outline = (page) => page.evaluate(() => window.__bt.outline());

  /**
   * Presses card `id`'s resize handle and moves the pointer by `dx`, `dy` in steps; `during(page)`
   * runs before the release (none with `release: false`) and its result is returned.
   */
  async function dragHandle(page, id, dx, dy, { during, release = true } = {}) {
    await tileLoc(page, id).hover();
    const box = await handleLoc(page, id).boundingBox();
    if (!box) throw new Error(`no resize handle on ${id}`);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8);
    await sleep(300);
    const seen = during ? await during(page) : undefined;
    if (release) await page.mouse.up();
    await frames(page, 2);
    return seen;
  }

  /** The ids of card `box`'s children in order. */
  const childOrder = (page, box) =>
    page.evaluate((id) => {
      const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
      return find(window.__bt.store().getState().tree)?.children.map((c) => c.id) ?? [];
    }, box);

  /**
   * A fresh context on `shell` with empty storage; `tiles` the mount option, `width` the viewport.
   * The geometry blocks measure the plain row flow, so the mount gets `fit: "none"` unless `tiles`
   * sets `fit` or `defaultFit` asks for the framework default (row, decision 217).
   */
  async function open(shell, { tiles: given, width = 1400, defaultFit = false } = {}) {
    const tiles = defaultFit || given?.fit ? given : { fit: "none", ...given };
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.addInitScript(() => {
      if (window.name === "__bt_cleared__") return;
      localStorage.clear();
      window.name = "__bt_cleared__";
    });
    await context.addInitScript(HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${shell.id}] `);
    const query = tiles ? `?tiles=${encodeURIComponent(J(tiles))}` : "";
    await page.goto(`${BASE_URL}${shell.path}${query}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__bt?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await frames(page, 2);
    return { context, page };
  }

  /** A container "Bento" under root, focused, with children "A" and "B"; returns the ids. */
  async function seed(page) {
    const create = async (parentId, title) => {
      const r = await call(page, "workspace.card.create", { parentId, type: "container", title });
      if (r.isError) throw new Error(`create ${title}: ${r.text}`);
      return r.data.id;
    };
    const box = await create("root", "Bento");
    const a = await create(box, "A");
    const b = await create(box, "B");
    await call(page, "workspace.nav.focus", { cardId: box });
    await until(() => info(page, a));
    return { box, a, b };
  }

  /** Runs `body` on a fresh seeded page of `shell`; a throw is a failed `<id> setup/flow`. */
  async function block(id, shell, options, body) {
    if (!want(id)) return;
    let c;
    try {
      c = await open(shell, options);
      await body(c.page, await seed(c.page), c);
    } catch (e) {
      R.record(
        `${shell.id} ${id} setup/flow`,
        false,
        `threw: ${String(e?.message ?? e).split("\n")[0]}`,
      );
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  for (const shell of SHELLS) {
    const tag = shell.id;

    await block("T1", shell, {}, async (page, { a }) => {
      const t = await info(page, a);
      R.record(
        `${tag} T1 default: a child tile is one track wide and 320 high (1x2); tracks stretched from 288px (decision 218), rows 148px, gap 24px, flow row`,
        !!t &&
          t.span === "1x2" &&
          stretched(t) &&
          near(t.width, t.col) &&
          t.height === 320 &&
          t.rows === "148px" &&
          t.gap === "24px" &&
          t.flow === "row",
        J(t),
      );
    });

    await block("T2", shell, {}, async (page, { a }) => {
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 3 });
      const t = await tileAt(page, a, "2x3");
      R.record(
        `${tag} T2 setTile 2×3: the tile draws two tracks and a gap by 492 with contain-intrinsic-size … 492px`,
        !r.isError &&
          !!t &&
          near(t.width, spanW(t, 2)) &&
          t.height === 492 &&
          /492px/.test(t.intrinsic),
        J({ r, t }),
      );
      const u = await call(page, "workspace.undo");
      const back = await tileAt(page, a, "1x2");
      R.record(
        `${tag} T2b undo returns the tile to 1x2 (one track × 320)`,
        !u.isError && !!back && near(back.width, back.col) && back.height === 320,
        J({ u, back }),
      );
    });

    await block("T3", shell, { tiles: { column: 200, row: 100, gap: 10 } }, async (page, ids) => {
      const vars = await page.evaluate(() => {
        const s = getComputedStyle(window.__bt.mount());
        return ["column", "row", "gap"].map((k) =>
          s.getPropertyValue(`--chlorofil-tile-${k}`).trim(),
        );
      });
      const one = await info(page, ids.a);
      await call(page, "workspace.card.setTile", { cardId: ids.b, cols: 2, rows: 3 });
      const two = await tileAt(page, ids.b, "2x3");
      R.record(
        `${tag} T3 tiles.column/row/gap on the mount (200px 100px 10px): tracks stretched from 200px, 1×2 is one track × 210, 2×3 two tracks and a gap × 320`,
        J(vars) === J(["200px", "100px", "10px"]) &&
          stretched(one, 200, 10) &&
          near(one?.width, one?.col) &&
          one?.height === 210 &&
          near(two?.width, spanW(two, 2)) &&
          two?.height === 320,
        J({ vars, one, two }),
      );
    });

    await block("T4", shell, { tiles: { packing: "dense" } }, async (page, { a }) => {
      const t = await info(page, a);
      R.record(`${tag} T4 packing dense: the grid flows row dense`, dense(t?.flow), J(t));
    });

    await block("T4b", shell, {}, async (page, { box, a }) => {
      await call(page, "workspace.card.setData", {
        cardId: box,
        data: { layoutOptions: { packing: "dense", column: 240 } },
      });
      const t = await until(async () => {
        const v = await info(page, a);
        return dense(v?.flow) ? v : undefined;
      });
      R.record(
        `${tag} T4b a container's packing and column options win over the mount's: row dense, tracks stretched from 240px, the tile one track wide`,
        dense(t?.flow) && stretched(t, 240) && near(t?.width, t?.col),
        J(t),
      );
    });

    await block("T5", shell, {}, async (page, { a }) => {
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 4, rows: 1 });
      R.record(
        `${tag} T5 default maxCols 3: cols 4 is refused invalidArguments`,
        r.isError && r.code === "invalidArguments",
        J(r),
      );
    });

    await block("T5b", shell, { tiles: { maxCols: 4 } }, async (page, { a }) => {
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 4, rows: 1 });
      const t = await tileAt(page, a, "4x1");
      R.record(
        `${tag} T5b maxCols 4: a 4×1 tile draws four tracks and three gaps × 148`,
        !r.isError && near(t?.width, spanW(t, 4)) && t?.height === 148,
        J({ r, t }),
      );
    });

    await block("T6", shell, { width: 760 }, async (page, { a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 3, rows: 1 });
      const t = await tileAt(page, a, "2x1");
      R.record(
        `${tag} T6 clamp shrink: on a two-column stage a 3×1 tile draws 2x1 (the grid's full width), no overflow`,
        t?.tracks === 2 &&
          near(t?.width, spanW(t, 2)) &&
          near(t?.width, t?.gridWidth) &&
          t?.overflow === false,
        J(t),
      );
    });

    await block("T6b", shell, { width: 760, tiles: { clamp: "keep" } }, async (page, { a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 3, rows: 1 });
      const t = await tileAt(page, a, "3x1");
      R.record(
        `${tag} T6b clamp keep: the 3×1 tile keeps three columns (two stretched tracks and an implicit 288px one) and the grid overflows`,
        near(t?.width, spanW(t, 2) + t?.gapPx + 288) && t?.overflow === true,
        J(t),
      );
    });

    /** Card `id`'s stored `tile` in the store's tree. */
    const storedTile = (page, id) =>
      page.evaluate((i) => {
        const find = (n) => (n.id === i ? n : n.children.map(find).find(Boolean));
        return find(window.__bt.store().getState().tree)?.tile ?? null;
      }, id);

    await block("T12", shell, { width: 760, tiles: { fit: "row" } }, async (page, { a, b }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 1 });
      await call(page, "workspace.card.setTile", { cardId: b, cols: 2, rows: 3 });
      const tb = await tileAt(page, b, "1x1");
      const ta = await info(page, a);
      const stored = await storedTile(page, b);
      R.record(
        `${tag} T12 fit row: a 2×3 tile after a 1×1 on two columns draws 1x1 in the same row from the grid's left to its right edge, data-fit row, stored 2×3`,
        ta?.span === "1x1" &&
          Math.abs(ta?.leftGap ?? 99) <= 1 &&
          tb?.width === ta?.width &&
          tb?.width >= 288 &&
          Math.abs(tb?.rightGap ?? 99) <= 1 &&
          tb?.height === 148 &&
          tb?.top === ta?.top &&
          tb?.fit === "row" &&
          stored?.cols === 2 &&
          stored?.rows === 3,
        J({ ta, tb, stored }),
      );
    });

    await block("T13", shell, {}, async (page, { a }) => {
      const t = await info(page, a);
      const free = t ? t.gridWidth - spanW(t, t.tracks) : NaN;
      R.record(
        `${tag} T13 symmetric grid (decision 218): the stretched tracks fill the grid (no leftover strip, the first starts at its left edge) and the stage body reserves the scrollbar on both edges, equal space left and right`,
        stretched(t) &&
          near(free, 0) &&
          near(t.leftGap, 0) &&
          t.scroller?.gutter === "stable both-edges" &&
          Math.abs(t.scroller.left - t.scroller.right) <= 1,
        J({ t, free }),
      );
    });

    await block("T12c", shell, { width: 760, defaultFit: true }, async (page, { a, b }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 1 });
      await call(page, "workspace.card.setTile", { cardId: b, cols: 2, rows: 3 });
      const tb = await tileAt(page, b, "1x1");
      const ta = await info(page, a);
      R.record(
        `${tag} T12c the default fit is row: with no tiles option the 2×3 tile after a 1×1 draws 1x1 beside it, data-fit row`,
        tb?.fit === "row" && tb?.top === ta?.top,
        J({ ta, tb }),
      );
    });

    await block(
      "T12b",
      shell,
      { width: 760, tiles: { fit: "none" } },
      async (page, { box, a, b }) => {
        await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 1 });
        await call(page, "workspace.card.setTile", { cardId: b, cols: 2, rows: 3 });
        const wrapped = await tileAt(page, b, "2x3");
        await call(page, "workspace.card.setData", {
          cardId: box,
          data: { layoutOptions: { fit: "row" } },
        });
        const fitted = await tileAt(page, b, "1x1");
        await call(page, "workspace.card.setData", {
          cardId: box,
          data: { layoutOptions: { fit: "none" } },
        });
        const back = await tileAt(page, b, "2x3");
        const ta = await info(page, a);
        R.record(
          `${tag} T12b a container's fit row wins over the mount's none (1x1 beside A); fit none wraps it again (2x3 below)`,
          wrapped?.fit === "none" &&
            fitted?.fit === "row" &&
            fitted?.top === ta?.top &&
            back?.fit === "none" &&
            back?.top > ta?.top,
          J({ wrapped, fitted, back, ta }),
        );
      },
    );

    await block("T7", shell, {}, async (page, { box, a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 2 });
      await tileAt(page, a, "2x2");
      await call(page, "workspace.card.setData", {
        cardId: box,
        data: { layoutOptions: { spans: "off" } },
      });
      const t = await tileAt(page, a, "1x2");
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 1 });
      R.record(
        `${tag} T7 spans off: the 2×2 tile draws 1x2 and setTile is refused layoutFixed`,
        near(t?.width, t?.col) && r.isError && r.code === "layoutFixed",
        J({ t, r }),
      );
    });

    await block("T7b", shell, { tiles: { scope: { layouts: ["list"] } } }, async (page, { a }) => {
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 2 });
      const t = await info(page, a);
      R.record(
        `${tag} T7b grid outside scope.layouts: setTile refused layoutFixed, the tile stays 1x2`,
        r.isError && r.code === "layoutFixed" && t?.span === "1x2",
        J({ r, t }),
      );
    });

    await block("T8", shell, { tiles: { storage: "parent" } }, async (page, { box, a }) => {
      const r = await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 1 });
      const t = await tileAt(page, a, "2x1");
      const stored = await page.evaluate(
        ([parent, child]) => {
          const find = (n, id) =>
            n.id === id ? n : n.children.map((c) => find(c, id)).find(Boolean);
          const tree = window.__bt.store().getState().tree;
          return { parent: find(tree, parent)?.data, tile: find(tree, child)?.tile ?? null };
        },
        [box, a],
      );
      R.record(
        `${tag} T8 storage parent: the parent's layoutOptions.childSpans holds 2×1, the card has no tile, the tile draws 2x1`,
        !r.isError &&
          near(t?.width, spanW(t, 2)) &&
          stored.tile === null &&
          J(stored.parent?.layoutOptions?.childSpans?.[a]) === J({ cols: 2, rows: 1 }),
        J({ r, t, stored }),
      );
    });

    await block("T9", shell, {}, async (page, { box, a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 3 });
      await call(page, "workspace.nav.focus", { cardId: "root" });
      await call(page, "ui.card.dock", { cardId: box });
      const t = await until(async () => {
        const v = await info(page, a, "[data-docked-card], aside");
        return v?.span === "1x3" ? v : undefined;
      });
      R.record(
        `${tag} T9 docked (scope.docked default): the 1×3 tile keeps its rows in the dock (1x3, 492px high)`,
        t?.height === 492,
        J(t),
      );
    });

    await block("T9b", shell, { tiles: { scope: { docked: false } } }, async (page, { box, a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 3 });
      await call(page, "workspace.nav.focus", { cardId: "root" });
      await call(page, "ui.card.dock", { cardId: box });
      const t = await until(async () => {
        const v = await info(page, a, "[data-docked-card], aside");
        return v ?? undefined;
      });
      R.record(
        `${tag} T9b scope.docked false: the same tile draws 1x2 in the dock`,
        t?.span === "1x2" && t?.height === 320,
        J(t),
      );
    });

    await block("T10", shell, {}, async (page) => {
      const root = await call(page, "workspace.card.setTile", { cardId: "root", cols: 2 });
      const wide = await call(page, "workspace.card.setTile", {
        cardId:
          (await page.evaluate(() => window.__bt.store().getState().tree.children[0]?.id)) ?? "",
        cols: 7,
      });
      R.record(
        `${tag} T10 refusals: the root notResizable, cols 7 invalidArguments`,
        root.isError &&
          root.code === "notResizable" &&
          wide.isError &&
          wide.code === "invalidArguments",
        J({ root, wide }),
      );
    });

    await block("T11", shell, {}, async (page, { a }) => {
      await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 1 });
      await tileAt(page, a, "2x1");
      await until(async () => J((await savedCard(page, a))?.tile) === J({ cols: 2, rows: 1 }));
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => !!window.__bt?.registry(), null, { timeout: 15000 });
      const t = await tileAt(page, a, "2x1", undefined);
      const stored = await page.evaluate((id) => {
        const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
        return find(window.__bt.store().getState().tree)?.tile ?? null;
      }, a);
      R.record(
        `${tag} T11 round trip: after a reload the stored tree carries tile 2×1 and the tile draws 2x1`,
        near(t?.width, spanW(t, 2)) && J(stored) === J({ cols: 2, rows: 1 }),
        J({ t, stored }),
      );
    });
    /** Card `id`'s stored `layoutOptions`. */
    const storedOptions = (page, id) =>
      page.evaluate((i) => {
        const find = (n) => (n.id === i ? n : n.children.map(find).find(Boolean));
        return find(window.__bt.store().getState().tree)?.data?.layoutOptions ?? null;
      }, id);

    /** The layout picker control of grid setting `key` in the open Settings view. */
    const setting = (page, key) => page.locator(`[data-layout-setting="${key}"]`).first();

    await block("T14", shell, {}, async (page, { box, a }) => {
      await call(page, "ui.settings.open", { cardId: box });
      await setting(page, "column").waitFor({ timeout: 4000 });
      const fields = await page
        .locator("[data-layout-setting]")
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-layout-setting")));
      await setting(page, "column").fill("200");
      await setting(page, "column").press("Enter");
      await setting(page, "packing").selectOption("dense");
      await setting(page, "maxCols").fill("9");
      await setting(page, "maxCols").press("Enter");
      const problem = await page
        .locator("[data-grid-number-problem]")
        .first()
        .evaluate((el) => (el.hidden ? null : el.textContent));
      const invalid = await setting(page, "maxCols").getAttribute("aria-invalid");
      await page.keyboard.press("Escape");
      await until(async () => {
        const saved = (await savedCard(page, box))?.data?.layoutOptions;
        return saved?.column === 200 && saved.packing === "dense";
      });
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => !!window.__bt?.registry(), null, { timeout: 15000 });
      const t = await until(async () => {
        const v = await info(page, a);
        return v && dense(v.flow) ? v : undefined;
      });
      const stored = await storedOptions(page, box);
      await call(page, "ui.settings.open", { cardId: box });
      await setting(page, "column").waitFor({ timeout: 4000 });
      const shown = {
        column: await setting(page, "column").inputValue(),
        packing: await setting(page, "packing").inputValue(),
        maxCols: await setting(page, "maxCols").inputValue(),
      };
      R.record(
        `${tag} T14 the Grid layout picker offers fit, packing, tile sizes and the column, row, gap, max columns and max rows fields; column 200 and packing dense persist across a reload (tracks from 200px, flow dense), max columns 9 is refused (invalid, "Max columns: Whole number 1–6", not stored)`,
        J(fields) ===
          J(["fit", "packing", "spans", "column", "row", "gap", "maxCols", "maxRows"]) &&
          stored?.column === 200 &&
          stored?.packing === "dense" &&
          stored?.maxCols === undefined &&
          invalid === "true" &&
          problem === "Max columns: Whole number 1–6" &&
          stretched(t, 200) &&
          J(shown) === J({ column: "200", packing: "dense", maxCols: "" }),
        J({ fields, stored, invalid, problem, t, shown }),
      );
      await setting(page, "column").fill("");
      await setting(page, "column").press("Enter");
      await setting(page, "spans").selectOption("off");
      const cleared = await until(async () => {
        const o = await storedOptions(page, box);
        return o?.spans === "off" ? o : undefined;
      });
      R.record(
        `${tag} T14b emptying column width removes it (the mount's value applies) and Tile sizes Uniform stores spans off`,
        cleared?.column === undefined && cleared?.packing === "dense",
        J(cleared),
      );
    });

    await block("R1", shell, {}, async (page, { a }) => {
      await tileLoc(page, a).hover();
      const handle = handleLoc(page, a);
      await until(
        async () => (await handle.evaluate((el) => getComputedStyle(el).opacity)) === "1",
      );
      const visible = await handle.isVisible();
      const attrs = visible
        ? await handle.evaluate((el) => ({
            role: el.getAttribute("role"),
            label: el.getAttribute("aria-label"),
            value: el.getAttribute("aria-valuetext"),
            tabindex: el.getAttribute("tabindex"),
            cursor: getComputedStyle(el).cursor,
            opacity: getComputedStyle(el).opacity,
          }))
        : null;
      R.record(
        `${tag} R1 a hovered tile shows its corner resize handle: nwse-resize, slider "Resize A" valued "1 by 2", focusable`,
        visible &&
          attrs?.role === "slider" &&
          attrs.label === "Resize A" &&
          attrs.value === "1 by 2" &&
          attrs.tabindex === "0" &&
          attrs.cursor === "nwse-resize" &&
          attrs.opacity === "1",
        J(attrs),
      );
    });

    await block("R2", shell, {}, async (page, { a }) => {
      await watchSetTile(page);
      const mid = await dragHandle(page, a, 312, 0, {
        during: async (p) => ({ outline: await outline(p), tile: await info(p, a) }),
      });
      const dragging = await tileLoc(page, a).getAttribute("data-dragging");
      R.record(
        `${tag} R2 dragging the handle 312px right shows a dashed outline two tracks and a gap × 320 labelled "2×2"; the tile stays 1x2 meanwhile`,
        mid?.outline?.label === "2×2" &&
          mid.outline.dashed === "dashed" &&
          near(mid.outline.width, Math.round(spanW(mid.tile, 2))) &&
          mid.outline.height === 320 &&
          mid.tile?.span === "1x2",
        J(mid),
      );
      const t = await tileAt(page, a, "2x2");
      const calls = await setTileCalls(page);
      R.record(
        `${tag} R2b the release makes exactly one setTile {cols: 2, rows: 2}, the tile draws 2x2, no card drag ran, the outline is gone`,
        near(t?.width, spanW(t, 2)) &&
          J(calls) === J([{ cardId: a, cols: 2, rows: 2 }]) &&
          dragging !== "true" &&
          (await outline(page)) === null,
        J({ t, calls, dragging }),
      );
    });

    await block("R3", shell, {}, async (page, { box }) => {
      const r = await call(page, "workspace.card.create", {
        parentId: box,
        type: "dev-probe",
        title: "P",
      });
      const p = r.data?.id;
      await until(() => info(page, p));
      await watchSetTile(page);
      const far = await dragHandle(page, p, 400, 400, { during: outline });
      const big = await tileAt(page, p, "2x2");
      const near = await dragHandle(page, p, -250, -250, { during: outline });
      const small = await tileAt(page, p, "1x2");
      const calls = await setTileCalls(page);
      R.record(
        `${tag} R3 the type's tileSpans (1×2–2×2): a far drag snaps to 2×2, a drag back to 1×2 (min rows 2), one call each`,
        far?.label === "2×2" &&
          !!big &&
          near?.label === "1×2" &&
          !!small &&
          J(calls) ===
            J([
              { cardId: p, cols: 2, rows: 2 },
              { cardId: p, cols: 1, rows: 2 },
            ]),
        J({ far, near, calls }),
      );
    });

    await block("R4", shell, { tiles: { resize: { handle: false } } }, async (page, { a }) => {
      await tileLoc(page, a).hover();
      await sleep(200);
      const visible = await handleLoc(page, a).isVisible();
      R.record(
        `${tag} R4 resize.handle false: no resize handle shows`,
        visible === false,
        J({ visible }),
      );
    });

    await block("R5", shell, {}, async (page, { a }) => {
      await watchSetTile(page);
      const before = await dragHandle(page, a, 312, 172, {
        release: false,
        during: async (p) => {
          const o = await outline(p);
          await p.keyboard.press("Escape");
          await frames(p, 2);
          return { o, after: await outline(p) };
        },
      });
      await page.mouse.up();
      await frames(page, 3);
      const t = await info(page, a);
      const calls = await setTileCalls(page);
      const focus = await page.evaluate(() => window.__bt.store().getState().ui.focusId);
      R.record(
        `${tag} R5 Escape mid-drag removes the outline; the release calls nothing and the tile stays 1x2 (no zoom out)`,
        before?.o?.label === "2×3" &&
          before.after === null &&
          calls.length === 0 &&
          t?.span === "1x2" &&
          focus !== "root",
        J({ before, calls, t, focus }),
      );
    });

    await block("R6", shell, {}, async (page, { a }) => {
      await watchSetTile(page);
      await tileLoc(page, a).hover();
      await handleLoc(page, a).focus();
      await page.keyboard.press("Shift+ArrowRight");
      const one = await tileAt(page, a, "2x2");
      await page.keyboard.press("Shift+ArrowDown");
      const two = await tileAt(page, a, "2x3");
      await page.keyboard.press("Shift+ArrowLeft");
      const three = await tileAt(page, a, "1x3");
      const value = await handleLoc(page, a).getAttribute("aria-valuetext");
      const calls = await setTileCalls(page);
      R.record(
        `${tag} R6 Shift+arrows on the focused handle step 2x2, 2x3, 1x3, one setTile each; the value reads "1 by 3"`,
        !!one && !!two && !!three && calls.length === 3 && value === "1 by 3",
        J({ calls, value }),
      );
    });

    await block("R6b", shell, { tiles: { resize: { keys: false } } }, async (page, { a }) => {
      await watchSetTile(page);
      await tileLoc(page, a).hover();
      const tabindex = await handleLoc(page, a).getAttribute("tabindex");
      await handleLoc(page, a).focus();
      await page.keyboard.press("Shift+ArrowRight");
      await frames(page, 3);
      const t = await info(page, a);
      const calls = await setTileCalls(page);
      R.record(
        `${tag} R6b resize.keys false: the handle is out of the tab order and Shift+arrows change nothing`,
        tabindex === "-1" && calls.length === 0 && t?.span === "1x2",
        J({ tabindex, calls, t }),
      );
    });

    await block("R7", shell, {}, async (page, { box, a, b }) => {
      await sleep(300);
      await tileLoc(page, b)
        .locator(":scope > header + div")
        .dragTo(tileLoc(page, a).locator("header"), { targetPosition: { x: 20, y: 15 } });
      const order = await until(async () => {
        const o = await childOrder(page, box);
        return o[0] === b ? o : undefined;
      });
      R.record(
        `${tag} R7 with the handle present, dragging tile B by its body onto A's left edge still reorders (B, A)`,
        J(order) === J([b, a]),
        J(order),
      );
    });
  }

  /**
   * Opens card `id`'s menu by a right-click on its tile's body and returns the menu items' labels
   * (`data-label`); `submenu` set: chooses the item labelled "Size" and returns the items of the
   * menu named `submenu` with their checked state.
   */
  async function menuOn(page, id, submenu) {
    await until(() => page.evaluate(() => window.__bt.all("[data-menu-item]").length === 0));
    await tileLoc(page, id).locator(":scope > header + div").click({ button: "right" });
    const items = await until(() =>
      page.evaluate(() => {
        const found = window.__bt
          .all("[data-menu-item]")
          .map((el) => el.getAttribute("data-label"));
        return found.length > 0 ? found : undefined;
      }),
    );
    if (!submenu) return items ?? [];
    await page.evaluate(() => window.__bt.all('[data-menu-item][data-label="Size"]')[0]?.click());
    return (
      (await until(() =>
        page.evaluate((name) => {
          const menu = window.__bt.all(`[role="menu"][aria-label="${name}"]`)[0];
          if (!menu) return undefined;
          return [...menu.querySelectorAll("[data-menu-item]")].map((el) => ({
            label: el.getAttribute("data-label"),
            checked: el.getAttribute("aria-checked") === "true",
          }));
        }, submenu),
      )) ?? []
    );
  }

  /** Clicks the open menu item labelled `label` (a submenu's item closes both menus). */
  const chooseItem = (page, label) =>
    page.evaluate(
      (l) => window.__bt.all(`[data-menu-item][data-label="${l}"]`).at(-1)?.click(),
      label,
    );

  const PRESETS = [
    { label: "Mini", cols: 1, rows: 1 },
    { label: "Std", cols: 1, rows: 2 },
    { label: "Huge", cols: 2, rows: 2 },
  ];

  for (const shell of SHELLS) {
    const tag = shell.id;

    await block("S1", shell, { tiles: { presets: PRESETS } }, async (page, { a }) => {
      const items = await menuOn(page, a, "Size of A");
      R.record(
        `${tag} S1 custom presets: the Size submenu lists Mini, Std, Huge, Std checked, no Reset`,
        J(items) ===
          J([
            { label: "Mini", checked: false },
            { label: "Std", checked: true },
            { label: "Huge", checked: false },
          ]),
        J(items),
      );
    });

    await block("S2", shell, { tiles: { presets: PRESETS } }, async (page, { a }) => {
      await watchSetTile(page);
      await menuOn(page, a, "Size of A");
      await chooseItem(page, "Huge");
      const big = await tileAt(page, a, "2x2");
      const calls = await setTileCalls(page);
      const items = await menuOn(page, a, "Size of A");
      R.record(
        `${tag} S2 choosing Huge makes one setTile {2, 2}; reopened, Huge is checked and Reset to default shows`,
        !!big &&
          J(calls) === J([{ cardId: a, cols: 2, rows: 2 }]) &&
          items.find((i) => i.label === "Huge")?.checked === true &&
          items.at(-1)?.label === "Reset to default",
        J({ calls, items }),
      );
      await chooseItem(page, "Reset to default");
      const back = await tileAt(page, a, "1x2");
      const stored = await page.evaluate((id) => {
        const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
        return find(window.__bt.store().getState().tree)?.tile ?? null;
      }, a);
      R.record(
        `${tag} S2 Reset to default returns the tile to 1x2 and clears CardNode.tile`,
        !!back && stored === null,
        J({ back, stored }),
      );
    });

    for (const [id, tiles] of [
      ["S3", { presets: [] }],
      ["S3b", { resize: { menu: false } }],
    ]) {
      await block(id, shell, { tiles }, async (page, { a }) => {
        const items = await menuOn(page, a);
        R.record(
          `${tag} ${id} ${J(tiles)}: the card menu has no Size item`,
          items.includes("Rename") && !items.includes("Size"),
          J(items),
        );
      });
    }

    await block("C1", shell, {}, async (page, { box }) => {
      const text = "Line of note text. ".repeat(7);
      const r = await call(page, "workspace.card.create", {
        parentId: box,
        type: "note",
        title: "N",
        data: { text },
      });
      if (r.isError) throw new Error(`create note: ${r.text}`);
      const note = r.data.id;
      const lines = () =>
        page.evaluate(() =>
          Number(window.__bt.all("[data-note-lines]")[0]?.getAttribute("data-note-lines") ?? 0),
        );
      const regular = await until(async () => {
        const n = await lines();
        return n > 0 ? n : undefined;
      });
      const linesAt = async (cols, rows, better) => {
        await call(page, "workspace.card.setTile", { cardId: note, cols, rows });
        await tileAt(page, note, `${cols}x${rows}`);
        return until(async () => {
          const n = await lines();
          return n > 0 && better(n) ? n : undefined;
        });
      };
      const one = await linesAt(1, 1, (n) => n < (regular ?? 0));
      const three = await linesAt(1, 3, (n) => n > (regular ?? Infinity));
      R.record(
        `${tag} C1 a note tile clamps to more lines as it grows: 1×1 < 1×2 < 1×3 (ctx.tile.height)`,
        !!regular && !!one && !!three,
        J({ one, regular, three }),
      );
    });
  }
}

await bentoBlocks();

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
