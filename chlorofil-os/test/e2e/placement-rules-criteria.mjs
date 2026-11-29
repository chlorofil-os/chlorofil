/**
 * Phase 5c — placement rules (plan decision 95). Exit criteria of
 * plan phase 5c: E<n> = exit criterion n (E16 covers the fake's 400; the contract file is
 * `contract:check`, which runs in `npm run check`; `contract:fuzz` is not run here; E21 is
 * `npm run check`). The fixture types (test/e2e/fixtures/placement/types.ts) are bundled with esbuild
 * into an init script (global `__placement`) and registered with the page's own `registerCardType`
 * before the mount: the dev server's /src/main.tsx and /test/e2e/fixtures/host/elements.ts are served
 * with one statement prepended. A `fxpr-fixed` type with `controls.copy: "never"` is registered
 * beside them (E8). Restrictions are seeded through `chlorofil:workspace`. "Tool" =
 * `registry.callTool` with caller `ui`, `assistant` (focus on the root: in scope) and `external`,
 * each expecting the same code. E17–E18 start the contract fake (contract/fake/server.mjs) on a
 * free port; E18's profiles are the backend variant built in development mode
 * (test/e2e/out/builds/backend-dev), which registers the fixture types through
 * `window.__chlorofil.registerCardType`. The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL,
 * else `react` and `wc`; E19 runs on `wc`, the other browser checks on each other shell (any host's
 * mount entry gets the statement prepended), E18 on its build.
 * Usage: npm run test:e2e -- placement-rules-criteria   (env: ONLY=E1,E2,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { extname, join } from "node:path";
import { build as esbuild } from "esbuild";
import {
  BASE_URL,
  BUILDS,
  FIXTURES,
  REPO,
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
  sleep,
  untilWith,
  freePort,
} from "./lib.mjs";
import { host, hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("placement-rules-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/** The shells of this run: E2E_SHELL, else `react` and `wc` (test/e2e/hosts.mjs). */
const SHELLS = shellHosts();

/* ------------------------------------------------------------------ fixture registration */

const BUNDLE = (
  await esbuild({
    entryPoints: [join(FIXTURES, "placement", "types.ts")],
    bundle: true,
    format: "iife",
    globalName: "__placement",
    write: false,
    logLevel: "warning",
  })
).outputFiles[0].text;

const FIXED = `{ type: "fxpr-fixed", label: "Fixed", icon: { name: "folder" }, defaultData: () => ({}),
  isValid: (d) => typeof d === "object" && d !== null, acceptsChildren: false,
  summarize: () => ({ text: "fixed" }), controls: { copy: "never" },
  views: { thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
    full: { mount: () => ({ update() {}, unmount() {} }) } } }`;

/**
 * The init script: the bundle and `__registerPlacement(register)` (fixture types + `fxpr-fixed`).
 */
const INIT = `${BUNDLE}
window.__registerPlacement = (register) => {
  if (window.__placementDone) return;
  window.__placementDone = true;
  __placement.registerPlacementTypes(register);
  register(${FIXED});
};`;

/**
 * Serves `path` (a dev-server module) with the registration prepended, from `core`'s
 * registerCardType.
 */
async function routeEntry(context, pattern, coreOf) {
  await context.route(pattern, async (route) => {
    const source = await (await route.fetch()).text();
    const core = await coreOf(source);
    if (!core) throw new Error("core module URL not found");
    const head = `import { registerCardType as __fxprRegister } from "${core}";\nwindow.__registerPlacement(__fxprRegister);\n`;
    await route.fulfill({
      status: 200,
      contentType: "application/javascript",
      body: head + source,
    });
  });
}
const CORE_RE = /from "(\/src\/core\/index\.ts[^"]*)"/;
const reactEntry = (context) =>
  routeEntry(context, /\/src\/main\.tsx(\?.*)?$/, async (main) => {
    const mount = main.match(/from "(\/src\/mount\.tsx[^"]*)"/)?.[1];
    if (!mount) return null;
    return (await (await fetch(new URL(mount, BASE_URL))).text()).match(CORE_RE)?.[1];
  });
const elementsEntry = (context) =>
  routeEntry(
    context,
    /\/test\/e2e\/fixtures\/host\/elements\.ts(\?.*)?$/,
    async (src) => src.match(CORE_RE)?.[1],
  );
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Any other shell's mount entry (test/e2e/hosts.mjs): the core URL from the entry itself or from the
 * fixture types module it imports (`test/e2e/fixtures/host/types.ts`).
 */
const hostEntry = (context, name) =>
  routeEntry(context, new RegExp(`/${escapeRe(host(name).entry)}(\\?.*)?$`), async (src) => {
    const core = src.match(CORE_RE)?.[1];
    if (core) return core;
    const types = src.match(/from "(\/test\/e2e\/fixtures\/host\/types\.ts[^"]*)"/)?.[1];
    if (!types) return null;
    return (await (await fetch(new URL(types, BASE_URL))).text()).match(CORE_RE)?.[1];
  });
const entryFor = { react: reactEntry, wc: elementsEntry };

/* ------------------------------------------------------------------ seeds */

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
const typed = (type, title, children = []) => card(title, children, { type });
const caps = (capabilities) => ({ capabilities });
const trashCard = (children = []) =>
  card("Trash", children, { type: "trash", data: { retentionDays: 30 }, autoTitle: true });
const ROOT = (children) => ({
  id: "root",
  title: "Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: { canDelete: false, canResize: false, canMove: false },
  children,
});
const seedOf = (children) =>
  J({
    tree: ROOT(children),
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
  });

/** The main seed: one card per restriction (their ids in `S` once built). */
const S = {};
const mainSeed = () => {
  k = 0;
  S.r = card("R", [], caps({ canMoveOut: false }));
  S.s1 = card("S1");
  S.s2 = card("S2");
  S.t = trashCard();
  S.a = card("A", [S.r, S.s1, S.s2, S.t]);
  S.m = card("M", [], caps({ canMove: false }));
  S.m2 = card("M2");
  S.a2 = card("A2", [S.m, S.m2]);
  S.l1 = card("L1");
  S.l2 = card("L2");
  S.l3 = card("L3");
  S.l = card("L", [S.l1, S.l2, S.l3], caps({ canMoveChildren: false }));
  S.k1 = card("K1");
  S.k2 = card("K2");
  S.k = card("K", [S.k1, S.k2], caps({ canMoveChildrenOut: false }));
  S.c = card("C", [], caps({ canAddChildren: false }));
  S.c2a = card("C2a");
  S.c2b = card("C2b");
  S.c2 = card("C2", [S.c2a, S.c2b], caps({ canAddChildren: false }));
  S.col1 = typed("column", "Col1");
  S.col2 = typed("column", "Col2");
  S.col3 = typed("column", "Col3");
  S.b1 = typed("board", "B1", [S.col1, S.col2, S.col3]);
  S.col4 = typed("column", "Col4");
  S.b2 = typed("board", "B2", [S.col4]);
  S.col5 = typed("column", "Col5");
  S.col6 = typed("column", "Col6");
  S.b3 = typed("board", "B3", [S.col5, S.col6]);
  S.x = card("X", [], caps({ canCopy: false }));
  S.xp = card("XP", [S.x]);
  S.n = card("N", [], { type: "note", data: { text: "" } });
  S.a3 = card("A3");
  S.a4 = card("A4");
  S.ph = card("PH");
  S.free = card("Free");
  const seed = seedOf([
    S.a,
    S.a2,
    S.l,
    S.k,
    S.c,
    S.c2,
    S.b1,
    S.b2,
    S.b3,
    S.xp,
    S.n,
    S.a3,
    S.a4,
    S.ph,
    S.free,
  ]);
  for (const key of Object.keys(S)) S[key] = S[key].id;
  return seed;
};
const MAIN = mainSeed();

/* ------------------------------------------------------------------ browser helpers */

let pageN = 0;
async function open({ seed = MAIN, shell = "react", consoleLog = log } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  await context.addInitScript(INIT);
  await context.addInitScript(
    ({ key, value, origin }) => {
      if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
      localStorage.setItem(key, value);
      localStorage.setItem("__pw_seeded__", "1");
    },
    { key: V3_KEY, value: seed, origin: new URL(BASE_URL).origin },
  );
  await (entryFor[shell] ?? ((c) => hostEntry(c, shell)))(context);
  const page = await context.newPage();
  captureConsole(page, consoleLog, `[p${++pageN}] `);
  if (process.env.DEBUG)
    page.on("console", (m) => console.log(`[p${pageN}] ${m.type()} ${m.text()}`));
  await page.goto(BASE_URL + hostPage(shell), {
    waitUntil: "load",
  });
  await settleStage(page);
  await page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 10000 },
  );
  await frames(page, 2);
  return { context, page };
}
/**
 * Runs check `id` in a fresh context: with `elements` (E19) on `wc`, otherwise on every other
 * shell of `SHELLS`, each when the run includes it.
 */
async function block(id, { elements = false, ...opts }, body) {
  if (!want(id)) return;
  for (const { id: shell } of SHELLS.filter((h) => (h.id === "wc") === elements)) {
    let c;
    try {
      c = await open({ ...opts, shell });
      await body(c);
    } catch (e) {
      const tag = shell === (elements ? "wc" : "react") ? id : `${id} [${shell}]`;
      R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

const call = (page, name, args = {}, caller = "ui") =>
  page.evaluate(
    async ([n, a, c]) => {
      const reg =
        window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace").commands;
      const r = await reg.callTool(n, a, c);
      return {
        isError: !!r.isError,
        text: r.content[0]?.text ?? "",
        code: r.structuredContent?.code ?? null,
        params: r.structuredContent?.params ?? null,
        structured: r.structuredContent ?? null,
      };
    },
    [name, args, caller],
  );
/** The same refused call as `ui`, `assistant` and `external`: their codes (and the ui result). */
async function tool3(page, name, args, callers = ["ui", "assistant", "external"]) {
  const results = [];
  for (const caller of callers) {
    if (caller !== "assistant") {
      results.push(await call(page, name, args, caller));
      continue;
    }
    const at = await focusOf(page);
    if (at !== "root") await call(page, "workspace.nav.focus", { cardId: "root" });
    results.push(await call(page, name, args, caller));
    if (at !== "root") await focus(page, at);
  }
  return { codes: results.map((r) => r.code), first: results[0] };
}
const all = (codes, code, n = 3) => codes.length === n && codes.every((c) => c === code);
/** The focused card's id (the assistant's scope). */
const focusOf = (page) =>
  page.evaluate(async () => {
    const r = await window.__chlorofil.registry.readResource("chlorofil://focus", "ui");
    return JSON.parse(r.contents[0].text).id;
  });
const kids = async (page, id) =>
  (await call(page, "workspace.card.list", { parentId: id })).structured.cards.map((c) => c.meta);
const kidIds = async (page, id) => (await kids(page, id)).map((m) => m.id);
const parentOf = async (page, id) =>
  (await call(page, "workspace.card.get", { cardId: id })).structured?.path?.at(-1)?.id ?? null;
const focus = async (page, id) => {
  await call(page, "workspace.nav.focus", { cardId: id });
  await waitStage(page, id);
  await frames(page, 2);
};
const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const iconWrapSel = (id) => `main button[data-chlorofil-card="${id}"]`;
const CRUMB = 'main nav[aria-label="Card path"] button[data-crumb]';
const live = (page) => page.locator('div[aria-live="polite"].sr-only').innerText();
const menu = (page) => page.locator("#chlorofil-card-menu");
const until = untilWith({ timeout: 3000 });

/** The card menu of tile `id`: its items' text, disabled flag and reason; closed again. */
async function menuItems(page, id) {
  await page.locator(tileSel(id)).getByRole("button", { name: "Card actions" }).click();
  await menu(page).waitFor({ timeout: 2000 });
  const items = await menu(page)
    .getByRole("menuitem")
    .evaluateAll((els) =>
      els.map((e) => ({
        t: e.innerText.trim().split("\n")[0],
        disabled: e.getAttribute("aria-disabled") === "true",
        reason: e.getAttribute("aria-description"),
      })),
    );
  await page.keyboard.press("Escape");
  await frames(page, 2);
  return items;
}
/** Plus on tile `id` (label `label`): its state, and with a menu the listed type labels. */
async function plusState(page, id, label = "Add card") {
  const button = page.locator(tileSel(id)).getByRole("button", { name: label, exact: true });
  if ((await button.count()) === 0 || !(await button.first().isVisible())) return { shown: false };
  const disabled = (await button.getAttribute("aria-disabled")) === "true";
  const reason = await button.getAttribute("aria-description");
  const popup = await button.getAttribute("aria-haspopup");
  let types = null;
  if (!disabled && popup) {
    await button.click();
    const list = page.getByRole("menu", { name: label });
    await list.waitFor({ timeout: 2000 });
    types = (await list.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
    await page.keyboard.press("Escape");
    await frames(page, 2);
  }
  return { shown: true, disabled, reason, types };
}
/** Focus inside tile `id` (its card-menu button), for the tile keys. */
async function focusTile(page, id) {
  await page.locator(tileSel(id)).getByRole("button", { name: "Card actions" }).focus();
  await frames(page, 1);
}

/**
 * Presses `chord` and reports what `window` saw of its `key` keydown: `consumed`, the event's
 * `defaultPrevented` in the bubble phase after the app's listeners ("timeout" when none arrived
 * within 3s of the press), and `captured`, whether the capture phase saw it. The listeners are
 * installed and awaited before the press, so the key cannot arrive ahead of them.
 */
async function pressWatched(page, chord, key) {
  await page.evaluate((key) => {
    const seen = { captured: false };
    window.addEventListener(
      "keydown",
      function onCapture(e) {
        if (e.key !== key) return;
        window.removeEventListener("keydown", onCapture, true);
        seen.captured = true;
      },
      true,
    );
    seen.consumed = new Promise((res) => {
      window.addEventListener("keydown", function on(e) {
        if (e.key !== key) return;
        window.removeEventListener("keydown", on);
        res(e.defaultPrevented);
      });
    });
    window.__pressWatched = seen;
  }, key);
  await page.keyboard.press(chord);
  return page.evaluate(async () => {
    const seen = window.__pressWatched;
    const consumed = await Promise.race([
      seen.consumed,
      new Promise((res) => setTimeout(() => res("timeout"), 3000)),
    ]);
    return { consumed, captured: seen.captured };
  });
}

/**
 * Synthetic HTML5 drag from `src` onto `dst` at `xFrac` of its width: dragstart, dragover (the
 * cursor: `prevented` and `dropEffect`), drop when the dragover accepted it, dragend.
 */
async function drag(
  page,
  src,
  dst,
  { xFrac = 0.5, alt = false, srcIcon = false, drop = true } = {},
) {
  await settleAnimations(page);
  const r = await page.evaluate(
    ([src, dst, xFrac, alt, srcIcon, drop]) => {
      const s0 = document.querySelector(src);
      const s = srcIcon ? s0?.parentElement : s0;
      const d = document.querySelector(dst);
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
      const opts = {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: dt,
        clientX: rect.left + rect.width * xFrac,
        clientY: rect.top + rect.height / 2,
        altKey: alt,
      };
      const draggable = s.getAttribute("draggable");
      s.dispatchEvent(new DragEvent("dragstart", { ...opts, clientX: 0, clientY: 0 }));
      effects.dropEffect = "none";
      const over = new DragEvent("dragover", opts);
      d.dispatchEvent(over);
      const res = { prevented: over.defaultPrevented, dropEffect: effects.dropEffect, draggable };
      if (drop && over.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(new DragEvent("dragend", opts));
      return res;
    },
    [src, dst, xFrac, alt, srcIcon, drop],
  );
  await frames(page, 2);
  return r;
}
const noDrop = (r) => !r.error && !r.prevented;

const picker = (page) => page.getByRole("dialog").filter({ has: page.getByRole("listbox") });
const pickerRows = (page) =>
  page.locator('[role="listbox"] [role="option"]').evaluateAll((els) =>
    els.map((e) => ({
      id: e.getAttribute("data-picker-id"),
      disabled: e.getAttribute("aria-disabled") === "true",
      reason: e.getAttribute("aria-description"),
    })),
  );
async function pickerFor(page, cardId) {
  await call(page, "ui.movePicker.open", { cardId });
  await picker(page).waitFor({ timeout: 3000 });
  const rows = await pickerRows(page);
  await page.keyboard.press("Escape");
  await frames(page, 2);
  return rows;
}

await block("E1", {}, async ({ page }) => {
  await focus(page, S.a);
  await focusTile(page, S.r);
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await frames(page, 2);
  const stepped = await kidIds(page, S.a);
  const edge = await drag(page, tileSel(S.r), tileSel(S.s2), { xFrac: 0.95 });
  const afterEdge = await kidIds(page, S.a);
  const centre = await drag(page, tileSel(S.r), tileSel(S.s1));
  const crumb = await drag(page, tileSel(S.r), CRUMB);
  const afterNo = await kidIds(page, S.a);
  const items = (await menuItems(page, S.r)).map((i) => i.t);
  const leave = await tool3(page, "workspace.card.move", { cardId: S.r, newParentId: S.free });
  const same = await call(page, "workspace.card.move", {
    cardId: S.r,
    newParentId: S.a,
    index: afterNo.indexOf(S.r),
  });
  const sameKids = await kidIds(page, S.a);
  const first = await call(page, "workspace.card.move", {
    cardId: S.r,
    newParentId: S.a,
    index: 0,
  });
  const firstKids = await kidIds(page, S.a);
  const bin = await drag(page, tileSel(S.r), tileSel(S.t));
  const binned = (await parentOf(page, S.r)) === S.t;
  R.record(
    "E1 R {canMoveOut:false}: Alt+Shift+→ moves it one place; drag onto a sibling's right edge reorders; onto a sibling's centre or a crumb no-drop, nothing changes; no Move to…; tool leave cannotLeave (ui, assistant, external); move within A at index 0 ok; drag onto the Trash trashes it",
    J(stepped) === J([S.s1, S.r, S.s2, S.t]) &&
      edge.prevented &&
      J(afterEdge) === J([S.s1, S.s2, S.r, S.t]) &&
      noDrop(centre) &&
      noDrop(crumb) &&
      J(afterNo) === J(afterEdge) &&
      !items.includes("Move to…") &&
      all(leave.codes, "cannotLeave") &&
      !first.isError &&
      firstKids[0] === S.r &&
      bin.prevented &&
      binned,
    J({
      stepped,
      edge,
      afterEdge,
      centre,
      crumb,
      items,
      leave: leave.codes,
      first: first.text,
      binned,
    }),
  );
  R.record(
    "E3a tool move of R to its current parent and index succeeds and changes nothing",
    !same.isError && J(sameKids) === J(afterNo),
    J({ same: same.text, sameKids }),
  );
});

await block("E2", {}, async ({ page }) => {
  await focus(page, S.a2);
  const edge = await drag(page, tileSel(S.m), tileSel(S.m2), { xFrac: 0.95 });
  const centre = await drag(page, tileSel(S.m), tileSel(S.m2));
  const crumb = await drag(page, tileSel(S.m), CRUMB);
  const unchanged = J(await kidIds(page, S.a2)) === J([S.m, S.m2]);
  const copy = await drag(page, tileSel(S.m), tileSel(S.m2), { alt: true });
  const copied = (await kids(page, S.m2)).map((m) => m.title);
  await focusTile(page, S.m);
  await page.keyboard.press("Alt+Shift+ArrowRight");
  const said = await until(async () => (await live(page)).includes("This card cannot be moved"));
  const order = await kidIds(page, S.a2);
  const moveTool = await tool3(page, "workspace.card.move", { cardId: S.m, newParentId: "root" });
  const same = await call(page, "workspace.card.move", {
    cardId: S.m,
    newParentId: S.a2,
    index: 0,
  });
  const sameKids = await kidIds(page, S.a2);
  const copyTool = await call(page, "workspace.card.copy", { cardId: S.m, newParentId: "root" });
  R.record(
    'E2 M {canMove:false}: drag without Alt no-drop (edge, centre, crumb); with Alt the copy cursor and the copy lands; Alt+Shift+→ announces "This card cannot be moved", nothing changes; tool move notMovable (all callers); tool copy succeeds',
    noDrop(edge) &&
      noDrop(centre) &&
      noDrop(crumb) &&
      unchanged &&
      copy.prevented &&
      copy.dropEffect === "copy" &&
      J(copied) === J(["M"]) &&
      !!said &&
      J(order) === J([S.m, S.m2]) &&
      all(moveTool.codes, "notMovable") &&
      !copyTool.isError,
    J({
      edge,
      centre,
      crumb,
      unchanged,
      copy,
      copied,
      said: !!said,
      order,
      move: moveTool.codes,
      copy2: copyTool.text,
    }),
  );
  R.record(
    "E3b tool move of M to its current parent and index succeeds and changes nothing",
    !same.isError && J(sameKids) === J([S.m, S.m2]),
    J({ same: same.text, sameKids }),
  );
});

await block("E4", {}, async ({ page }) => {
  await focus(page, S.l);
  const edge = await drag(page, tileSel(S.l1), tileSel(S.l3), { xFrac: 0.95 });
  await focusTile(page, S.l1);
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await frames(page, 2);
  const order = await kidIds(page, S.l);
  const reorder = await tool3(page, "workspace.card.move", {
    cardId: S.l1,
    newParentId: S.l,
    index: 2,
  });
  const leave = await tool3(page, "workspace.card.move", { cardId: S.l1, newParentId: "root" });
  const items = (await menuItems(page, S.l1)).map((i) => i.t);
  const made = await call(page, "workspace.card.create", { parentId: S.l, title: "New", index: 0 });
  const madeFirst = (await kidIds(page, S.l))[0] === made.structured?.id;
  const moveIn = await call(page, "workspace.card.move", { cardId: S.free, newParentId: S.l });
  const before = await kidIds(page, S.l);
  const at = before.indexOf(S.l2);
  const trashed = await call(page, "workspace.card.trash", { cardId: S.l2 });
  const restored = await call(page, "workspace.card.restore", { cardId: S.l2 });
  const after = await kidIds(page, S.l);
  R.record(
    "E4 L {canMoveChildren:false}: children reorder neither by drag nor Alt+Shift; tool reorder and leave childrenLocked (all callers); no Move to… on a child; create at index 0 lands first; an outside card moves in; a child trashed and restored returns to its index",
    noDrop(edge) &&
      J(order) === J([S.l1, S.l2, S.l3]) &&
      all(reorder.codes, "childrenLocked") &&
      all(leave.codes, "childrenLocked") &&
      !items.includes("Move to…") &&
      !made.isError &&
      madeFirst &&
      !moveIn.isError &&
      !trashed.isError &&
      !restored.isError &&
      J(after) === J(before) &&
      after.indexOf(S.l2) === at,
    J({
      edge,
      order,
      reorder: reorder.codes,
      leave: leave.codes,
      items,
      madeFirst,
      moveIn: moveIn.text,
      before,
      after,
    }),
  );
});

await block("E5", {}, async ({ page }) => {
  await focus(page, S.k);
  const edge = await drag(page, tileSel(S.k1), tileSel(S.k2), { xFrac: 0.95 });
  const dragged = await kidIds(page, S.k);
  await focusTile(page, S.k1);
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await frames(page, 2);
  const stepped = await kidIds(page, S.k);
  const leave = await tool3(page, "workspace.card.move", { cardId: S.k1, newParentId: "root" });
  const items = (await menuItems(page, S.k1)).map((i) => i.t);
  R.record(
    "E5 K {canMoveChildrenOut:false}: children reorder by drag edge and Alt+Shift; leave fails childrenKept (all callers); no Move to…",
    edge.prevented &&
      J(dragged) === J([S.k2, S.k1]) &&
      J(stepped) === J([S.k1, S.k2]) &&
      all(leave.codes, "childrenKept") &&
      !items.includes("Move to…"),
    J({ edge, dragged, stepped, leave: leave.codes, items }),
  );
});

await block("E6", {}, async ({ page }) => {
  const underContainer = await plusState(page, S.a3);
  const create = await tool3(page, "workspace.card.create", { parentId: S.a3, type: "column" });
  const boardPlus = await plusState(page, S.b2, "Add column");
  await page
    .locator(tileSel(S.b2))
    .getByRole("button", { name: "Add column", exact: true })
    .click();
  await frames(page, 3);
  const b2Types = (await kids(page, S.b2)).map((m) => m.type);
  await page.keyboard.press("Escape").catch(() => {});
  await focus(page, "root");
  const dragCol = await drag(page, iconWrapSel(S.col4), tileSel(S.a3), { srcIcon: true });
  const rows = await pickerFor(page, S.col4);
  const rowA3 = rows.find((r) => r.id === S.a3);
  const onNote = await call(page, "workspace.card.create", { parentId: S.n, type: "column" });
  const text = "A column lives on a board, not in a Card";
  R.record(
    "E6 under a container Plus lists neither Column nor Task; tool create of column there parentNotAllowed with the cannotLiveIn text (all callers); a board's Plus adds a Column; dragging a column onto a container's centre no-drop; the picker's container rows disabled with that text; column under a note acceptsNone",
    underContainer.shown &&
      Array.isArray(underContainer.types) &&
      underContainer.types.includes("Board") &&
      !underContainer.types.includes("Column") &&
      !underContainer.types.includes("Task") &&
      all(create.codes, "parentNotAllowed") &&
      create.first.text === text &&
      boardPlus.shown &&
      !boardPlus.disabled &&
      J(b2Types) === J(["column", "column"]) &&
      noDrop(dragCol) &&
      rowA3?.disabled === true &&
      rowA3?.reason === text &&
      onNote.code === "acceptsNone",
    J({
      underContainer,
      create: create.codes,
      text: create.first.text,
      boardPlus,
      b2Types,
      dragCol,
      rowA3,
      onNote: onNote.code,
    }),
  );
});

await block("E7", {}, async ({ page }) => {
  const items = (await menuItems(page, S.xp)).map((i) => i.t);
  await focus(page, S.xp);
  const xItems = (await menuItems(page, S.x)).map((i) => i.t);
  await focusTile(page, S.x);
  const { consumed: dConsumed, captured: dCaptured } = await pressWatched(page, "Control+d", "d");
  await frames(page, 2);
  const afterD = await kidIds(page, S.xp);
  const altDrop = await drag(page, tileSel(S.x), CRUMB, { alt: true });
  const pick = await call(page, "ui.copyPicker.open", { cardId: S.x });
  const copy = await tool3(page, "workspace.card.copy", { cardId: S.x });
  const copyParent = await tool3(page, "workspace.card.copy", { cardId: S.xp });
  const moves = await call(page, "workspace.card.move", { cardId: S.x, newParentId: "root" });
  R.record(
    "E7 X {canCopy:false}: no Duplicate in its menu nor in its parent's (that copy is refused naming X); Ctrl+D consumed, no copy; Alt-drop no-drop; ui.copyPicker.open notCopyable; tool copy notCopyable {cardId: X} (all callers); copy of X's parent notCopyable naming X; X still moves",
    !items.includes("Duplicate") &&
      !xItems.includes("Duplicate") &&
      dConsumed === true &&
      J(afterD) === J([S.x]) &&
      noDrop(altDrop) &&
      pick.code === "notCopyable" &&
      all(copy.codes, "notCopyable") &&
      copy.first.params?.cardId === S.x &&
      all(copyParent.codes, "notCopyable") &&
      copyParent.first.params?.cardId === S.x &&
      !moves.isError,
    J({
      xItems,
      dConsumed,
      dCaptured,
      afterD,
      altDrop,
      pick: pick.code,
      copy: copy.codes,
      copyParent: copyParent.first.params,
      moves: moves.text,
    }),
  );
});

await block("E8", {}, async ({ page }) => {
  const made = await call(page, "workspace.card.create", { parentId: "root", type: "fxpr-fixed" });
  const copy = await call(
    page,
    "workspace.card.copy",
    { cardId: made.structured?.id },
    "assistant",
  );
  R.record(
    'E8 tool copy (assistant) of a card whose type sets controls.copy: "never" fails notCopyable',
    !made.isError && copy.isError && copy.code === "notCopyable",
    J({ made: made.text, copy }),
  );
});

await block("E9", {}, async ({ page }) => {
  const plus = await plusState(page, S.c);
  const create = await tool3(page, "workspace.card.create", { parentId: S.c });
  const centre = await drag(page, tileSel(S.free), tileSel(S.c));
  const rows = await pickerFor(page, S.free);
  const rowC = rows.find((r) => r.id === S.c);
  const copyIn = await call(page, "workspace.card.copy", { cardId: S.free, newParentId: S.c });
  await focus(page, S.c);
  const header = page.locator("main > header");
  const headerAdd = await header.getByRole("button", { name: "Add card", exact: true }).count();
  const recommended = await page.locator("main [data-recommended-actions]").count();
  const addNote = await page.locator("main").getByRole("button", { name: "Add note" }).count();
  R.record(
    "E9 C {canAddChildren:false}, empty: no Plus (tile and stage), no recommended actions; tool create childrenClosed (all callers); a drop on its centre no-drop; its picker row disabled; copy into C childrenClosed",
    !plus.shown &&
      headerAdd === 0 &&
      recommended === 0 &&
      addNote === 0 &&
      all(create.codes, "childrenClosed") &&
      noDrop(centre) &&
      rowC?.disabled === true &&
      !!rowC?.reason &&
      copyIn.code === "childrenClosed",
    J({
      plus,
      headerAdd,
      recommended,
      addNote,
      create: create.codes,
      centre,
      rowC,
      copyIn: copyIn.code,
    }),
  );
});

await block("E10", {}, async ({ page }) => {
  await focus(page, S.c2);
  const edge = await drag(page, tileSel(S.c2a), tileSel(S.c2b), { xFrac: 0.95 });
  const order = await kidIds(page, S.c2);
  await call(page, "workspace.card.trash", { cardId: S.c2a });
  await focus(page, S.t);
  const row = page.locator(`main [data-trash-item="${S.c2a}"]`);
  await row.waitFor({ timeout: 3000 });
  const rowText = (await row.innerText()).replace(/\n/g, " | ");
  const restored = await call(page, "workspace.card.restore", { cardId: S.c2a });
  const where = await parentOf(page, S.c2a);
  const last = (await kidIds(page, "root")).at(-1);
  R.record(
    "E10 C2 {canAddChildren:false} with two children: they reorder; one trashed and restored lands at the end of root (the trash row shows the root location first)",
    edge.prevented &&
      J(order) === J([S.c2b, S.c2a]) &&
      /From Workspace(?! ›)/.test(rowText) &&
      !restored.isError &&
      where === "root" &&
      last === S.c2a,
    J({ edge, order, rowText, restored: restored.text, where }),
  );
});

await block("E11", {}, async ({ page }) => {
  const plus = await plusState(page, S.b1, "Add column");
  const create = await tool3(page, "workspace.card.create", { parentId: S.b1, type: "column" });
  const moveIn = await call(page, "workspace.card.move", { cardId: S.col4, newParentId: S.b1 });
  await focus(page, S.b1);
  const dup = (await menuItems(page, S.col1)).find((i) => i.t === "Duplicate");
  const dupTool = await call(page, "workspace.card.copy", { cardId: S.col1 });
  const reorder = await call(page, "workspace.card.move", {
    cardId: S.col1,
    newParentId: S.b1,
    index: 2,
  });
  const out = await call(page, "workspace.card.move", { cardId: S.col2, newParentId: S.b2 });
  await focus(page, "root");
  const plusAfter = await plusState(page, S.b1, "Add column");
  R.record(
    'E11 B1 with three columns: Plus disabled "Board cards hold at most 3 cards"; tool create parentFull {parent, max: 3} (all callers); a column moving in and Duplicate of a column parentFull (menu item disabled with the reason); reorder within works; after one moves out Plus is enabled',
    plus.shown &&
      plus.disabled &&
      plus.reason === "Board cards hold at most 3 cards" &&
      all(create.codes, "parentFull") &&
      create.first.params?.parent === "Board" &&
      create.first.params?.max === 3 &&
      moveIn.code === "parentFull" &&
      dup?.disabled === true &&
      dup?.reason === "Board cards hold at most 3 cards" &&
      dupTool.code === "parentFull" &&
      !reorder.isError &&
      !out.isError &&
      plusAfter.shown &&
      !plusAfter.disabled,
    J({
      plus,
      create: create.codes,
      params: create.first.params,
      moveIn: moveIn.code,
      dup,
      dupTool: dupTool.code,
      reorder: reorder.text,
      out: out.text,
      plusAfter,
    }),
  );
});

await block("E12", {}, async ({ page }) => {
  const one = await call(page, "workspace.card.create", { parentId: S.a3, type: "cover" });
  const two = await tool3(page, "workspace.card.create", { parentId: S.a3, type: "cover" });
  const plusA3 = await plusState(page, S.a3);
  const plusA4 = await plusState(page, S.a4);
  const other = await call(page, "workspace.card.create", { parentId: S.a4, type: "cover" });
  R.record(
    "E12 a second cover under one card parentFull {child} (all callers) and Plus there no longer lists Cover; under another card Plus lists Cover and the create works",
    !one.isError &&
      all(two.codes, "parentFull") &&
      two.first.params?.child === "Cover" &&
      Array.isArray(plusA3.types) &&
      !plusA3.types.includes("Cover") &&
      Array.isArray(plusA4.types) &&
      plusA4.types.includes("Cover") &&
      !other.isError,
    J({
      one: one.text,
      two: two.codes,
      params: two.first.params,
      a3: plusA3.types,
      a4: plusA4.types,
      other: other.text,
    }),
  );
});

await block("E13", {}, async ({ page }) => {
  const before = await plusState(page, S.ph);
  const first = await call(page, "workspace.card.create", { parentId: S.ph, type: "prefs" });
  const after = await plusState(page, S.a3);
  const second = await tool3(page, "workspace.card.create", { parentId: S.a3, type: "prefs" });
  const copy = await call(page, "workspace.card.copy", { cardId: S.ph });
  const old = first.structured?.id;
  const trashed = await call(page, "workspace.card.trash", { cardId: old });
  const fresh = await call(page, "workspace.card.create", { parentId: "root", type: "prefs" });
  const restore = await tool3(page, "workspace.card.restore", { cardId: old }, ["ui", "assistant"]);
  await focus(page, S.t);
  const button = page
    .locator(`main [data-trash-item="${old}"]`)
    .getByRole("button", { name: "Restore", exact: true });
  await button.waitFor({ timeout: 3000 });
  const disabled = (await button.getAttribute("aria-disabled")) === "true";
  const reason = await button.getAttribute("aria-description");
  R.record(
    "E13 prefs: Plus lists Prefs only while none exists outside trash; a second create singletonExists (all callers); copy of a card holding it singletonExists; trash it, a new one is created; Restore of the old one disabled with the reason, the tool singletonExists (ui, assistant; restore is not exposed to external)",
    before.types?.includes("Prefs") === true &&
      !first.isError &&
      Array.isArray(after.types) &&
      !after.types.includes("Prefs") &&
      all(second.codes, "singletonExists") &&
      copy.code === "singletonExists" &&
      !trashed.isError &&
      !fresh.isError &&
      all(restore.codes, "singletonExists", 2) &&
      disabled &&
      reason === "There is already a Prefs card",
    J({
      before: before.types,
      after: after.types,
      second: second.codes,
      copy: copy.code,
      fresh: fresh.text,
      restore: restore.codes,
      disabled,
      reason,
    }),
  );
});

/* ================================================================== E14–E15 stored violations, undo */

const V = {};
const violationSeed = () => {
  k = 900;
  V.cols = [1, 2, 3, 4, 5].map((i) => typed("column", `V${i}`));
  V.bx = typed("board", "BX", V.cols);
  V.by = typed("board", "BY");
  V.p1 = typed("prefs", "P1");
  V.p2 = typed("prefs", "P2");
  V.task = typed("task", "T1");
  return seedOf([V.bx, V.by, V.p1, V.p2, V.task]);
};

if (want("E14")) {
  const own = [];
  await block("E14", { seed: violationSeed(), consoleLog: own }, async ({ page }) => {
    await page.reload({ waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    await page.locator(tileSel(V.task.id)).waitFor({ timeout: 5000 });
    await frames(page, 3);
    const warns = own.filter((l) => l.kind === "console.warning" || l.kind === "console.error");
    const tiles = await Promise.all(
      [V.bx, V.by, V.p1, V.p2, V.task].map((n) => page.locator(tileSel(n.id)).count()),
    );
    const roots = await kidIds(page, "root");
    const reorder = await call(page, "workspace.card.move", {
      cardId: V.cols[0].id,
      newParentId: V.bx.id,
      index: 4,
    });
    const outs = [];
    const creates = [];
    for (let i = 1; i <= 3; i++) {
      outs.push(
        !(await call(page, "workspace.card.move", { cardId: V.cols[i].id, newParentId: V.by.id }))
          .isError,
      );
      const c = await call(page, "workspace.card.create", { parentId: V.bx.id, type: "column" });
      creates.push(c.code ?? "ok");
      if (!c.isError) break;
    }
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 5000 }),
      call(page, "workspace.export"),
    ]);
    const file = JSON.parse(readFileSync(await download.path(), "utf8"));
    const imported = await call(page, "workspace.import", { file });
    R.record(
      "E14 a stored board with five columns, two prefs and a task under root: reload without console warnings, every card renders; columns reorder and move out; create in the board fails parentFull until it has two; export then import of the same file is accepted",
      warns.length === 0 &&
        tiles.every((n) => n === 1) &&
        J(roots) === J([V.bx.id, V.by.id, V.p1.id, V.p2.id, V.task.id]) &&
        !reorder.isError &&
        outs.every(Boolean) &&
        J(creates) === J(["parentFull", "parentFull", "ok"]) &&
        !imported.isError,
      J({
        warns: warns.map((w) => w.text.slice(0, 120)),
        tiles,
        reorder: reorder.text,
        outs,
        creates,
        imported: imported.text,
      }),
    );
  });
  log.push(...own);
}

await block("E15", {}, async ({ page }) => {
  const made = await call(page, "workspace.card.create", { parentId: S.b3, type: "column" });
  await page.locator("main h1").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await frames(page, 3);
  const undone = (await kidIds(page, S.b3)).length;
  const again = await call(page, "workspace.card.create", { parentId: S.b3, type: "column" });
  const count = (await kidIds(page, S.b3)).length;
  const notice = await page.locator("main").innerText();
  R.record(
    "E15 B3 with two columns: create a third, Ctrl/Cmd+Z → two, create again → three, no refusal (the app has no redo: spec 07-commands §7, so Ctrl/Cmd+Shift+Z is not checked)",
    !made.isError && undone === 2 && !again.isError && count === 3 && !/hold at most/.test(notice),
    J({ made: made.text, undone, again: again.text, count }),
  );
});

/* ================================================================== E19 Web Components shell */

const W = {};
const elementsSeed = () => {
  k = 700;
  const c = card("WC", [], caps({ canAddChildren: false }));
  const board = typed(
    "board",
    "WB",
    [1, 2, 3].map((i) => typed("column", `W${i}`)),
  );
  const box = card("WBox");
  Object.assign(W, { c: c.id, board: board.id, box: box.id });
  return seedOf([c, board, box]);
};

await block("E19", { seed: elementsSeed(), elements: true }, async ({ page }) => {
  const addOn = (id, label) =>
    page.locator(tileSel(id)).getByRole("button", { name: label, exact: true });
  const cAdd = await addOn(W.c, "Add card").count();
  const cVisible = cAdd > 0 && (await addOn(W.c, "Add card").first().isVisible());
  const boardAdd = addOn(W.board, "Add column");
  const bDisabled = (await boardAdd.getAttribute("aria-disabled")) === "true";
  const bReason = await boardAdd.getAttribute("aria-description");
  await addOn(W.box, "Add card").click();
  const plusMenu = page.getByRole("menu", { name: "Add card" });
  await plusMenu.waitFor({ timeout: 3000 });
  const first = (await plusMenu.getByRole("menuitem").first().innerText()).trim();
  await plusMenu.getByRole("menuitem").first().click();
  const made = await until(async () => {
    const list = await kids(page, W.box);
    return list.length ? list : null;
  });
  const codes = [
    (await call(page, "workspace.card.create", { parentId: W.box, type: "column" })).code,
    (await call(page, "workspace.card.create", { parentId: W.c })).code,
    (await call(page, "workspace.card.create", { parentId: W.board, type: "column" })).code,
  ];
  R.record(
    "E19 test/e2e/fixtures/host/elements.html with the fixtures: Add absent on C; Add on a full board disabled with the parentFull reason; Add on a container lists its default type (container) first, as React Plus (plan decision 99), and adds it, not Task; element.commands.callTool returns parentNotAllowed, childrenClosed, parentFull",
    !cVisible &&
      bDisabled &&
      bReason === "Board cards hold at most 3 cards" &&
      first === "Card" &&
      made?.length === 1 &&
      made[0].type === "container" &&
      J(codes) === J(["parentNotAllowed", "childrenClosed", "parentFull"]),
    J({ cAdd, cVisible, bDisabled, bReason, first, made, codes }),
  );
});

await block("E20", {}, async ({ page }) => {
  await page.waitForFunction(() => !!window.__chlorofil?.assistant, null, { timeout: 10000 });
  const ASIDE = "[data-chlorofil-assistant]";
  const DOCK = "aside[data-docked-card]";
  const made = await call(page, "workspace.card.create", {
    parentId: "root",
    type: "assistant",
    title: "Helper",
  });
  await call(page, "ui.card.dock", { cardId: made.structured.id });
  await page.locator(`${DOCK} ${ASIDE}`).waitFor({ state: "visible", timeout: 10000 });
  await page.evaluate((script) => {
    window.__stub = window.__chlorofil.assistant.useStub(new Function(`return ${script}`)());
  }, `[{ toolCalls: [{ name: "workspace.card.create", args: { parentId: "${S.a3}", type: "task" } }] }, { text: "That did not work." }]`);
  const input = page.locator(`${ASIDE} textarea`);
  await input.waitFor({ state: "visible" });
  await until(() => input.isEnabled(), 5000);
  await input.fill("Add a task to A3");
  await input.press("Enter");
  const done = await until(
    async () => (await page.locator(ASIDE).innerText()).includes("That did not work."),
    10000,
  );
  const rows = await page
    .locator(`${ASIDE} li[data-assistant-item="tool"]`)
    .evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
  const requests = await page.evaluate(() => window.__stub.requests.length);
  R.record(
    "E20 a stub assistant turn creating a task under a container: the tool row shows the parentNotAllowed reason; the conversation continues",
    rows.some((t) => t.includes("Task cards cannot go in Card cards")) && !!done && requests === 2,
    J({ rows, done: !!done, requests }),
  );
});

/* ================================================================== E16–E18 contract and fake */

const FAKE = join(REPO, "contract", "fake", "server.mjs");
const WSID = "5c5c5c5c-5c5c-4c5c-8c5c-5c5c5c5c5c5c";

const port = await freePort();
const FAKE_URL = `http://127.0.0.1:${port}`;
let fake = null;
function startFake(levels) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [FAKE, "--port", String(port), "--levels", levels]);
    const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
    child.stdout.on("data", (chunk) => {
      for (const line of String(chunk).split("\n").filter(Boolean)) {
        if (process.env.DEBUG) console.log(`fake: ${line}`);
        if (line.startsWith("listening")) {
          clearTimeout(timer);
          resolve();
        }
      }
    });
    fake = child;
  });
}
function stopFake() {
  return new Promise((resolve) => {
    if (!fake || fake.exitCode !== null) return resolve();
    fake.once("exit", () => resolve());
    fake.kill("SIGTERM");
    fake = null;
  });
}
const api = async (method, path, body, headers = {}) => {
  const res = await fetch(`${FAKE_URL}/workspaces/${WSID}${path}`, {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: J(body) }),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, etag: res.headers.get("ETag"), json };
};
const slug = (r) => String(r.json?.type ?? "").replace("urn:chlorofil:problem:", "");
/** A fresh fake at `levels` holding `seed` (a document tree). */
async function freshFake(levels, seed) {
  await stopFake();
  await startFake(levels);
  const res = await api("PUT", "/document", seed, { "If-None-Match": "*" });
  if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
}
/** The fixture types' SchemaInfo, merged over what the fake holds. */
const FIXTURE_SCHEMAS = {
  container: { acceptsChildren: "any" },
  board: { acceptsChildren: ["column"], maxChildren: 3 },
  column: { acceptsChildren: ["task", "note"], allowedParents: ["board"] },
  task: { acceptsChildren: false, allowedParents: ["column"] },
  cover: { acceptsChildren: false, maxPerParent: 1 },
  prefs: { acceptsChildren: false, singleton: true },
};
async function publishFixtures() {
  const current = await api("GET", "/schemas");
  const types = { ...(current.json?.types ?? {}), ...FIXTURE_SCHEMAS };
  return api("PUT", "/schemas", { types }, { "If-Match": current.etag });
}

if (want("E16")) {
  try {
    k = 1000;
    const box = card("Box");
    await freshFake("L0,L1", { tree: ROOT([box]) });
    const base = {
      parentId: box.id,
      orderKey: "V",
      type: "container",
      title: "N",
      autoTitle: false,
      data: {},
    };
    const unknown = await api("POST", "/cards", {
      ...base,
      id: uid(),
      capabilities: { canFly: true },
    });
    const nonBool = await api("POST", "/cards", {
      ...base,
      id: uid(),
      capabilities: { canCopy: "no" },
    });
    const ok = await api("POST", "/cards", {
      ...base,
      id: uid(),
      capabilities: { canCopy: false, canMoveOut: false },
    });
    R.record(
      "E16 the fake answers 400 (the contract's status) for an unknown or non-boolean capability and accepts the placement flags canCopy and canMoveOut",
      unknown.status === 400 && nonBool.status === 400 && ok.status === 201,
      J({ unknown: unknown.status, nonBool: nonBool.status, ok: ok.status }),
    );
  } catch (e) {
    R.record("E16 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
  }
}

if (want("E17")) {
  try {
    k = 1100;
    const F = {};
    F.r1 = card("R1", [], caps({ canMoveOut: false }));
    F.q1 = card("Q1");
    F.p1 = card("P1", [F.r1, F.q1]);
    F.k1 = card("K1");
    F.p2 = card("P2", [F.k1], caps({ canMoveChildrenOut: false }));
    F.l1 = card("L1");
    F.l2 = card("L2");
    F.p3 = card("P3", [F.l1, F.l2], caps({ canMoveChildren: false }));
    F.p4 = card("P4", [], caps({ canAddChildren: false }));
    F.board = typed(
      "board",
      "Board",
      [1, 2, 3].map((i) => typed("column", `C${i}`)),
    );
    F.cover = typed("cover", "Cover");
    F.d = card("D", [F.cover]);
    F.prefs = typed("prefs", "Prefs");
    F.e = card("E");
    await freshFake("L0,L1,L2", {
      tree: ROOT([F.p1, F.p2, F.p3, F.p4, F.board, F.d, F.prefs, F.e]),
    });
    const published = await publishFixtures();
    const record = async (id) => {
      const r = await api("GET", `/cards/${id}`);
      return { ...r.json.records[0], etag: r.etag };
    };
    const move = async (id, newParentId, orderKey = "zV") => {
      const r = await record(id);
      return slug(
        await api("POST", `/cards/${id}/move`, { newParentId, orderKey }, { "If-Match": r.etag }),
      );
    };
    const create = async (parentId, type) =>
      slug(
        await api("POST", "/cards", {
          id: uid(),
          parentId,
          orderKey: "zV",
          type,
          title: type,
          autoTitle: false,
          data: {},
        }),
      );
    const pushOne = async (rec, baseRev) => {
      const r = await api("POST", "/sync/push", {
        mutations: [{ mutationId: crypto.randomUUID(), baseRev, record: rec }],
      });
      const p =
        r.json?.rejected?.[0]?.problem?.type ??
        (r.json?.applied?.length ? "applied" : `status ${r.status}`);
      return String(p).replace("urn:chlorofil:problem:", "");
    };
    const pushMove = async (id, parentId, orderKey = "zV") => {
      const { rev, etag: _e, ...rest } = await record(id);
      const { id: _id, parentId: _p, orderKey: _o, updatedAt: _u, deleted: _d, ...fields } = rest;
      return pushOne({ id, parentId, orderKey, ...fields }, rev);
    };
    const pushCreate = (parentId, type) =>
      pushOne(
        {
          id: uid(),
          parentId,
          orderKey: "zV",
          type,
          title: type,
          autoTitle: false,
          data: {},
          capabilities: {},
        },
        null,
      );
    const cases = {
      kept: [await move(F.r1.id, F.e.id), await pushMove(F.r1.id, F.e.id)],
      keptByParent: [await move(F.k1.id, F.e.id), await pushMove(F.k1.id, F.e.id)],
      reorderLocked: [await move(F.l1.id, F.p3.id, "zzV"), await pushMove(F.l1.id, F.p3.id, "zzV")],
      leaveLocked: [await move(F.l1.id, F.e.id), await pushMove(F.l1.id, F.e.id)],
      closedCreate: [await create(F.p4.id, "container"), await pushCreate(F.p4.id, "container")],
      closedMove: [await move(F.q1.id, F.p4.id), await pushMove(F.q1.id, F.p4.id)],
      fourthColumn: [await create(F.board.id, "column"), await pushCreate(F.board.id, "column")],
      secondCover: [await create(F.d.id, "cover"), await pushCreate(F.d.id, "cover")],
      secondPrefs: [await create(F.e.id, "prefs"), await pushCreate(F.e.id, "prefs")],
      columnInContainer: [await create(F.e.id, "column"), await pushCreate(F.e.id, "column")],
    };
    const expect = {
      kept: "card-kept",
      keptByParent: "card-kept",
      reorderLocked: "card-immovable",
      leaveLocked: "card-immovable",
      closedCreate: "parent-closed",
      closedMove: "parent-closed",
      fourthColumn: "parent-full",
      secondCover: "parent-full",
      secondPrefs: "singleton-exists",
      columnInContainer: "type-not-accepted",
    };
    const wrong = Object.entries(cases).filter(([key, got]) => got.some((g) => g !== expect[key]));
    R.record(
      "E17 fake refusals, the same on moveCard / createCard and sync push: canMoveOut false or parent canMoveChildrenOut false → card-kept; reorder or leave under canMoveChildren false → card-immovable; under canAddChildren false → parent-closed; after PUT …/schemas a fourth column or a second cover → parent-full, a second prefs → singleton-exists, a column under a container → type-not-accepted",
      published.status === 200 && wrong.length === 0,
      J({ published: published.status, wrong }),
    );
  } catch (e) {
    R.record("E17 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  }
}

if (want("E18")) {
  const DIST = join(BUILDS, "backend-dev");
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  let app = null;
  const profiles = [];
  try {
    if (!existsSync(join(DIST, "index.html"))) {
      throw new Error(`no build at ${DIST} (run the suite through npm run test:e2e)`);
    }
    const server = createHttpServer((req, res) => {
      let path = new URL(req.url ?? "/", "http://x").pathname;
      if (path === "/" || !existsSync(join(DIST, path))) path = "/index.html";
      res.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" });
      res.end(readFileSync(join(DIST, path)));
    });
    const at = await freePort();
    await new Promise((resolve) => server.listen(at, "127.0.0.1", resolve));
    app = { url: `http://127.0.0.1:${at}/`, close: () => server.close() };

    /** A profile on the backend-dev build with the fixture types registered. */
    const profile = async (name) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      await context.addInitScript(INIT);
      await context.addInitScript(() => {
        window.__syncLog = [];
        document.addEventListener(
          "chlorofil-sync-status",
          (e) => window.__syncLog.push(e.detail),
          true,
        );
      });
      const page = await context.newPage();
      captureConsole(page, log, `[${name}] `);
      await page.goto(`${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WSID}&poll=2`, {
        waitUntil: "load",
      });
      await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
      await page.evaluate(() => window.__registerPlacement(window.__chlorofil.registerCardType));
      await page.locator("main").waitFor({ timeout: 5000 });
      const p = { name, context, page };
      profiles.push(p);
      return p;
    };
    const prefsCount = async (page) =>
      (await kids(page, "root")).filter((m) => m.type === "prefs").length;
    const goOnline = (p) => p.page.evaluate(() => window.dispatchEvent(new Event("online")));
    const offlineAdds = async (A, B, landed = true) => {
      await A.context.setOffline(true);
      await B.context.setOffline(true);
      const a = await call(A.page, "workspace.card.create", {
        parentId: "root",
        type: "prefs",
        title: "A prefs",
      });
      const b = await call(B.page, "workspace.card.create", {
        parentId: "root",
        type: "prefs",
        title: "B prefs",
      });
      await A.context.setOffline(false);
      await goOnline(A);
      const pushed = landed
        ? await until(
            async () => (await api("GET", `/cards/${a.structured?.id}`)).status === 200,
            15000,
            250,
          )
        : await sleep(1500);
      await B.context.setOffline(false);
      await goOnline(B);
      return [a, b, !!pushed];
    };

    k = 1200;
    const home = card("Home");
    await freshFake("L0,L1,L2,L3", { tree: ROOT([home]) });
    let A = await profile("A");
    let B = await profile("B");
    await sleep(1000);
    const published = await publishFixtures();
    const [a, b, pushed] = await offlineAdds(A, B);
    const notice = await until(
      async () =>
        (await B.page.locator("body").innerText()).includes("A card of this type already exists"),
      15000,
      250,
    );
    const rejected = await until(
      () =>
        B.page.evaluate(() =>
          window.__syncLog.some((s) =>
            (s.rejected ?? []).some((r) => r.code === "singleton-exists"),
          ),
        ),
      5000,
      250,
    );
    const one = await until(
      async () => (await prefsCount(A.page)) === 1 && (await prefsCount(B.page)) === 1,
      15000,
      250,
    );
    R.record(
      "E18a L2 fake with the fixture schemas published: two pages each add a prefs card offline; the first reconnects and its card reaches the fake, then the second reconnects → the second push is rejected singleton-exists, that page drops its card with the notice; both end with one",
      published.status === 200 &&
        !a.isError &&
        !b.isError &&
        pushed &&
        !!notice &&
        !!rejected &&
        !!one,
      J({
        published: published.status,
        pushed,
        a: a.text,
        b: b.text,
        notice: !!notice,
        rejected: !!rejected,
        one: !!one,
      }),
    );
    for (const p of profiles.splice(0)) await p.context.close();

    await freshFake("L0,L1", { tree: ROOT([home]) });
    A = await profile("A1");
    B = await profile("B1");
    await sleep(1000);
    await publishFixtures();
    const [a1, b1] = await offlineAdds(A, B, false);
    const two = await until(
      async () => (await prefsCount(A.page)) === 2 && (await prefsCount(B.page)) === 2,
      20000,
      250,
    );
    const quiet = !(await B.page.locator("body").innerText()).includes(
      "A card of this type already exists",
    );
    R.record(
      "E18b the same in L0/L1 document mode ends with two prefs on both pages and no error",
      !a1.isError && !b1.isError && !!two && quiet,
      J({
        two: !!two,
        quiet,
        a: await prefsCount(A.page),
        b: await prefsCount(B.page),
      }),
    );
  } catch (e) {
    R.record("E18 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    for (const p of profiles) await p.context.close().catch(() => {});
    app?.close();
  }
}

await stopFake();
consoleCheck(
  R,
  log.filter((l) => !l.text.includes("ERR_INTERNET_DISCONNECTED")),
);
await browser.close();
R.finish();
