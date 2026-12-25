/**
 * Tile shapes (decisions 257–258; spec 02-card-types §1, 05-shell §1.6.1 and §3.1, 03-views §1.1,
 * DS §2.4.2) on every shell of `shellHosts()` (E2E_SHELL, else `react` and `wc`), with the fixture
 * type `fxts-shape` (fixtures/tiles/types.ts: every shape, default `circle`) beside a plain
 * container tile. [SHAPE] checks:
 * H1 the type's default shape: the frame carries `data-tile-shape="circle"`, its `::before`
 * draws the ellipse (`border-radius: 50%`), its padding insets the content, `ctx.tile` gives
 * `shape: "circle"` and a safe box with every inset above 0; the container tile is `rect` with
 * no surface layer and no padding.
 * H2 the view box lies inside the safe box `ctx.tile.safe` (within 1px).
 * H3 hit area: a point at the frame's corner, outside the ellipse, is not the tile; its centre is.
 * H4 `workspace.card.setTile {shape: "hexagon"}` draws a `clip-path` polygon, stores
 * `CardNode.tile.shape`, which survives a reload.
 * H5 the Size submenu lists the presets then Circle, Rectangle, Pill, Hexagon as radios, Circle
 * checked; choosing Pill makes one setTile `{cardId, shape: "pill"}` and draws the pill.
 * H6 a shape outside the type's `tileShapes` is refused `invalidArguments` (the container).
 * H7 keyboard focus on a shaped tile shows its ring along the shape (`::after` displayed).
 * H8 a screenshot of the four shapes side by side, `out/tile-shapes-<shell>.png`.
 *
 * Usage: npm run test:e2e -- tile-shapes-criteria   (env: ONLY=H1,H5,...; E2E_SHELL; DEBUG=1)
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { consoleCheck, createReporter, J, launch, OUT, sleep } from "./lib.mjs";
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

const R = createReporter("tile-shapes-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const SHELLS = shellHosts();
const log = [];
const browser = await launch();
mkdirSync(OUT, { recursive: true });

const CHILDREN = [
  ["S", "fxts-shape"],
  ["A", "container"],
];

/** Runs `body` on a fresh seeded page of `shell`; a throw is a failed `<id> setup/flow`. */
async function block(id, shell, body, { tiles, children = CHILDREN } = {}) {
  if (!want(id)) return;
  let c;
  try {
    c = await openTiles(browser, log, shell, { tiles });
    await body(c.page, await seedBento(c.page, children), c);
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

/** Whether every inset of a safe box is above 0. */
const insetAll = (safe) =>
  !!safe && safe.top > 0 && safe.right > 0 && safe.bottom > 0 && safe.left > 0;

for (const shell of SHELLS) {
  const tag = shell.id;

  await block("H1", shell, async (page, { ids }) => {
    const s = await tileWhen(page, ids.S, (t) => t.ctxTile?.shape === "circle");
    const a = await info(page, ids.A);
    R.record(
      `${tag} H1 the type's default circle: data-tile-shape, ::before 50% radius, padded, ctx.tile.shape circle with a safe box; the container tile is rect, no surface, no padding`,
      !!s &&
        s.shape === "circle" &&
        s.before.radius === "50%" &&
        s.padding.top > 0 &&
        s.padding.left > 0 &&
        insetAll(s.ctxTile?.safe) &&
        s.ctxTile?.breakpoint === "base" &&
        a?.shape === "rect" &&
        (a.before.content === "none" || a.before.content === "normal") &&
        a.padding.top === 0,
      J({ s, a }),
    );
  });

  await block("H2", shell, async (page, { ids }) => {
    const s = await tileWhen(page, ids.S, (t) => insetAll(t.ctxTile?.safe) && !!t.view);
    const inside =
      !!s?.view &&
      s.view.x >= s.box.x + s.ctxTile.safe.left - 1 &&
      s.view.y >= s.box.y + s.ctxTile.safe.top - 1 &&
      s.view.x + s.view.width <= s.box.x + s.box.width - s.ctxTile.safe.right + 1 &&
      s.view.y + s.view.height <= s.box.y + s.box.height - s.ctxTile.safe.bottom + 1;
    R.record(
      `${tag} H2 the view box lies inside ctx.tile.safe`,
      inside,
      J({ box: s?.box, view: s?.view, safe: s?.ctxTile?.safe }),
    );
  });

  await block("H3", shell, async (page, { ids }) => {
    const s = await tileWhen(page, ids.S, (t) => t.shape === "circle");
    const at = (dx, dy) =>
      page.evaluate(
        ([id, x, y]) => window.__ts.hits(id, x, y),
        [ids.S, s.box.x + dx, s.box.y + dy],
      );
    const corner = s ? await at(4, 4) : true;
    const centre = s ? await at(s.box.width / 2, s.box.height / 2) : false;
    R.record(
      `${tag} H3 the hit area is the shape: the frame's corner is not the tile, its centre is`,
      !!s && !corner && centre && s.pointerEvents === "none",
      J({ corner, centre, pointerEvents: s?.pointerEvents }),
    );
  });

  await block("H4", shell, async (page, { ids }) => {
    const r = await call(page, "workspace.card.setTile", { cardId: ids.S, shape: "hexagon" });
    const hex = await tileWhen(page, ids.S, (t) => t.shape === "hexagon");
    const stored = (await nodeOf(page, ids.S))?.tile ?? null;
    await sleep(800);
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => !!window.__ts?.store()?.getState(), null, { timeout: 15000 });
    const again = await until(async () => (await nodeOf(page, ids.S))?.tile ?? undefined);
    R.record(
      `${tag} H4 setTile {shape: hexagon} draws a clip-path polygon, stores tile.shape and survives a reload`,
      !r.isError &&
        r.data?.shape === "hexagon" &&
        /polygon/.test(hex?.before.clip ?? "") &&
        stored?.shape === "hexagon" &&
        again?.shape === "hexagon",
      J({ r: r.data, clip: hex?.before.clip, stored, again }),
    );
  });

  await block("H5", shell, async (page, { ids }) => {
    await watchSetTile(page);
    const { items } = await sizeMenu(page, ids.S, "Size of S");
    const shapes = items.filter((i) =>
      ["Circle", "Rectangle", "Pill", "Hexagon"].includes(i.label),
    );
    await chooseItem(page, "Pill");
    const pill = await tileWhen(page, ids.S, (t) => t.shape === "pill");
    const calls = await setTileCalls(page);
    R.record(
      `${tag} H5 the Size submenu lists Circle, Rectangle, Pill, Hexagon radios after the presets, Circle checked; Pill makes one setTile {shape: pill}`,
      J(shapes.map((i) => i.label)) === J(["Circle", "Rectangle", "Pill", "Hexagon"]) &&
        shapes.every((i) => i.role === "menuitemradio") &&
        shapes.find((i) => i.checked)?.label === "Circle" &&
        items.findIndex((i) => i.label === "Circle") >
          items.findIndex((i) => i.label === "Small") &&
        J(calls) === J([{ cardId: ids.S, shape: "pill" }]) &&
        !!pill &&
        pill.before.radius !== "0px",
      J({ items, calls, radius: pill?.before.radius }),
    );
  });

  await block("H6", shell, async (page, { ids }) => {
    const r = await call(page, "workspace.card.setTile", { cardId: ids.A, shape: "circle" });
    const a = await info(page, ids.A);
    R.record(
      `${tag} H6 a shape outside tileShapes is refused invalidArguments; the tile stays rect`,
      r.isError && r.code === "invalidArguments" && a?.shape === "rect",
      J({ r, shape: a?.shape }),
    );
  });

  await block("H7", shell, async (page, { ids }) => {
    await tileWhen(page, ids.S, (t) => t.shape === "circle");
    const before = (await info(page, ids.S))?.after.display;
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift");
    await tileLoc(page, ids.S).focus();
    const ring = await tileWhen(page, ids.S, (t) => t.after.display === "block");
    R.record(
      `${tag} H7 keyboard focus shows the ring along the shape (::after 50% radius displayed), hidden before`,
      before === "none" && !!ring && ring.after.radius === "50%",
      J({ before, after: ring?.after }),
    );
  });

  await block(
    "H8",
    shell,
    async (page, { ids }) => {
      await call(page, "workspace.card.setTile", { cardId: ids.R, shape: "rect" });
      await call(page, "workspace.card.setTile", {
        cardId: ids.P,
        cols: 2,
        rows: 1,
        shape: "pill",
      });
      await call(page, "workspace.card.setTile", { cardId: ids.H, shape: "hexagon" });
      await tileWhen(page, ids.H, (t) => t.shape === "hexagon");
      await tileWhen(page, ids.P, (t) => t.shape === "pill" && t.span === "2x1");
      const path = join(OUT, `tile-shapes-${tag}.png`);
      await page.locator("main [data-tile-grid]").first().screenshot({ path });
      R.record(`${tag} H8 a screenshot of the four shapes: ${path}`, existsSync(path), path);
    },
    {
      tiles: { fit: "none" },
      children: [
        ["C", "fxts-shape"],
        ["R", "fxts-shape"],
        ["P", "fxts-shape"],
        ["H", "fxts-shape"],
      ],
    },
  );
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
