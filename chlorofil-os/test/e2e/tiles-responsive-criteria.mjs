/**
 * Spans per breakpoint (decisions 259–260; spec 05-shell §1.6.2) with `tiles.breakpoints` at `{ sm:
 * 300, lg: 900 }`: a 1500px viewport puts the stage grid at `lg`, a 760px one at `sm`.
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
const SHELLS = shellHosts();
const log = [];
const browser = await launch();

const WIDE = 1500;
const NARROW = 760;
const BREAKPOINTS = { sm: 300, lg: 900 };
const TILES = { fit: "none", breakpoints: BREAKPOINTS };

/** Runs `body` on a fresh seeded wide page of `shell`. */
const block = (id, shell, body, tiles = TILES) =>
  R.block(
    id,
    () => openTiles(browser, log, shell, { tiles, width: WIDE }),
    async ({ page }) =>
      body(
        page,
        await seedBento(page, [
          ["S", "fxts-shape"],
          ["A", "container"],
        ]),
      ),
    `${shell.id} ${id}`,
  );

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
