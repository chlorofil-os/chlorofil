/**
 * The `canvas` layout (decisions 254–256; spec 03-views §3.1, 05-shell §1.7). A container P in the
 * `canvas` layout on the stage with children A, B, C, made and moved through the command registry
 * and the move handles, read through the DOM contract only (`data-canvas`, `data-canvas-item`,
 * `data-canvas-x` / `-y` / `-z`, `data-canvas-auto`, `data-canvas-move`), so the suite runs on any
 * shell host (`suiteShell`, E2E_SHELL).
 *
 * K1 unplaced children are auto-placed in tree order (cells 0,0 · 1,0 · 2,0), drawn at those grid
 * lines, with a move handle each; K2 `workspace.card.setPosition` stores the cell in P's
 * `layoutOptions.positions` and the tile is drawn at it, no longer auto-placed; K3 a tile placed on
 * another overlaps it and stacks above it (`z` raised); K4 a drag of the move handle moves the
 * tile by whole cells and the release stores the cell; K5 Escape during a drag cancels it; K6
 * arrows on the focused handle step one cell, Shift+arrows four (held at 0), the handle keeps
 * focus; K7 the cells survive a reload; K8 a cell set in one profile reaches a second profile of
 * the same backend workspace by sync, and a key move there comes back (the contract fake,
 * L0–L3; the React host on the backend-dev build, the others on their host page with
 * `?backend=`); K9 a docked child's tile is the docked placeholder (05-shell §1.4) at its cell.
 *
 * Runs on the dev server (BASE_URL, the one setup.mjs starts).
 * Usage: npm run test:e2e -- canvas-criteria   (env: ONLY=K1,K2,..., DEBUG=1, E2E_SHELL=<host>)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BUILDS,
  REPO,
  appUrl,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  freePort,
  J,
  launch,
  registryCall,
  serveBuild,
  settleStage,
  suiteShell,
  untilWith,
} from "./lib.mjs";

const SHELL = await suiteShell(["react", "wc"]);
const R = createReporter("canvas-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);

const log = [];
const browser = await launch();
const until = untilWith({ timeout: 4000 });
const REGISTRY =
  "window.__chlorofil?.registry ?? document.querySelector('chlorofil-workspace')?.commands";
const call = registryCall({ registry: REGISTRY, key: "s" });

/** Waits until the page's registry is there. */
const registryReady = (page) =>
  page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 15000 },
  );

/** A fresh context and page (empty storage) at `url`, the registry ready. */
async function fresh(url = appUrl()) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  captureConsole(page, log);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(url, { waitUntil: "load" });
  await settleStage(page);
  await registryReady(page);
  return { context, page };
}

/** Creates a card through `workspace.card.create`; returns its id. */
async function create(page, parentId, title, type = "container", data) {
  const r = await call(page, "workspace.card.create", {
    parentId,
    title,
    type,
    ...(data === undefined ? {} : { data }),
  });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.s.id;
}

/** A fresh page with canvas P under the root holding A, B, C; P on the stage, its tiles drawn. */
async function canvasStage() {
  const { context, page } = await fresh();
  const p = await create(page, "root", "Board", "container", { layout: "canvas" });
  const ids = [];
  for (const t of ["Alpha", "Bravo", "Charlie"]) ids.push(await create(page, p, t));
  await call(page, "workspace.nav.focus", { cardId: p });
  await until(async () => (await items(page)).length === 3);
  await frames(page, 2);
  return { context, page, p, ids };
}

/** The drawn canvas items, in DOM order: id, stored position, auto flag, grid lines, z-index. */
const items = (page) =>
  page.locator("main [data-canvas] [data-canvas-item]").evaluateAll((els) =>
    els.map((e) => {
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      return {
        id: e.getAttribute("data-canvas-item"),
        x: Number(e.getAttribute("data-canvas-x")),
        y: Number(e.getAttribute("data-canvas-y")),
        z: Number(e.getAttribute("data-canvas-z")),
        auto: e.hasAttribute("data-canvas-auto"),
        col: s.gridColumnStart,
        row: s.gridRowStart,
        zIndex: s.zIndex,
        transform: e.style.transform,
        handle: e.querySelectorAll("[data-canvas-move]").length,
        box: { left: r.left, top: r.top, width: r.width, height: r.height },
      };
    }),
  );
const itemOf = async (page, id) => (await items(page)).find((i) => i.id === id) ?? null;
/** The item of `id` once it is drawn at `x`, `y` (polls), else its last read. */
const itemAt = async (page, id, x, y, timeout = 4000) =>
  (await until(async () => {
    const i = await itemOf(page, id);
    return i && i.x === x && i.y === y && !i.auto ? i : null;
  }, timeout)) ?? (await itemOf(page, id));
/** P's stored `layoutOptions.positions`. */
const positions = async (page, p) =>
  (await call(page, "workspace.card.get", { cardId: p })).s?.data?.layoutOptions?.positions ?? {};
/** The canvas's cell pitch in px: column + column gap, row + row gap. */
const pitch = (page) =>
  page
    .locator("main [data-canvas]")
    .first()
    .evaluate((e) => {
      const s = getComputedStyle(e);
      const first = (v) => parseFloat(v.split(" ")[0] ?? "");
      return {
        x: first(s.gridTemplateColumns) + (parseFloat(s.columnGap) || 0),
        y: first(s.gridTemplateRows) + (parseFloat(s.rowGap) || 0),
      };
    });
const handle = (page, id) => page.locator(`main [data-canvas-move="${id}"]`).first();
/** The `data-canvas-move` of the focused element, through shadow roots. */
const focusedHandle = (page) =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a?.getAttribute("data-canvas-move") ?? null;
  });

/** Presses on `id`'s move handle and moves the pointer by `dx`, `dy` cells, not yet released. */
async function dragBy(page, id, dx, dy) {
  const step = await pitch(page);
  await page.locator(`main [data-canvas-item="${id}"]`).first().hover();
  const box = await handle(page, id).boundingBox();
  if (!box) throw new Error(`no move handle for ${id}`);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + (dx * step.x) / 2, y + (dy * step.y) / 2, { steps: 4 });
  await page.mouse.move(x + dx * step.x, y + dy * step.y, { steps: 4 });
  await frames(page, 2);
}

async function criterion(id, body) {
  if (!want(id)) return;
  try {
    await body();
  } catch (e) {
    R.record(
      `${id} (threw)`,
      false,
      String(e?.stack ?? e)
        .split("\n")
        .slice(0, 3)
        .join(" | "),
    );
  }
}

/** One canvas stage the checks K1–K7 share, in order. */
let shared = null;
const stage = async () => (shared ??= await canvasStage());

await criterion("K1", async () => {
  const { page, ids } = await stage();
  const got = await items(page);
  const cells = got.map((i) => [i.id, i.x, i.y, i.auto, i.col, i.row, i.handle]);
  const expected = ids.map((id, n) => [id, n, 0, true, String(n + 1), "1", 1]);
  R.record(
    "K1 unplaced children are auto-placed in tree order at cells 0,0 · 1,0 · 2,0, drawn at those grid lines, a move handle each",
    J(cells) === J(expected),
    J(cells),
  );
});

await criterion("K2", async () => {
  const { page, p, ids } = await stage();
  const [a] = ids;
  const r = await call(page, "workspace.card.setPosition", { cardId: a, x: 3, y: 1 });
  const drawn = await itemAt(page, a, 3, 1);
  const stored = await positions(page, p);
  R.record(
    "K2 setPosition stores the cell in layoutOptions.positions and the tile is drawn at grid line 4 / 2, not auto-placed",
    !r.isError &&
      J(r.s) === J({ id: a, x: 3, y: 1, z: 0 }) &&
      J(stored[a]) === J({ x: 3, y: 1, z: 0 }) &&
      drawn?.col === "4" &&
      drawn?.row === "2" &&
      drawn?.auto === false,
    J({ r: r.s ?? r.text, stored, drawn }),
  );
});

await criterion("K3", async () => {
  const { page, ids } = await stage();
  const [a, b] = ids;
  const r = await call(page, "workspace.card.setPosition", { cardId: b, x: 3, y: 1 });
  let top = await itemAt(page, b, 3, 1);
  let under = await itemOf(page, a);
  const overlaps = () =>
    top &&
    under &&
    Math.abs(top.box.left - under.box.left) < 1 &&
    Math.abs(top.box.top - under.box.top) < 1;
  await until(async () => {
    [top, under] = [await itemOf(page, b), await itemOf(page, a)];
    return overlaps();
  }, 2000);
  const overlap = overlaps();
  R.record(
    "K3 a tile placed on another overlaps it and stacks above it (z raised to 1)",
    !r.isError &&
      r.s?.z === 1 &&
      top?.z === 1 &&
      Number(top?.zIndex) > Number(under?.zIndex) &&
      !!overlap,
    J({ top, under }),
  );
});

await criterion("K4", async () => {
  const { page, p, ids } = await stage();
  const [a] = ids;
  await call(page, "workspace.card.setPosition", { cardId: a, x: 0, y: 2 });
  await itemAt(page, a, 0, 2);
  await dragBy(page, a, 1, 1);
  const moving = await itemOf(page, a);
  await page.mouse.up();
  const drawn = await itemAt(page, a, 1, 3);
  const stored = await positions(page, p);
  R.record(
    "K4 dragging the move handle by one column and row moves the tile by whole cells and the release stores 1,3",
    !!moving?.transform &&
      drawn?.x === 1 &&
      drawn?.y === 3 &&
      drawn?.transform === "" &&
      stored[a]?.x === 1 &&
      stored[a]?.y === 3,
    J({ moving: moving?.transform, drawn, stored: stored[a] }),
  );
});

await criterion("K5", async () => {
  const { page, p, ids } = await stage();
  const [a] = ids;
  const before = await positions(page, p);
  await dragBy(page, a, 1, 0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await frames(page, 4);
  const drawn = await itemOf(page, a);
  const after = await positions(page, p);
  const onStage = await page.locator("main").first().getAttribute("data-chlorofil-card");
  R.record(
    "K5 Escape during a drag cancels it: the tile stays at 1,3, no transform, nothing stored, P still on the stage",
    drawn?.x === 1 &&
      drawn?.y === 3 &&
      drawn?.transform === "" &&
      J(after[a]) === J(before[a]) &&
      onStage === p,
    J({ drawn, before: before[a], after: after[a], onStage }),
  );
});

await criterion("K6", async () => {
  const { page, p, ids } = await stage();
  const [a] = ids;
  await handle(page, a).focus();
  await page.keyboard.press("ArrowRight");
  const right = await itemAt(page, a, 2, 3);
  await page.keyboard.press("Shift+ArrowUp");
  const up = await itemAt(page, a, 2, 0);
  await page.keyboard.press("Shift+ArrowDown");
  const down = await itemAt(page, a, 2, 4);
  const focus = await focusedHandle(page);
  const stored = await positions(page, p);
  R.record(
    "K6 → steps one cell (2,3), Shift+↑ four held at 0 (2,0), Shift+↓ four (2,4); the handle keeps focus",
    right?.x === 2 &&
      right?.y === 3 &&
      up?.y === 0 &&
      down?.y === 4 &&
      focus === a &&
      stored[a]?.x === 2 &&
      stored[a]?.y === 4,
    J({ right, up: up?.y, down: down?.y, focus, stored: stored[a] }),
  );
});

await criterion("K7", async () => {
  const { page, p, ids } = await stage();
  const [a, b, c] = ids;
  const before = await items(page);
  await frames(page, 4);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await registryReady(page);
  await until(async () => (await items(page)).length === 3, 8000);
  const after = await items(page);
  const pick = (list) =>
    list.map((i) => [i.id, i.x, i.y, i.z, i.auto]).sort((m, n) => String(m[0]).localeCompare(n[0]));
  const onStage = await page.locator("main").first().getAttribute("data-chlorofil-card");
  const shape = pick(after);
  R.record(
    "K7 after a reload every tile is drawn at its stored cell and z (A 2,4 · B 3,1 · C auto)",
    onStage === p &&
      J(shape) === J(pick(before)) &&
      after.find((i) => i.id === a)?.y === 4 &&
      after.find((i) => i.id === b)?.x === 3 &&
      after.find((i) => i.id === c)?.auto === true,
    J({ onStage, after: shape }),
  );
});

if (shared) await shared.context.close();

await criterion("K9", async () => {
  const { context, page, ids } = await canvasStage();
  const [a, b] = ids;
  await call(page, "ui.card.dock", { cardId: a });
  const read = (id) =>
    page
      .locator(`main [data-canvas-item="${id}"]`)
      .first()
      .evaluate((item) => {
        const all = (root) =>
          [...root.querySelectorAll("*")].flatMap((el) => [
            el,
            ...(el.shadowRoot ? all(el.shadowRoot) : []),
          ]);
        const els = all(item);
        return {
          docked: els.filter((el) => el.hasAttribute("data-docked-tile")).length,
          views: els.filter((el) => el.getAttribute("data-size") === "thumbnail").length,
          handles: els.filter((el) => el.hasAttribute("data-canvas-move")).length,
        };
      });
  await until(async () => (await read(a)).docked === 1);
  const [dockedTile, otherTile] = [await read(a), await read(b)];
  await call(page, "ui.card.undock", { cardId: a });
  await until(async () => (await read(a)).docked === 0);
  const undocked = await read(a);
  await context.close();
  R.record(
    "K9 a docked child's canvas tile is the docked placeholder at its cell, with its move handle and no second live view; Undock brings the tile back",
    J(dockedTile) === J({ docked: 1, views: 0, handles: 1 }) &&
      otherTile.docked === 0 &&
      undocked.docked === 0,
    J({ dockedTile, otherTile, undocked }),
  );
});

/* ------------------------------------------------------------------ sync (K8) */

const WS = "6c1e0c1a-2b3c-4d5e-8f90-a1b2c3d4e5c8";
const P = "00000000-0000-4000-8000-00000000c0a1";
const A = "00000000-0000-4000-8000-00000000c0a2";
const B = "00000000-0000-4000-8000-00000000c0a3";

/** The contract fake (L0–L3) on `port`; resolves to its process once it listens. */
function startFake(port) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      join(REPO, "contract", "fake", "server.mjs"),
      "--port",
      String(port),
      "--levels",
      "L0,L1,L2,L3",
    ]);
    const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
    child.stdout.on("data", (chunk) => {
      for (const line of String(chunk).split("\n").filter(Boolean)) {
        if (process.env.DEBUG) console.log(`fake: ${line}`);
        if (line.startsWith("listening")) {
          clearTimeout(timer);
          resolve(child);
        }
      }
    });
  });
}

const node = (id, title, data = {}, children = []) => ({
  id,
  title,
  type: "container",
  data,
  autoTitle: false,
  capabilities: {},
  children,
});

await criterion("K8", async () => {
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fake = await startFake(port);
  const app = SHELL.id === "react" ? await serveBuild(join(BUILDS, "backend-dev")) : null;
  const contexts = [];
  try {
    const seed = {
      tree: {
        id: "root",
        title: "Workspace",
        type: "container",
        data: {},
        autoTitle: false,
        capabilities: { canDelete: false, canResize: false, canMove: false },
        children: [node(P, "Board", { layout: "canvas" }, [node(A, "Alpha"), node(B, "Bravo")])],
      },
    };
    const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-None-Match": "*" },
      body: J(seed),
    });
    if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
    const query = `?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=1`;
    const url = app ? `${app.url}${query}` : appUrl(query);
    const one = await fresh(url);
    const two = await fresh(url);
    contexts.push(one.context, two.context);
    for (const { page } of [one, two]) {
      await call(page, "workspace.nav.focus", { cardId: P });
      await until(async () => (await items(page)).length === 2, 8000);
    }
    const set = await call(one.page, "workspace.card.setPosition", { cardId: A, x: 4, y: 2 });
    const there = await itemAt(two.page, A, 4, 2, 15000);
    await handle(two.page, B).focus();
    await two.page.keyboard.press("Shift+ArrowRight");
    const back = await itemAt(one.page, B, 4, 0, 15000);
    R.record(
      `K8 a cell set in one profile is drawn in a second profile of the backend workspace after sync, and a key move there comes back (${SHELL.id})`,
      !set.isError && there?.x === 4 && there?.y === 2 && back?.x === 4 && back?.y === 0,
      J({ set: set.s ?? set.text, there, back }),
    );
  } finally {
    for (const context of contexts) await context.close();
    await app?.close();
    fake.kill("SIGTERM");
  }
});

consoleCheck(R, log);
await browser.close();
R.finish();
