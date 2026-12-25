/**
 * Responsive spans (decisions 259–260; spec 02-card-types §1, 05-shell §1.6.2 and §3.1,
 * 07-commands) on every shell of `shellHosts()` (E2E_SHELL, else `react` and `wc`), the mount
 * option `tiles.breakpoints` set to `{ sm: 300, lg: 900 }` (`fit: "none"`), with the fixture type
 * `fxts-shape` (fixtures/tiles/types.ts: 1×2, 2×2 at `lg`) and a container tile. A wide viewport
 * (1500) puts the stage grid at `lg`, a narrow one (760) at `sm`. [RESP] checks:
 * B1 the grid carries `data-tile-breakpoint` `lg` when wide and `sm` after the window narrows;
 * without the option it carries none and calls carry no breakpoint (B1b).
 * B2 a window resize switches spans: the type's `lg` span 2×2 when wide, its base 1×2 when narrow;
 * `ctx.tile.breakpoint` follows.
 * B3 `workspace.card.setTile` without a breakpoint lands on the active one: wide, 3×1 goes to
 * `tile.bp.lg` (result `breakpoint: "lg"`); narrowed, the tile is still 1×2.
 * B4 the Size item reads "For this width"; at `sm` choosing Wide makes one setTile with
 * `breakpoint: "sm"`, stored in `tile.bp.sm`, while the `lg` entry stays.
 * B5 the resize handle's Shift+→ makes one setTile with the active `breakpoint`.
 * B6 a breakpoint's `maxCols` caps the span there: `sm` with `maxCols: 1` draws a 2-column tile
 * one column wide.
 *
 * Usage: npm run test:e2e -- tiles-responsive-criteria   (env: ONLY=B1,B4,...; E2E_SHELL; DEBUG=1)
 */
import { consoleCheck, createReporter, frames, J, launch } from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";
import {
  call,
  chooseItem,
  info,
  nodeOf,
  openTiles,
  seedBento,
  setTileCalls,
  sizeMenu,
  tileLoc,
  tileWhen,
  until,
  watchSetTile,
} from "./tileFixture.mjs";

const R = createReporter("tiles-responsive-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const SHELLS = shellHosts();
const log = [];
const browser = await launch();

const WIDE = 1500;
const NARROW = 760;
const BREAKPOINTS = { sm: 300, lg: 900 };
const TILES = { fit: "none", breakpoints: BREAKPOINTS };

/** Runs `body` on a fresh seeded wide page of `shell`; a throw is a failed `<id> setup/flow`. */
async function block(id, shell, body, tiles = TILES) {
  if (!want(id)) return;
  let c;
  try {
    c = await openTiles(browser, log, shell, { tiles, width: WIDE });
    const seeded = await seedBento(c.page, [
      ["S", "fxts-shape"],
      ["A", "container"],
    ]);
    await body(c.page, seeded);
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

/** Sets the viewport's width and waits two frames. */
async function widthTo(page, width) {
  await page.setViewportSize({ width, height: 900 });
  await frames(page, 3);
}

for (const shell of SHELLS) {
  const tag = shell.id;

  await block("B1", shell, async (page, { ids }) => {
    const wide = await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "lg");
    await widthTo(page, NARROW);
    const narrow = await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "sm");
    R.record(
      `${tag} B1 the grid is at lg when wide and at sm once the window narrows (data-tile-breakpoint)`,
      !!wide && !!narrow,
      J({ wide: wide?.gridWidth, narrow: narrow?.gridWidth, at: narrow?.gridBreakpoint }),
    );
  });

  await block(
    "B1b",
    shell,
    async (page, { ids }) => {
      await watchSetTile(page);
      const a = await info(page, ids.A);
      await tileLoc(page, ids.A).hover();
      await tileLoc(page, ids.A).locator("[data-tile-resize]").focus();
      await page.keyboard.press("Shift+ArrowRight");
      await tileWhen(page, ids.A, (t) => t.span === "2x2");
      const calls = await setTileCalls(page);
      R.record(
        `${tag} B1b without tiles.breakpoints the grid carries no breakpoint and the handle's call none`,
        a?.gridBreakpoint === null && J(calls) === J([{ cardId: ids.A, cols: 2, rows: 2 }]),
        J({ at: a?.gridBreakpoint, calls }),
      );
    },
    { fit: "none" },
  );

  await block("B2", shell, async (page, { ids }) => {
    const wide = await tileWhen(
      page,
      ids.S,
      (t) => t.span === "2x2" && t.ctxTile?.breakpoint === "lg",
    );
    await widthTo(page, NARROW);
    const narrow = await tileWhen(
      page,
      ids.S,
      (t) => t.span === "1x2" && t.ctxTile?.breakpoint === "sm",
    );
    await widthTo(page, WIDE);
    const back = await tileWhen(page, ids.S, (t) => t.span === "2x2");
    R.record(
      `${tag} B2 a window resize switches spans: the type's lg 2x2 wide, its base 1x2 at sm, 2x2 again; ctx.tile.breakpoint follows`,
      !!wide && !!narrow && !!back && wide.breakpoint === "lg" && narrow.breakpoint === "sm",
      J({ wide: wide?.span, narrow: narrow?.span, back: back?.span }),
    );
  });

  await block("B3", shell, async (page, { ids }) => {
    await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "lg");
    const r = await call(page, "workspace.card.setTile", { cardId: ids.A, cols: 3, rows: 1 });
    const wide = await tileWhen(page, ids.A, (t) => t.span === "3x1");
    const stored = (await nodeOf(page, ids.A))?.tile ?? null;
    await widthTo(page, NARROW);
    const narrow = await tileWhen(
      page,
      ids.A,
      (t) => t.gridBreakpoint === "sm" && t.span === "1x2",
    );
    R.record(
      `${tag} B3 setTile without a breakpoint lands on the active lg (tile.bp.lg 3x1); narrowed to sm the tile is still 1x2`,
      !r.isError &&
        r.data?.breakpoint === "lg" &&
        !!wide &&
        J(stored) === J({ cols: 1, rows: 2, bp: { lg: { cols: 3, rows: 1 } } }) &&
        !!narrow,
      J({ r: r.data, stored, narrow: narrow?.span }),
    );
  });

  await block("B4", shell, async (page, { ids }) => {
    await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "lg");
    await call(page, "workspace.card.setTile", { cardId: ids.A, cols: 3, rows: 1 });
    await widthTo(page, NARROW);
    await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "sm");
    await watchSetTile(page);
    const { size } = await sizeMenu(page, ids.A, "Size of A");
    await chooseItem(page, "Wide");
    const stored = await until(async () => {
      const tile = (await nodeOf(page, ids.A))?.tile;
      return tile?.bp?.sm ? tile : undefined;
    });
    const calls = await setTileCalls(page);
    R.record(
      `${tag} B4 the Size item reads "For this width"; at sm Wide makes one setTile {breakpoint: sm} into tile.bp.sm, the lg entry kept`,
      /For this width/.test(size) &&
        J(calls) === J([{ cardId: ids.A, cols: 2, rows: 2, breakpoint: "sm" }]) &&
        J(stored?.bp?.sm) === J({ cols: 2, rows: 2 }) &&
        J(stored?.bp?.lg) === J({ cols: 3, rows: 1 }),
      J({ size, calls, stored }),
    );
  });

  await block("B5", shell, async (page, { ids }) => {
    await tileWhen(page, ids.A, (t) => t.gridBreakpoint === "lg");
    await watchSetTile(page);
    await tileLoc(page, ids.A).hover();
    await tileLoc(page, ids.A).locator("[data-tile-resize]").focus();
    await page.keyboard.press("Shift+ArrowRight");
    const two = await tileWhen(page, ids.A, (t) => t.span === "2x2");
    const calls = await setTileCalls(page);
    R.record(
      `${tag} B5 the resize handle's Shift+→ makes one setTile at the active breakpoint (lg)`,
      !!two && J(calls) === J([{ cardId: ids.A, cols: 2, rows: 2, breakpoint: "lg" }]),
      J({ calls }),
    );
  });

  await block(
    "B6",
    shell,
    async (page, { ids }) => {
      await call(page, "workspace.card.setTile", {
        cardId: ids.A,
        cols: 2,
        rows: 2,
        breakpoint: "base",
      });
      await widthTo(page, NARROW);
      const narrow = await tileWhen(
        page,
        ids.A,
        (t) => t.gridBreakpoint === "sm" && t.span === "1x2",
      );
      R.record(
        `${tag} B6 sm's maxCols 1 draws a 2-column tile one column wide`,
        !!narrow,
        J({ span: narrow?.span }),
      );
    },
    { fit: "none", breakpoints: { sm: { min: 300, maxCols: 1 }, lg: 900 } },
  );
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
