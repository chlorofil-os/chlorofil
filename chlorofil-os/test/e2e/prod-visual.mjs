/**
 * Production visual walkthrough: index.html as `vite build` ships it, built by setup.mjs into
 * test/e2e/out/builds/prod-visual with the mount's `assistant.endpoint` set to `/assistant` (workspace
 * `WS`), and the plain chlorofil-os/dist (no assistant option). Each is served by a small Node
 * static server (any path its file, else index.html); `/assistant/` is proxied (prefix stripped)
 * to the contract fake started with `--features assistant` and a scripted turn. Journeys run
 * through the UI only (a production build has no `window.__chlorofil`): desktop 1440×900 in a
 * light and a dark pass (both recorded with `recordVideo`), a narrow 390×844 touch pass, and a
 * pass on the plain build (no model provider, so no "Assistant" in the workspace menu, decision
 * 116). Every step is an assertion plus a full-page screenshot `NN-step-name.png`; screenshots
 * are for review, never compared. The suite fails on any failed assertion, console error, page
 * error or failed same-origin request. The report is a static gallery at
 * test/e2e/out/prod-visual/index.html.
 * Usage: npm run test:e2e -- prod-visual   (env: HEADED=1, SLOWMO=<ms>, DEBUG=1)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer, request as httpRequest } from "node:http";
import { createServer as createNetServer } from "node:net";
import { extname, join, normalize, relative } from "node:path";
import { chromium } from "@playwright/test";
import { APP, BUILDS, OUT, REPO, createReporter, frames, settleAnimations } from "./lib.mjs";
import { parkPointer } from "./pointer.mjs";

/** `hash` is card `id`'s URL in whichever workspace is active (spec 05-shell §2.5, decision 250). */
const isCardHash = (hash, id) => new RegExp(`^#/w/[^/]+/c/${id}$`).test(hash);

const R = createReporter("prod-visual");
const J = JSON.stringify;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIST = join(APP, "dist");
/** The build with the assistant endpoint (setup.mjs `prod-visual`, the same `WS`). */
const SITE = join(BUILDS, "prod-visual");
const DIR = join(OUT, "prod-visual");
const FAKE = join(REPO, "contract", "fake", "server.mjs");
const WS = "7e1a0000-0000-4000-8000-00000000c0de";
const DESKTOP = { width: 1440, height: 900 };
const NARROW = { width: 390, height: 844 };

/** Whether the navigation panel is docked (≥ 1024px in either layout, decision 223). */
const panelDocked = async (page) =>
  (await page.locator("#chlorofil-nav-panel").getAttribute("data-panel-mode")) === "docked";

/**
 * After a row is activated: an overlay closes, a docked panel stays open (spec 05-shell §2.3).
 * True when the panel did what its mode says.
 */
async function panelClosedAfterRow(page, docked) {
  const panel = page.locator("#chlorofil-nav-panel");
  if (!docked) return !!(await until(() => panel.isHidden(), 3000));
  await sleep(300);
  return panel.isVisible();
}
const ASIDE = "aside[data-docked-card] [data-chlorofil-assistant]";
const TILES = "main article[data-chlorofil-card]";
/** The root's title in a fresh browser workspace (core/workspace.ts). */
const ROOT_TITLE = "ChloroFilOS Workspace";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain",
};

/** The assistant's scripted turns: a create call and its follow-up text, once per desktop pass. */
const TURN = [
  {
    text: "Adding the note.",
    toolCalls: [
      {
        name: "workspace.card.create",
        arguments: { parentId: "root", type: "note", title: "Shopping list" },
      },
    ],
  },
  { text: "Added the note Shopping list." },
];

/** A port nothing listens on right now. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createNetServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

/** Polls `fn` until it returns a truthy value or `timeout` ms pass; returns the last value. */
async function until(fn, timeout = 5000, step = 50) {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await Promise.resolve()
      .then(fn)
      .catch(() => undefined);
    if (v || Date.now() > end) return v;
    await sleep(step);
  }
}

/** The contract fake with the assistant feature and the scripted turns; one workspace `WS`. */
async function startFake() {
  const port = await freePort();
  const script = join(DIR, "assistant-script.json");
  writeFileSync(script, J([...TURN, ...TURN, ...TURN]));
  const lines = [];
  const child = spawn(process.execPath, [
    FAKE,
    "--port",
    String(port),
    "--levels",
    "L0",
    "--features",
    "assistant",
    "--assistant-script",
    script,
  ]);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
    child.stdout.on("data", (chunk) => {
      for (const line of String(chunk).split("\n").filter(Boolean)) {
        lines.push(line);
        if (process.env.DEBUG) console.log(`fake: ${line}`);
        if (line.startsWith("listening")) {
          clearTimeout(timer);
          resolve();
        }
      }
    });
    child.stderr.on("data", (chunk) => lines.push(`stderr: ${chunk}`));
  });
  const url = `http://127.0.0.1:${port}`;
  const root = {
    id: "root",
    title: "Workspace",
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: { canDelete: false, canResize: false, canMove: false },
    children: [],
  };
  const res = await fetch(`${url}/workspaces/${WS}/document`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-None-Match": "*" },
    body: J({ tree: root }),
  });
  if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
  return {
    url,
    lines,
    stop: () =>
      new Promise((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once("exit", resolve);
        child.kill("SIGTERM");
      }),
  };
}

/** Throws unless `dir` holds a build. */
function requireBuild(dir) {
  if (!existsSync(join(dir, "index.html")))
    throw new Error(`no build at ${dir} (run the suite through npm run test:e2e)`);
}

/**
 * A static server for `dir` on a free loopback port: `/assistant/` proxied (prefix stripped) to
 * `upstream` or 404 without one, any other path its file or index.html.
 */
async function serveSite(dir, upstream) {
  const send = (res, status, file) => {
    res.writeHead(status, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  };
  const notFound = (res) => {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("404 Not Found");
  };
  const fileOf = (path) => {
    const file = normalize(join(dir, path));
    if (relative(dir, file).startsWith("..")) return null;
    return existsSync(file) && statSync(file).isFile() ? file : null;
  };
  const server = createHttpServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    if (path.startsWith("/assistant/")) {
      if (!upstream) return notFound(res);
      const target = new URL(req.url.slice("/assistant".length), upstream);
      const headers = { ...req.headers, host: target.host };
      const proxied = httpRequest(target, { method: req.method, headers }, (up) => {
        res.writeHead(up.statusCode ?? 502, up.headers);
        up.pipe(res);
      });
      proxied.on("error", () => {
        res.writeHead(502);
        res.end();
      });
      req.pipe(proxied);
      return;
    }
    const file = path === "/" ? null : fileOf(path);
    return send(res, 200, file ?? join(dir, "index.html"));
  });
  const port = await freePort();
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${port}/`,
    origin: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

/**
 * A pass: one browser context and page on `site`, its screenshots in out/prod-visual/<name>/,
 * its console and network problems in `log` (`ignore(entry)` drops the expected ones).
 */
async function openPass(browser, name, site, { video = false, ignore = () => false, ...ctx }) {
  const dir = join(DIR, name);
  mkdirSync(dir, { recursive: true });
  const context = await browser.newContext({
    reducedMotion: "reduce",
    acceptDownloads: true,
    ...(video ? { recordVideo: { dir: join(dir, "video"), size: ctx.viewport } } : {}),
    ...ctx,
  });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: site.origin });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const pass = { name, dir, context, page, site, steps: [], log: [], responses: [], n: 0 };
  const push = (entry) => {
    if (ignore(entry)) return;
    pass.log.push(entry);
    if (process.env.DEBUG) console.log(`[${name}] ${entry.kind}: ${entry.text}`);
  };
  const sameOrigin = (url) => url === site.origin || url.startsWith(`${site.origin}/`);
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning")
      push({ kind: `console.${m.type()}`, text: m.text(), url: m.location()?.url ?? "" });
  });
  page.on("pageerror", (e) => push({ kind: "pageerror", text: String(e?.stack ?? e) }));
  page.on("requestfailed", (req) => {
    if (sameOrigin(req.url()))
      push({
        kind: "requestfailed",
        text: `${req.method()} ${req.url()} ${req.failure()?.errorText}`,
      });
  });
  page.on("response", (res) => {
    if (!sameOrigin(res.url())) return;
    pass.responses.push({ url: res.url(), status: res.status() });
    if (res.status() >= 400)
      push({ kind: "http", text: `${res.request().method()} ${res.url()} ${res.status()}` });
  });
  return pass;
}

/** Closes menus and dialogs a failed step left open (Escape while one shows, at most 3 times). */
async function recover(page) {
  for (let i = 0; i < 3; i++) {
    const open = await page
      .locator('[aria-modal="true"], [role="menu"]')
      .count()
      .catch(() => 0);
    if (!open) return;
    await page.keyboard.press("Escape");
    await frames(page, 2).catch(() => {});
  }
}

/**
 * One step of `pass`: runs `fn` (must return `{ ok, detail, after }`; anything else, or a throw, is
 * a failure),
 * lets the page settle, takes the full-page screenshot `NN-name.png`, records the result, then
 * runs `after` (cleanup that should not be in the picture).
 */
async function step(pass, name, fn) {
  const n = String(++pass.n).padStart(2, "0");
  const file = `${n}-${name}.png`;
  let ok = false;
  let detail = "";
  let after = null;
  try {
    const r = await fn();
    ok = typeof r === "object" && r !== null && r.ok === true;
    detail = typeof r === "object" && r !== null ? (r.detail ?? "") : "";
    after = typeof r === "object" && r !== null ? (r.after ?? null) : null;
  } catch (e) {
    detail = `threw: ${String(e?.message ?? e).split("\n")[0]}`;
    if (process.env.DEBUG) console.log(e);
  }
  await frames(pass.page, 2).catch(() => {});
  await sleep(120);
  await pass.page.screenshot({ path: join(pass.dir, file), fullPage: true }).catch(() => {});
  R.record(`${pass.name} ${n} ${name}`, ok, detail);
  pass.steps.push({ n, name, ok, detail, file: `${pass.name}/${file}` });
  try {
    if (after) await after();
  } catch (e) {
    R.info(`${pass.name} ${n} ${name}: cleanup threw ${String(e?.message ?? e).split("\n")[0]}`);
  }
  if (!ok) await recover(pass.page);
}

/* ------------------------------------------------------------------ page helpers */

const stageId = (page) => page.locator("main").getAttribute("data-chlorofil-card");
const waitStage = (page, id, timeout = 5000) =>
  until(async () => (await stageId(page)) === id, timeout);
const isDark = (page) => page.evaluate(() => document.documentElement.classList.contains("dark"));
const titleBar = (page) => page.locator("main > header");
const tile = (page, id) => page.locator(`${TILES}[data-chlorofil-card="${id}"]`);
const tileIds = (page) =>
  page.locator(TILES).evaluateAll((els) => els.map((el) => el.getAttribute("data-chlorofil-card")));

/** The stage's tiles in order as `{ id, title }`. */
const tilesNow = (page) =>
  page.locator(TILES).evaluateAll((els) =>
    els.map((el) => ({
      id: el.getAttribute("data-chlorofil-card"),
      title: (el.querySelector("[data-tile-title]")?.innerText ?? "").split("\n").pop().trim(),
    })),
  );
const titlesNow = async (page) => (await tilesNow(page)).map((t) => t.title);

/** Runs `act` and returns the id of the tile it added to the stage. */
async function added(page, act) {
  const before = new Set(await tileIds(page));
  await act();
  const id = await until(async () => (await tileIds(page)).find((x) => !before.has(x)), 5000);
  if (!id) throw new Error("no tile was added");
  return id;
}

/**
 * Renames the tile `id` the way a user does: click the bar's title (unless it is already in edit
 * mode, as a just-created card is), select all, type, Enter.
 */
async function renameTile(page, id, title) {
  const footer = tile(page, id).locator("[data-tile-title]");
  const input = footer.locator("input");
  const editing = await until(() => input.count(), 1000);
  if (!editing) await footer.locator("button").first().click();
  await input.waitFor({ timeout: 3000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(title);
  await page.keyboard.press("Enter");
  await input.waitFor({ state: "detached", timeout: 3000 });
}

/** Plus in the stage title bar; picks `label` from its menu. */
async function plus(page, label) {
  await titleBar(page).getByRole("button", { name: "Add card", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Add card" });
  await menu.waitFor({ timeout: 3000 });
  await menu.getByRole("menuitem", { name: label, exact: true }).click();
}

/** Opens the workspace menu `[⋯]`; resolves to the menu. */
async function workspaceMenu(page) {
  await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
  const menu = page.getByRole("menu", { name: "Workspace menu" });
  await menu.waitFor({ timeout: 3000 });
  return menu;
}

/** The card menu of tile `id` from its `⋮` button; resolves to the menu. */
async function cardMenu(page, id) {
  await tile(page, id).getByRole("button", { name: "Card actions", exact: true }).click();
  const menu = page.locator("#chlorofil-card-menu");
  await menu.waitFor({ timeout: 3000 });
  return menu;
}

const openTile = (page, id) =>
  tile(page, id).getByRole("button", { name: "Open", exact: true }).click();
const zoomOut = (page) =>
  titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
const crumbs = (page) =>
  page
    .getByRole("navigation", { name: "Card path" })
    .first()
    .innerText()
    .then((t) => t.replace(/\s+/g, " ").trim());

/** Goes to root through the breadcrumb (no-op at root). */
async function toRoot(page) {
  if ((await stageId(page)) === "root") return;
  await page
    .getByRole("navigation", { name: "Card path" })
    .first()
    .getByRole("button", { name: ROOT_TITLE, exact: true })
    .click();
  await waitStage(page, "root");
}

/**
 * A real mouse drag of tile `src` onto tile `dst`'s header at `fx` of its width (0.5 = nest),
 * grabbed near its body's bottom-right corner (the child icons fill the body from its top-left),
 * left of the tile's corner resize handle (spec 05-shell §1.6), which a press there would resize.
 */
async function dragTile(page, src, dst, fx) {
  await settleAnimations(page);
  const from = await tile(page, src).locator(":scope > header + div").boundingBox();
  const to = await tile(page, dst).locator(":scope > header").boundingBox();
  const box = await tile(page, dst).boundingBox();
  const x = from.x + from.width - 32;
  const y = from.y + from.height - 12;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 20, y - 20, { steps: 4 });
  await page.mouse.move(box.x + box.width * fx, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await frames(page, 3);
}

/** The id of the element that has keyboard focus, as a tile or tree row. */
const activeId = (page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    return {
      role: el?.getAttribute("role") ?? el?.tagName.toLowerCase() ?? null,
      tree: el?.getAttribute("data-tree-id") ?? null,
      card: el?.closest("[data-chlorofil-card]")?.getAttribute("data-chlorofil-card") ?? null,
      label: el?.getAttribute("aria-label") ?? null,
    };
  });

/* ------------------------------------------------------------------ desktop journey */

/** The desktop journey; `theme` is the pass's theme ("light" or "dark"). */
async function desktopJourney(pass, theme) {
  const { page } = pass;
  const ids = {};
  const exportFile = join(pass.dir, "export.json");
  let exported = [];

  await step(pass, "first-load", async () => {
    await page.goto(pass.site.url, { waitUntil: "load" });
    await page.locator("main[data-chlorofil-card]").waitFor({ timeout: 15000 });
    await frames(page, 2);
    const actions = page.getByRole("group", { name: "Suggested actions" });
    await actions.waitFor({ timeout: 5000 });
    const buttons = (await actions.getByRole("button").allInnerTexts()).map((t) => t.trim());
    const stage = await stageId(page);
    const tiles = (await tileIds(page)).length;
    const dark = await isDark(page);
    return {
      ok:
        stage === "root" &&
        tiles === 0 &&
        J(buttons) === J(["Add card", "Add note", "Import workspace…"]) &&
        dark,
      detail: J({ stage, tiles, buttons, dark }),
    };
  });

  await step(pass, `theme-${theme}`, async () => {
    let menu = await workspaceMenu(page);
    const darkChecked = await menu
      .getByRole("menuitemradio", { name: "Dark", exact: true })
      .getAttribute("aria-checked");
    await menu.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    const light = !!(await until(async () => !(await isDark(page)), 3000));
    let back = true;
    if (theme === "dark") {
      menu = await workspaceMenu(page);
      await menu.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
      back = !!(await until(() => isDark(page), 3000));
    }
    const dark = await isDark(page);
    return {
      ok: darkChecked === "true" && light && back && dark === (theme === "dark"),
      detail: J({ darkChecked, light, back, dark }),
    };
  });

  await step(pass, "empty-state-add-note", async () => {
    ids.note = await added(page, () =>
      page
        .getByRole("group", { name: "Suggested actions" })
        .getByRole("button", { name: "Add note", exact: true })
        .click(),
    );
    const tiles = await tilesNow(page);
    return { ok: tiles.length === 1, detail: J(tiles) };
  });

  await step(pass, "rename-inline", async () => {
    await renameTile(page, ids.note, "Groceries");
    const titles = await titlesNow(page);
    return { ok: J(titles) === J(["Groceries"]), detail: J(titles) };
  });

  await step(pass, "plus-add-cards", async () => {
    for (const title of ["Alpha", "Beta", "Gamma"]) {
      ids[title] = await added(page, () => plus(page, "Card"));
      await renameTile(page, ids[title], title);
    }
    const titles = await titlesNow(page);
    return { ok: J(titles) === J(["Groceries", "Alpha", "Beta", "Gamma"]), detail: J(titles) };
  });

  await step(pass, "type-in-note", async () => {
    await openTile(page, ids.note);
    await waitStage(page, ids.note);
    const box = page.getByRole("textbox", { name: "Note text" });
    await box.click();
    await page.keyboard.type("milk, eggs, bread");
    const value = await box.inputValue();
    return { ok: value === "milk, eggs, bread", detail: J({ value }) };
  });

  await step(pass, "zoom-out", async () => {
    await zoomOut(page);
    const atRoot = await waitStage(page, "root");
    const text = await until(async () => {
      const t = await tile(page, ids.note).innerText();
      return t.includes("milk, eggs, bread") ? t : null;
    }, 3000);
    const focus = await activeId(page);
    return {
      ok: !!atRoot && !!text && focus.card === ids.note,
      detail: J({ atRoot, text: text?.replace(/\s+/g, " "), focus }),
    };
  });

  await step(pass, "zoom-in-nested", async () => {
    await openTile(page, ids.Alpha);
    await waitStage(page, ids.Alpha);
    ids.child = await added(page, () =>
      page
        .getByRole("group", { name: "Suggested actions" })
        .getByRole("button", { name: "Add card", exact: true })
        .click(),
    );
    await renameTile(page, ids.child, "Alpha child");
    await openTile(page, ids.child);
    const shown = await waitStage(page, ids.child);
    const path = await crumbs(page);
    return {
      ok: !!shown && /Workspace.*Alpha.*Alpha child/.test(path),
      detail: J({ shown, path }),
    };
  });

  await step(pass, "breadcrumb-nav", async () => {
    await page
      .getByRole("navigation", { name: "Card path" })
      .first()
      .getByRole("button", { name: "Alpha", exact: true })
      .click();
    const shown = await waitStage(page, ids.Alpha);
    const hash = await page.evaluate(() => location.hash);
    return { ok: !!shown && isCardHash(hash, ids.Alpha), detail: J({ shown, hash }) };
  });

  await step(pass, "deep-link-reload", async () => {
    await openTile(page, ids.child);
    await waitStage(page, ids.child);
    const hash = await page.evaluate(() => location.hash);
    await page.reload({ waitUntil: "load" });
    await page.locator("main[data-chlorofil-card]").waitFor({ timeout: 15000 });
    const shown = await waitStage(page, ids.child);
    const path = await crumbs(page);
    return {
      ok: isCardHash(hash, ids.child) && !!shown && /Alpha child/.test(path),
      detail: J({ hash, shown, path }),
    };
  });

  await step(pass, "nav-panel-open", async () => {
    await toRoot(page);
    await titleBar(page)
      .getByRole("button", { name: "Show navigation panel", exact: true })
      .click();
    const nav = page.getByRole("navigation", { name: "Workspace" });
    await nav.waitFor({ timeout: 3000 });
    const rows = await page
      .locator("#chlorofil-nav-cards [role=treeitem]")
      .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    return {
      ok: [ROOT_TITLE, "Groceries", "Alpha", "Beta", "Gamma"].every((t) => rows.includes(t)),
      detail: J({ rows }),
    };
  });

  await step(pass, "nav-tree-expand", async () => {
    const row = page.locator(`#chlorofil-nav-cards [data-tree-id="${ids.Alpha}"]`);
    const childRow = page.locator(`#chlorofil-nav-cards [data-tree-id="${ids.child}"]`);
    const initially = await row.getAttribute("aria-expanded");
    if (initially === "true") {
      await row.locator("[data-tree-chevron]").click();
      await childRow.waitFor({ state: "detached", timeout: 3000 });
    }
    const collapsed = await row.getAttribute("aria-expanded");
    await row.locator("[data-tree-chevron]").click();
    await childRow.waitFor({ timeout: 3000 });
    const expanded = await row.getAttribute("aria-expanded");
    return {
      ok: collapsed === "false" && expanded === "true",
      detail: J({ initially, collapsed, expanded }),
    };
  });

  await step(pass, "nav-pin", async () => {
    await page
      .locator(`#chlorofil-nav-cards [data-tree-id="${ids.Beta}"]`)
      .click({ button: "right" });
    const menu = page.locator("#chlorofil-card-menu");
    await menu.waitFor({ timeout: 3000 });
    await menu.getByRole("menuitem", { name: "Pin to panel", exact: true }).click();
    const pinned = await until(
      () => page.locator(`#chlorofil-nav-pinned [data-tree-id="${ids.Beta}"]`).count(),
      3000,
    );
    return { ok: !!pinned, detail: J({ pinned }) };
  });

  await step(pass, "nav-recent", async () => {
    const recent = await page
      .locator("#chlorofil-nav-recent [role=treeitem]")
      .evaluateAll((els) => els.map((e) => e.textContent.trim()));
    const docked = await panelDocked(page);
    await page.locator(`#chlorofil-nav-recent [data-tree-id="${ids.note}"]`).click();
    const shown = await waitStage(page, ids.note);
    const closed = await panelClosedAfterRow(page, docked);
    return {
      ok: recent.includes("Groceries") && recent.includes("Alpha child") && !!shown && closed,
      detail: J({ recent, shown, docked, closed }),
    };
  });

  await step(pass, "quick-switcher-search", async () => {
    await page.keyboard.press("Escape");
    await waitStage(page, "root");
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Jump to card" });
    await dialog.waitFor({ timeout: 3000 });
    await page.keyboard.type("Gamma");
    const option = await until(() => dialog.getByRole("option", { name: /Gamma/ }).count(), 3000);
    return { ok: !!option, detail: J({ option }) };
  });

  await step(pass, "quick-switcher-jump", async () => {
    await page.keyboard.press("Enter");
    const shown = await waitStage(page, ids.Gamma);
    const closed = await page.getByRole("dialog", { name: "Jump to card" }).count();
    return { ok: !!shown && closed === 0, detail: J({ shown, closed }) };
  });

  await step(pass, "command-palette", async () => {
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog", { name: "Jump to card" });
    await dialog.waitFor({ timeout: 3000 });
    await page.keyboard.type(">card settings");
    const options = await until(async () => {
      const names = await dialog
        .getByRole("option")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      return names.some((n) => /^Card settings/.test(n ?? "")) ? names : null;
    }, 3000);
    return { ok: !!options, detail: J({ options }) };
  });

  await step(pass, "command-palette-run", async () => {
    await page
      .getByRole("dialog", { name: "Jump to card" })
      .getByRole("option", { name: /^Card settings/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog", { name: "Settings: Gamma" });
    const shown = await until(() => dialog.isVisible(), 3000);
    return {
      ok: !!shown,
      detail: J({ shown }),
      after: async () => {
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached", timeout: 3000 });
      },
    };
  });

  await step(pass, "card-menu-right-click", async () => {
    await page.keyboard.press("Escape");
    await waitStage(page, "root");
    await tile(page, ids.Gamma).locator(":scope > header + div").click({ button: "right" });
    const menu = page.getByRole("menu", { name: "Actions for Gamma" });
    await menu.waitFor({ timeout: 3000 });
    const items = (await menu.getByRole("menuitem").allInnerTexts()).map((t) =>
      t.replace(/\s+/g, " ").trim(),
    );
    const want = [
      "Open",
      "Rename",
      "Pin to panel",
      "Copy link",
      "Move to…",
      "Duplicate",
      "Settings",
      "Delete",
    ];
    return {
      ok: want.every((w) => items.some((i) => i.startsWith(w))),
      detail: J({ items }),
    };
  });

  await step(pass, "move-to-picker", async () => {
    await page
      .getByRole("menu", { name: "Actions for Gamma" })
      .getByRole("menuitem", { name: "Move to…", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "Move “Gamma” to…" });
    await dialog.waitFor({ timeout: 3000 });
    const target = await dialog.locator(`[role=option][data-picker-id="${ids.Alpha}"]`).count();
    return { ok: target === 1, detail: J({ target }) };
  });

  await step(pass, "move-to-done", async () => {
    const dialog = page.getByRole("dialog", { name: "Move “Gamma” to…" });
    await dialog.locator(`[role=option][data-picker-id="${ids.Alpha}"]`).click();
    await dialog.waitFor({ state: "detached", timeout: 3000 });
    const titles = await until(async () => {
      const t = await titlesNow(page);
      return t.includes("Gamma") ? null : t;
    }, 3000);
    const icon = await tile(page, ids.Alpha)
      .locator(`button[data-chlorofil-card="${ids.Gamma}"]`)
      .count();
    return { ok: !!titles && icon === 1, detail: J({ titles, icon }) };
  });

  await step(pass, "duplicate", async () => {
    const menu = await cardMenu(page, ids.Beta);
    ids.copy = await added(page, () => menu.getByRole("menuitem", { name: /^Duplicate/ }).click());
    const titles =
      (await until(async () => {
        const t = await titlesNow(page);
        return t.includes("Beta (copy)") ? t : null;
      }, 3000)) ?? (await titlesNow(page));
    return { ok: titles.includes("Beta (copy)"), detail: J({ titles }) };
  });

  await step(pass, "copy-link", async () => {
    await page.evaluate(() => navigator.clipboard.writeText(""));
    const menu = await cardMenu(page, ids.Beta);
    await menu.getByRole("menuitem", { name: "Copy link", exact: true }).click();
    const text = await until(async () => {
      const t = await page.evaluate(() => navigator.clipboard.readText());
      return t ? t : null;
    }, 3000);
    return {
      ok:
        text?.startsWith(`${pass.site.origin}/#/w/`) &&
        isCardHash(text.slice(text.indexOf("#")), ids.Beta),
      detail: J({ text }),
    };
  });

  await step(pass, "settings-dialog", async () => {
    const menu = await cardMenu(page, ids.Beta);
    await menu.getByRole("menuitem", { name: "Settings", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Settings: Beta" });
    await dialog.waitFor({ timeout: 3000 });
    const text = await dialog.innerText();
    return {
      ok: text.includes(ids.Beta) && text.includes("Card"),
      detail: J({ text: text.replace(/\s+/g, " ").slice(0, 200) }),
      after: async () => {
        await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
        await dialog.waitFor({ state: "detached", timeout: 3000 });
      },
    };
  });

  await step(pass, "drag-reparent", async () => {
    await dragTile(page, ids.copy, ids.Beta, 0.5);
    const titles = await until(async () => {
      const t = await titlesNow(page);
      return t.includes("Beta (copy)") ? null : t;
    }, 3000);
    const icon = await tile(page, ids.Beta)
      .locator(`button[data-chlorofil-card="${ids.copy}"]`)
      .count();
    return { ok: !!titles && icon === 1, detail: J({ titles, icon }) };
  });

  await step(pass, "drag-reorder", async () => {
    await dragTile(page, ids.Beta, ids.Alpha, 0.1);
    const titles = await until(async () => {
      const t = await titlesNow(page);
      return J(t) === J(["Groceries", "Beta", "Alpha"]) ? t : null;
    }, 3000);
    return { ok: !!titles, detail: J({ titles: titles ?? (await titlesNow(page)) }) };
  });

  await step(pass, "link-picker", async () => {
    await plus(page, "Link to existing card…");
    const dialog = page.getByRole("dialog", { name: "Link to an existing card" });
    await dialog.waitFor({ timeout: 3000 });
    const target = await dialog.locator(`[role=option][data-picker-id="${ids.note}"]`).count();
    return { ok: target === 1, detail: J({ target }) };
  });

  await step(pass, "link-created", async () => {
    const dialog = page.getByRole("dialog", { name: "Link to an existing card" });
    ids.link = await added(page, () =>
      dialog.locator(`[role=option][data-picker-id="${ids.note}"]`).click(),
    );
    const text =
      (await until(async () => {
        const t = await tile(page, ids.link).innerText();
        return /Link/.test(t) ? t : null;
      }, 3000)) ?? (await tile(page, ids.link).innerText());
    const title = (await tilesNow(page)).find((t) => t.id === ids.link)?.title;
    return {
      ok: title === "Groceries" && /Link/.test(text),
      detail: J({ title, text: text.replace(/\s+/g, " ") }),
    };
  });

  await step(pass, "link-follow", async () => {
    await openTile(page, ids.link);
    const shown = await waitStage(page, ids.note);
    return { ok: !!shown, detail: J({ stage: await stageId(page) }) };
  });

  await step(pass, "trash-add", async () => {
    await toRoot(page);
    ids.trash = await added(page, () => plus(page, "Trash"));
    const input = tile(page, ids.trash).locator("[data-tile-title] input");
    if (await until(() => input.count(), 1000)) {
      await page.keyboard.press("Enter");
      await input.waitFor({ state: "detached", timeout: 3000 });
    }
    const title = (await tilesNow(page)).find((t) => t.id === ids.trash)?.title;
    return { ok: title === "Trash", detail: J({ title }) };
  });

  await step(pass, "trash-delete", async () => {
    const menu = await cardMenu(page, ids.Beta);
    await menu.getByRole("menuitem", { name: /^Delete/ }).click();
    const gone = await until(async () => !(await tileIds(page)).includes(ids.Beta), 3000);
    const dialogs = await page.locator('[aria-modal="true"]').count();
    const trashText =
      (await until(async () => {
        const t = (await tile(page, ids.trash).innerText()).replace(/\s+/g, " ");
        return /1 item/.test(t) ? t : null;
      }, 3000)) ?? (await tile(page, ids.trash).innerText()).replace(/\s+/g, " ");
    return {
      ok: !!gone && dialogs === 0 && /1 item/.test(trashText),
      detail: J({ gone, dialogs, trashText }),
    };
  });

  await step(pass, "trash-view", async () => {
    await openTile(page, ids.trash);
    await waitStage(page, ids.trash);
    const row = page.locator(`main [data-trash-item="${ids.Beta}"]`);
    await row.waitFor({ timeout: 3000 });
    const text = (await row.innerText()).replace(/\s+/g, " ");
    return { ok: (await row.isVisible()) && text.includes("Beta"), detail: J({ row: text }) };
  });

  await step(pass, "trash-restore", async () => {
    await page
      .locator(`main [data-trash-item="${ids.Beta}"]`)
      .getByRole("button", { name: "Restore", exact: true })
      .click();
    const empty = await until(() => page.getByText("The trash is empty.").isVisible(), 3000);
    await zoomOut(page);
    await waitStage(page, "root");
    const back = await until(async () => (await tileIds(page)).includes(ids.Beta), 3000);
    return { ok: !!empty && !!back, detail: J({ empty, back, titles: await titlesNow(page) }) };
  });

  await step(pass, "trash-empty-dialog", async () => {
    const menu = await cardMenu(page, ids.link);
    await menu.getByRole("menuitem", { name: /^Delete/ }).click();
    await until(async () => !(await tileIds(page)).includes(ids.link), 3000);
    await openTile(page, ids.trash);
    await waitStage(page, ids.trash);
    await page.getByRole("button", { name: "Empty trash", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Empty the trash?" });
    await dialog.waitFor({ timeout: 3000 });
    const text = (await dialog.innerText()).replace(/\s+/g, " ");
    return { ok: /Permanently delete 1 item/.test(text), detail: J({ text }) };
  });

  await step(pass, "trash-emptied", async () => {
    const dialog = page.getByRole("dialog", { name: "Empty the trash?" });
    await dialog.getByRole("button", { name: "Empty trash", exact: true }).click();
    await dialog.waitFor({ state: "detached", timeout: 3000 });
    const empty = await until(() => page.getByText("The trash is empty.").isVisible(), 3000);
    return { ok: !!empty, detail: J({ empty }) };
  });

  await step(pass, "undo", async () => {
    await zoomOut(page);
    await waitStage(page, "root");
    const before =
      (await until(async () => {
        const t = await tilesNow(page);
        const ready = [ids.Beta, ids.trash].every((id) => t.some((x) => x.id === id));
        return ready && t.every((x) => x.title) ? t.map((x) => x.title) : null;
      }, 3000)) ?? (await titlesNow(page));
    const menu = await cardMenu(page, ids.Beta);
    await menu.getByRole("menuitem", { name: /^Delete/ }).click();
    const gone = await until(async () => !(await tileIds(page)).includes(ids.Beta), 3000);
    await page.keyboard.press("Control+z");
    const back = await until(async () => J(await titlesNow(page)) === J(before), 3000);
    return { ok: !!gone && !!back, detail: J({ gone, back, titles: await titlesNow(page) }) };
  });

  await step(pass, "classic-layout", async () => {
    const menu = await workspaceMenu(page);
    await menu.getByRole("menuitemradio", { name: "Classic", exact: true }).click();
    const exportButton = page.getByRole("button", { name: "Export", exact: true });
    const shown = await until(() => exportButton.first().isVisible(), 3000);
    return { ok: !!shown, detail: J({ shown }) };
  });

  await step(pass, "classic-theme-toggle", async () => {
    const before = await isDark(page);
    await page.getByRole("button", { name: /^Switch to (dark|light) theme$/ }).click();
    const flipped = await until(async () => (await isDark(page)) !== before, 3000);
    return {
      ok: !!flipped,
      detail: J({ before, after: await isDark(page) }),
      after: async () => {
        await page.getByRole("button", { name: /^Switch to (dark|light) theme$/ }).click();
        await until(async () => (await isDark(page)) === before, 3000);
      },
    };
  });

  await step(pass, "export-download", async () => {
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 5000 }),
      page.getByRole("button", { name: "Export", exact: true }).click(),
    ]);
    await download.saveAs(exportFile);
    exported = await titlesNow(page);
    const name = download.suggestedFilename();
    const text = readFileSync(exportFile, "utf8");
    const parsed = JSON.parse(text);
    return {
      ok:
        name.endsWith(".json") &&
        ["Groceries", "Alpha", "Beta", "Alpha child", "Gamma"].every((t) => text.includes(J(t))) &&
        typeof parsed === "object",
      detail: J({ name, bytes: text.length }),
    };
  });

  await step(pass, "import-confirm", async () => {
    await renameTile(page, ids.note, "Changed after export");
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      page.getByRole("button", { name: "Import", exact: true }).click(),
    ]);
    await chooser.setFiles(exportFile);
    const dialog = page.getByRole("dialog", { name: "Replace the workspace?" });
    await dialog.waitFor({ timeout: 3000 });
    const text = (await dialog.innerText()).replace(/\s+/g, " ");
    const m = /\((\d+) cards\) with the imported one \((\d+) cards\)/.exec(text);
    return { ok: !!m && m[1] === m[2], detail: J({ text }) };
  });

  await step(pass, "import-replaced", async () => {
    const before = await titlesNow(page);
    const dialog = page.getByRole("dialog", { name: "Replace the workspace?" });
    await dialog.getByRole("button", { name: "Replace current workspace", exact: true }).click();
    await dialog.waitFor({ state: "detached", timeout: 3000 });
    await frames(page, 3);
    const titles = await until(async () => {
      const t = await titlesNow(page);
      return J(t) === J(exported) ? t : null;
    }, 3000);
    return {
      ok: before.includes("Changed after export") && !!titles,
      detail: J({ exported, before, after: await titlesNow(page) }),
    };
  });

  await step(pass, "cards-layout", async () => {
    const menu = await workspaceMenu(page);
    await menu.getByRole("menuitemradio", { name: "Cards", exact: true }).click();
    const inTitleBar = await until(
      () => titleBar(page).getByRole("button", { name: "Workspace menu", exact: true }).isVisible(),
      3000,
    );
    return { ok: !!inTitleBar, detail: J({ inTitleBar }) };
  });

  const order = (await tilesNow(page)).map((t) => t.id);

  await step(pass, "keyboard-panel-arrows", async () => {
    await toRoot(page);
    await page.keyboard.press("Control+Backslash");
    const first = await until(async () => {
      const a = await activeId(page);
      return a.role === "treeitem" ? a : null;
    }, 3000);
    await page.keyboard.press("ArrowDown");
    const second = await activeId(page);
    return {
      ok: first?.tree === "root" && second.role === "treeitem" && second.tree !== "root",
      detail: J({ first, second }),
    };
  });

  await step(pass, "keyboard-enter-opens", async () => {
    for (let i = 0; i < 12; i++) {
      if ((await activeId(page)).tree === ids.Alpha) break;
      await page.keyboard.press("ArrowDown");
    }
    const row = await activeId(page);
    const docked = await panelDocked(page);
    await page.keyboard.press("Enter");
    const shown = await waitStage(page, ids.Alpha);
    const closed = await panelClosedAfterRow(page, docked);
    return {
      ok: row.tree === ids.Alpha && !!shown && closed,
      detail: J({ row, shown, docked, closed }),
    };
  });

  const next = order[order.indexOf(ids.Alpha) + 1] ?? null;

  await step(pass, "keyboard-next-sibling", async () => {
    await page.keyboard.press("Alt+Period");
    const shown = await waitStage(page, next);
    return { ok: !!next && !!shown, detail: J({ next, stage: await stageId(page) }) };
  });

  await step(pass, "keyboard-escape", async () => {
    await page.keyboard.press("Escape");
    const atRoot = await waitStage(page, "root");
    const focus = await until(async () => {
      const a = await activeId(page);
      return a.card === next ? a : null;
    }, 2000);
    return { ok: !!atRoot && !!focus, detail: J({ atRoot, focus: await activeId(page) }) };
  });

  await step(pass, "keyboard-back-and-up", async () => {
    await page.keyboard.press("Control+BracketLeft");
    const back = await waitStage(page, next);
    await page.keyboard.press("Alt+ArrowUp");
    const up = await waitStage(page, "root");
    return { ok: !!back && !!up, detail: J({ back, up }) };
  });

  await step(pass, "assistant-open", async () => {
    const menu = await workspaceMenu(page);
    await menu.getByRole("menuitemcheckbox", { name: "Assistant", exact: true }).click();
    const aside = page.locator(ASIDE);
    await aside.waitFor({ state: "visible", timeout: 5000 });
    const enabled = await until(() => aside.locator("textarea").isEnabled(), 5000);
    return { ok: !!enabled, detail: J({ enabled }) };
  });

  await step(pass, "assistant-turn", async () => {
    const input = page.locator(`${ASIDE} textarea`);
    await input.fill("Add a note called Shopping list");
    await input.press("Enter");
    const done = await until(
      async () =>
        (await page
          .locator(`${ASIDE} li[data-assistant-item="tool"][data-status="done"]`)
          .count()) > 0 &&
        (await page.locator(ASIDE).getByRole("button", { name: "Stop", exact: true }).count()) ===
          0 &&
        (await page.locator(`${ASIDE} li[data-assistant-item="assistant"]`).count()) > 0,
      15000,
    );
    const titles = await titlesNow(page);
    const text = (await page.locator(ASIDE).innerText()).replace(/\s+/g, " ");
    return {
      ok: !!done && titles.includes("Shopping list") && text.includes("Added the note"),
      detail: J({ done, titles, text: text.slice(-200) }),
    };
  });

  await step(pass, "reload-persistence", async () => {
    const before = { titles: await titlesNow(page), dark: await isDark(page) };
    await page.reload({ waitUntil: "load" });
    await page.locator("main[data-chlorofil-card]").waitFor({ timeout: 15000 });
    await frames(page, 3);
    const after = await until(async () => {
      const now = { titles: await titlesNow(page), dark: await isDark(page) };
      return J(now) === J(before) ? now : null;
    }, 5000);
    return {
      ok: !!after && before.dark === (theme === "dark"),
      detail: J({ before, after: after ?? { titles: await titlesNow(page) } }),
    };
  });
}

/* ------------------------------------------------------------------ narrow journey */

/** The narrow touch journey (390×844, hasTouch, isMobile). */
async function narrowJourney(pass) {
  const { page, context } = pass;
  const ids = [];

  await step(pass, "first-load", async () => {
    await page.goto(pass.site.url, { waitUntil: "load" });
    await page.locator("main[data-chlorofil-card]").waitFor({ timeout: 15000 });
    await frames(page, 2);
    const actions = page.getByRole("group", { name: "Suggested actions" });
    await actions.waitFor({ timeout: 5000 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    return { ok: overflow <= NARROW.width, detail: J({ overflow }) };
  });

  await step(pass, "add-cards-tap", async () => {
    ids.push(
      await added(page, () =>
        page
          .getByRole("group", { name: "Suggested actions" })
          .getByRole("button", { name: "Add card", exact: true })
          .tap(),
      ),
    );
    for (let i = 0; i < 2; i++) {
      ids.push(
        await added(page, async () => {
          await titleBar(page).getByRole("button", { name: "Add card", exact: true }).tap();
          const menu = page.getByRole("menu", { name: "Add card" });
          await menu.waitFor({ timeout: 3000 });
          await menu.getByRole("menuitem", { name: "Card", exact: true }).tap();
        }),
      );
    }
    return { ok: (await tileIds(page)).length === 3, detail: J(await tilesNow(page)) };
  });

  await step(pass, "tile-grid", async () => {
    const boxes = await page
      .locator(TILES)
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()));
    const oneColumn = boxes.every((b) => Math.abs(b.x - boxes[0].x) < 1);
    const fits = boxes.every((b) => b.right <= NARROW.width);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    return {
      ok: oneColumn && fits && overflow <= NARROW.width,
      detail: J({ oneColumn, fits, overflow, xs: boxes.map((b) => Math.round(b.x)) }),
    };
  });

  await step(pass, "panel-overlay", async () => {
    await page.getByRole("button", { name: "Show navigation panel", exact: true }).first().tap();
    const panel = page.locator("#chlorofil-nav-panel");
    await page.getByRole("navigation", { name: "Workspace" }).waitFor({ timeout: 3000 });
    const mode = await panel.getAttribute("data-panel-mode");
    const scrim = await page.locator("[data-panel-scrim]").isVisible();
    const box = await panel.boundingBox();
    return {
      ok: mode === "overlay" && scrim && box.width < NARROW.width,
      detail: J({ mode, scrim, width: box?.width }),
    };
  });

  await step(pass, "panel-scrim-close", async () => {
    await page.touchscreen.tap(NARROW.width - 15, NARROW.height / 2);
    const hidden = await until(() => page.locator("#chlorofil-nav-panel").isHidden(), 3000);
    const stage = await stageId(page);
    return { ok: !!hidden && stage === "root", detail: J({ hidden, stage }) };
  });

  await step(pass, "long-press-menu", async () => {
    const cdp = await context.newCDPSession(page);
    const body = tile(page, ids[0]).locator(":scope > header + div");
    await body.scrollIntoViewIfNeeded();
    const b = await body.boundingBox();
    const p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [p] });
    await sleep(700);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await sleep(250);
    const menu = page.locator("#chlorofil-card-menu");
    const open = await until(() => menu.isVisible(), 2000);
    const name = open ? await menu.getAttribute("aria-label") : null;
    const stage = await stageId(page);
    return {
      ok: !!open && /^Actions for /.test(name ?? "") && stage === "root",
      detail: J({ open, name, stage }),
      after: async () => {
        await page.keyboard.press("Escape");
        await menu.waitFor({ state: "hidden", timeout: 3000 });
      },
    };
  });

  await step(pass, "open-tap", async () => {
    await tile(page, ids[1]).getByRole("button", { name: "Open", exact: true }).tap();
    const shown = await waitStage(page, ids[1]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth);
    return { ok: !!shown && overflow <= NARROW.width, detail: J({ shown, overflow }) };
  });

  await step(pass, "zoom-out-tap", async () => {
    await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).tap();
    const atRoot = await waitStage(page, "root");
    return { ok: !!atRoot, detail: J({ atRoot }) };
  });
}

/* ------------------------------------------------------------------ report */

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/** A step's cell: result, detail and the thumbnail linking to the full screenshot. */
function cell(s) {
  if (!s) return `<td class="none">—</td>`;
  return `<td class="${s.ok ? "pass" : "fail"}"><div class="res">${s.ok ? "PASS" : "FAIL"}</div>
<a href="${esc(s.file)}"><img src="${esc(s.file)}" loading="lazy" alt="${esc(s.name)}"></a>
<details><summary>detail</summary><pre>${esc(s.detail)}</pre></details></td>`;
}

/** A log as a <pre>, or "none". */
function logBlock(title, log) {
  const lines = log.map((l) => `${l.kind}: ${l.text}`).join("\n");
  return `<h3>${esc(title)} (${log.length})</h3><pre class="log">${esc(lines || "none")}</pre>`;
}

/** Writes out/prod-visual/index.html: desktop light|dark, videos, narrow, no provider, logs. */
function writeReport({ passes, videos, notes }) {
  const [light, dark] = [passes.light, passes.dark];
  const keys = [];
  for (const p of [light, dark].filter(Boolean))
    for (const s of p.steps) {
      const key = s.name.replace(/^theme-(light|dark)$/, "theme");
      if (!keys.includes(key)) keys.push(key);
    }
  const find = (p, key) =>
    p?.steps.find((s) => s.name.replace(/^theme-(light|dark)$/, "theme") === key);
  const desktopRows = keys
    .map(
      (key, i) =>
        `<tr><th>${String(i + 1).padStart(2, "0")} ${esc(key)}</th>${cell(find(light, key))}${cell(find(dark, key))}</tr>`,
    )
    .join("\n");
  const single = (p) =>
    (p?.steps ?? [])
      .map((s) => `<tr><th>${esc(s.n)} ${esc(s.name)}</th>${cell(s)}</tr>`)
      .join("\n");
  const failed = R.results.filter((r) => !r.ok);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>prod-visual report</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:24px;background:#f6f6f6;color:#111}
h1{margin:0 0 4px}table{border-collapse:collapse;margin:12px 0 28px;background:#fff}
th,td{border:1px solid #ccc;padding:6px 8px;vertical-align:top;text-align:left}
th{white-space:nowrap;font-weight:600}td img{width:420px;display:block;border:1px solid #ddd;margin-top:4px}
td.pass .res{color:#0a7a2f;font-weight:700}td.fail .res{color:#b00020;font-weight:700}
td.fail{background:#fff0f0}td.none{color:#999}pre{white-space:pre-wrap;word-break:break-word;margin:4px 0;font-size:12px}
pre.log{background:#fff;border:1px solid #ccc;padding:8px;max-height:320px;overflow:auto}
.sum{font-size:16px;margin:8px 0 20px}.bad{color:#b00020}.good{color:#0a7a2f}
video{width:640px;background:#000;margin-right:12px}ul{margin:4px 0 16px}
</style></head><body>
<h1>prod-visual</h1>
<div class="sum ${failed.length ? "bad" : "good"}">${R.results.length - failed.length}/${R.results.length} checks passed${failed.length ? ` — failed: ${esc(failed.map((f) => f.id).join(", "))}` : ""}<br><small>${esc(new Date().toISOString())}</small></div>
${notes.length ? `<h2>Notes</h2><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
<h2>Desktop 1440×900</h2>
<table><tr><th>step</th><th>light</th><th>dark</th></tr>
${desktopRows}
</table>
<h2>Desktop videos</h2>
<p>${videos.map((v) => `<video controls preload="metadata" src="${esc(v)}"></video>`).join("") || "none"}</p>
<h2>Narrow 390×844 (touch)</h2>
<table><tr><th>step</th><th>narrow</th></tr>
${single(passes.narrow)}
</table>
<h2>Plain build (no assistant provider)</h2>
<table><tr><th>step</th><th>result</th></tr>
${single(passes.bare)}
</table>
<h2>Console and network</h2>
${Object.values(passes)
  .filter(Boolean)
  .map((p) => logBlock(p.name, p.log))
  .join("\n")}
</body></html>
`;
  const path = join(DIR, "index.html");
  writeFileSync(path, html);
  return path;
}

rmSync(DIR, { recursive: true, force: true });
mkdirSync(DIR, { recursive: true });
const notes = [
  "The HTTP assistant provider cancels its SSE reader on RUN_FINISHED (core/browser/providers/http.ts sseData finally), so Chromium reports each completed assistant turn's POST …/assistant/turns as net::ERR_ABORTED; the desktop passes allow exactly that request failure.",
  "Alt+← is a browser chord (history back) that CDP keyboard input does not reach; the keyboard journey uses the app's own Back binding, Ctrl+[.",
];
const passes = {};
const videos = [];
const fake = await startFake();
requireBuild(SITE);
requireBuild(DIST);
const site = await serveSite(SITE, fake.url).catch(async (e) => {
  await fake.stop();
  throw e;
});
const bare = await serveSite(DIST, null).catch(async (e) => {
  await site.close();
  await fake.stop();
  throw e;
});
const headless = !process.env.HEADED && process.env.E2E_HEADED !== "1";
if (!headless) await parkPointer();
const browser = await chromium.launch({
  headless,
  slowMo: Number(process.env.SLOWMO ?? 0),
});

try {
  const turnsUrl = `${site.origin}/assistant/workspaces/${WS}/assistant/turns`;
  const turnStreamClosed = (entry) =>
    entry.kind === "requestfailed" && entry.text === `POST ${turnsUrl} net::ERR_ABORTED`;

  for (const theme of ["light", "dark"]) {
    const pass = await openPass(browser, theme, site, {
      video: true,
      ignore: turnStreamClosed,
      viewport: DESKTOP,
      deviceScaleFactor: 1,
    });
    passes[theme] = pass;
    try {
      await desktopJourney(pass, theme);
    } catch (e) {
      R.record(`${theme} journey`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    } finally {
      const video = pass.page.video();
      await pass.context.close();
      if (video) {
        await video.saveAs(join(pass.dir, `${theme}.webm`));
        await video.delete();
        rmSync(join(pass.dir, "video"), { recursive: true, force: true });
        videos.push(`${theme}/${theme}.webm`);
      }
    }
  }

  const narrow = await openPass(browser, "narrow", site, {
    viewport: NARROW,
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  passes.narrow = narrow;
  try {
    await narrowJourney(narrow);
  } catch (e) {
    R.record("narrow journey", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
  } finally {
    await narrow.context.close();
  }

  const bp = await openPass(browser, "bare", bare, {
    viewport: DESKTOP,
    deviceScaleFactor: 1,
  });
  passes.bare = bp;
  try {
    await step(bp, "no-provider", async () => {
      await bp.page.goto(bare.url, { waitUntil: "load" });
      await bp.page.locator("main[data-chlorofil-card]").waitFor({ timeout: 15000 });
      await frames(bp.page, 2);
      const stage = await stageId(bp.page);
      const menu = await workspaceMenu(bp.page);
      const items = (await menu.locator('[role^="menuitem"]').allInnerTexts()).map((t) => t.trim());
      await bp.page.keyboard.press("Escape");
      const offered = items.includes("Assistant");
      return {
        ok: stage === "root" && items.length > 0 && !offered,
        detail: J({ stage, items }),
      };
    });
  } finally {
    await bp.context.close();
  }

  for (const p of Object.values(passes)) {
    const errors = p.log.filter((l) => l.kind !== "console.warning");
    for (const w of p.log.filter((l) => l.kind === "console.warning"))
      R.info(`${p.name} console.warning: ${w.text.slice(0, 300)}`);
    for (const e of errors) R.info(`${p.name} ${e.kind}: ${e.text.slice(0, 500)}`);
    R.record(
      `${p.name} console and network: no console error, page error or failed same-origin request`,
      errors.length === 0,
      `${errors.length} problem(s)`,
    );
  }
} finally {
  await browser.close();
  await site.close();
  await bare.close();
  await fake.stop();
  if (process.env.DEBUG) for (const line of fake.lines) console.log(`fake: ${line}`);
  const report = writeReport({ passes, videos, notes });
  console.log(`\nreport: ${report}`);
}
R.finish();
