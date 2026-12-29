/**
 * The checks of a native shell (spec 10-shell-conformance) that no shared suite has, on the host
 * page of the shell `NATIVE_SHELL` names; vue-, svelte-, solid- and lit-shell-criteria.mjs run it.
 * The conformance gate is the shell-generic suites with `E2E_SHELL=<shell>`. V52, V65 and V72 start
 * the contract fake.
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  freePort,
  J,
  launch,
  registryCall,
  REPO,
  settleAnimations,
  sleep,
  untilWith,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const SHELL = process.env.NATIVE_SHELL ?? "vue";
const R = createReporter(`${SHELL}-shell-criteria`);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const until = untilWith({ timeout: 5000 });
const call = registryCall({ key: "data" });

const log = [];
const browser = await launch();

/** A fresh context (empty storage) on the shell's host page, the stage and registry up. */
async function fresh(query = "", into = log) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  captureConsole(page, into, `[${SHELL}] `);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(new URL(hostPage(SHELL) + query, BASE_URL).href, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
  await frames(page, 4);
  return { context, page };
}

/**
 * The contract fake (contract/fake/server.mjs) at levels L0–L4 on `port`, with `args` besides;
 * resolves to its process.
 */
function startFake(port, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      join(REPO, "contract", "fake", "server.mjs"),
      "--port",
      String(port),
      "--levels",
      "L0,L1,L2,L3,L4",
      ...args,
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

/** Runs `body` when check `id` is wanted; a throw is a failed `<id> (threw)`. */
async function criterion(id, body) {
  if (!want(id)) return;
  try {
    await body();
  } catch (e) {
    const stack = String(e?.stack ?? e).split("\n");
    R.record(`${id} (threw)`, false, stack.slice(0, 3).join(" | "));
  }
}

/** Runs `body(page)` in a fresh context of its own when check `id` is wanted. */
const apart = (id, body, query) =>
  criterion(id, async () => {
    const { context, page } = await fresh(query);
    try {
      await body(page);
    } finally {
      await context.close().catch(() => {});
    }
  });

/**
 * Runs `body(page)` when check `id` is wanted, on a workspace `ws` (user a its owner) of a contract
 * fake of its own, started with `args`.
 */
const onFake = (id, ws, body, args = []) =>
  criterion(id, async () => {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const fake = await startFake(port, args);
    const lateLog = [];
    let context;
    try {
      await fetch(`${url}/workspaces`, {
        method: "POST",
        headers: { Authorization: "Bearer user:a", "Content-Type": "application/json" },
        body: J({ id: ws, title: "Shared" }),
      });
      const query = `?backend=${encodeURIComponent(url)}&ws=${ws}&token=user:a&poll=1`;
      const opened = await fresh(query, lateLog);
      context = opened.context;
      await body(opened.page);
    } finally {
      await context?.close().catch(() => {});
      fake.kill("SIGTERM");
      log.push(...lateLog.filter((l) => !/Failed to load resource|EventSource/.test(l.text)));
    }
  });

/** Creates a container titled `title` under `parentId`; returns its id. */
async function create(page, parentId, title) {
  const r = await call(page, "workspace.card.create", { parentId, title });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.data.id;
}

/**
 * A container on the stage in `layout` (its `layoutOptions` = `options`) with two `v-cell` leaves,
 * whose `{ label, done, tone, due }` are facts with a `set*` action each; the type refuses `done`
 * and the tone "refused", has an icon view, and counts its icon mounts in `window.__iconMounts`.
 * Resolves to the ids `{ box, first, second }`.
 */
async function cellsStage(p, layout, options = {}) {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const view = {
      mount: (el) => {
        el.textContent = "cell";
        return { update() {}, unmount() {} };
      },
    };
    const set = (key, schema) =>
      core.cardAction({
        title: `Set ${key}`,
        description: `Sets ${key}.`,
        inputSchema: {
          type: "object",
          properties: { value: schema },
          required: ["value"],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        run: (data, { value }) => {
          if (value === true || value === "refused") throw new Error("Refused");
          return { data: { ...data, [key]: value }, result: null };
        },
      });
    window.__iconMounts = 0;
    core.registerCardType({
      type: "v-cell",
      label: "Cell",
      icon: { name: "file-text" },
      defaultData: () => ({ label: "", done: false, tone: "calm" }),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: (d) => ({ text: d.label, facts: { ...d } }),
      actions: {
        setLabel: set("label", { type: "string" }),
        setDone: set("done", { type: "boolean" }),
        setTone: set("tone", { type: "string", enum: ["calm", "refused"] }),
      },
      views: {
        thumbnail: view,
        full: view,
        icon: {
          mount: (el, ctx) => {
            window.__iconMounts += 1;
            return view.mount(el, ctx);
          },
        },
      },
    });
  });
  const box = await create(p, "root", "Cells");
  const due = await p.evaluate(() => {
    const now = new Date();
    const two = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
  const ids = [];
  for (const title of ["First", "Second"]) {
    const data = { label: "", done: false, tone: "calm", due };
    const args = { parentId: box, type: "v-cell", title, data };
    ids.push((await call(p, "workspace.card.create", args)).data.id);
  }
  await call(p, "workspace.card.setData", {
    cardId: box,
    data: { layout, layoutOptions: options },
  });
  await call(p, "workspace.nav.focus", { cardId: box });
  await p.locator(`main [data-layout-item="${ids[1]}"]`).waitFor({ timeout: 5000 });
  await frames(p, 6);
  return { box, first: ids[0], second: ids[1] };
}

/** The stage's card id and its heading text. */
const stage = (page) =>
  page.evaluate(() => ({
    id: document.querySelector("main[data-chlorofil-card]")?.getAttribute("data-chlorofil-card"),
    title: document.getElementById("chlorofil-stage-title")?.textContent?.trim(),
  }));

/** Card `id`'s tile on the stage: its span, title and whether it holds its view; null without one. */
const tileOf = (page, id) =>
  page.evaluate((cardId) => {
    const el = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
    if (!el) return null;
    return {
      span: el.getAttribute("data-tile-span"),
      title: el.querySelector("[data-tile-title]")?.textContent?.trim() ?? null,
      view: !!el.querySelector(`[data-chlorofil-card="${cardId}"][data-size="thumbnail"]`),
    };
  }, id);

await apart("V5", async (p) => {
  const a = await create(p, "root", "Vue A");
  const a1 = await create(p, a, "Vue A1");
  const icon = p.locator(
    `main article[data-chlorofil-card="${a}"] button[data-chlorofil-card="${a1}"]`,
  );
  await icon.waitFor({ state: "visible", timeout: 5000 });
  const label = await icon.getAttribute("aria-label");
  await icon.click();
  const landed = await until(async () => {
    const s = await stage(p);
    return s.id === a1 ? s : null;
  });
  R.record(
    'V5 a grandchild\'s icon is "Open … Vue A1"; clicking it zooms in: the stage shows it and the H1 its title',
    /^Open\b.*Vue A1/.test(label ?? "") && !!landed && landed.title === "Vue A1",
    J({ label, landed }),
  );
});

await apart("V26", async (p) => {
  const b = await create(p, "root", "Vue B");
  await p
    .locator(`main article[data-chlorofil-card="${b}"] [data-card-menu-button="${b}"]`)
    .click();
  await p.locator('#chlorofil-card-menu [data-menu-item][data-label="History"]').click();
  const listed = await until(() =>
    p.evaluate(() => {
      const sheet = document.querySelector('dialog [data-sheet="history"]');
      const rows = sheet?.querySelectorAll("[data-history-entry]").length ?? 0;
      return rows > 0
        ? { rows, subtree: !!document.querySelector("dialog [data-history-subtree]") }
        : null;
    }),
  );
  await p.keyboard.press("Escape");
  const closed = await until(
    async () => (await p.locator("dialog[open]:not([data-exit-copy])").count()) === 0,
  );
  R.record(
    'V26 History lists the card\'s entries (data-history-entry) in data-sheet="history" with the subtree switch; Escape closes it',
    !!listed && listed.subtree && !!closed,
    J({ listed, closed }),
  );
});

await apart(
  "V28",
  async (p) => {
    const rowsOf = () =>
      p.evaluate(() =>
        [...document.querySelectorAll("dialog [data-workspace-row]")].map((r) => ({
          id: r.getAttribute("data-workspace-row"),
          text: r.textContent?.replace(/\s+/g, " ").trim(),
          deleteDisabled:
            r.querySelector('button[aria-label="Delete workspace"]')?.disabled ?? null,
          reason:
            r
              .querySelector('button[aria-label="Delete workspace"]')
              ?.getAttribute("aria-description") ?? null,
        })),
      );
    await p.locator('main > header button[aria-label="Workspace menu"]').click();
    await p.getByRole("menuitem", { name: "Manage workspaces…" }).click();
    const dialog = p.getByRole("dialog", { name: "Manage workspaces" });
    await dialog.waitFor({ timeout: 3000 });
    const rows = await until(async () => {
      const r = await rowsOf();
      return r.length === 1 ? r : null;
    });
    await dialog.getByRole("button", { name: "New workspace…" }).click();
    const field = await until(() =>
      p.evaluate(() => {
        const el = document.activeElement;
        return el?.tagName === "INPUT" && el.closest("dialog")
          ? el.getAttribute("aria-label")
          : null;
      }),
    );
    await p.keyboard.type("Vue W2");
    await p.keyboard.press("Enter");
    const created = await until(() =>
      p.evaluate(() => {
        const s = window.__chlorofil.workspaces.getState();
        const open = [...document.querySelectorAll("dialog")].filter((d) => d.open).length;
        const added = s.directory.find((e) => e.title === "Vue W2");
        return added && s.active === added.id && open === 0 ? s.directory.length : null;
      }),
    );
    R.record(
      'V28 "Manage workspaces…" lists the one workspace (Active, Delete disabled with its reason); New workspace… focuses the title field, Enter creates and opens "Vue W2" and closes the dialog',
      !!rows &&
        (rows[0].text ?? "").includes("Active") &&
        rows[0].deleteDisabled === true &&
        !!rows[0].reason &&
        !!field &&
        created === 2,
      J({ rows, field, created }),
    );
  },
  "?workspaces",
);

/** Longer than the 300ms after a stage first shows in which the card motion plays nothing. */
const QUIET = 500;

await apart("V49", async (p) => {
  await call(p, "workspace.card.create", { parentId: "root", type: "trash" });
  const docked = await create(p, "root", "Vue docked");
  const leaving = await create(p, "root", "Vue leaving");
  await until(async () => ((await tileOf(p, leaving)) ? true : null));
  await sleep(QUIET);
  await p.evaluate(() => {
    window.__vueExits = [];
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n instanceof Element && n.hasAttribute("data-card-exit")) {
            window.__vueExits.push(n.getAttribute("data-card-exit"));
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  const trashed = await call(p, "workspace.card.trash", { cardId: leaving });
  const exited = await until(() =>
    p.evaluate((id) => (window.__vueExits.includes(id) ? true : null), leaving),
  );
  await call(p, "ui.card.dock", { cardId: docked });
  const scopes = await until(() =>
    p.evaluate(() => {
      const main = document.querySelector("main[data-chlorofil-card]");
      const dock = document.querySelector("[data-docked-card]");
      return dock
        ? {
            main: main?.hasAttribute("data-motion-scope") ?? false,
            dock: dock.hasAttribute("data-motion-scope"),
          }
        : null;
    }),
  );
  R.record(
    "V49 card motion: the stage <main> and the dock are data-motion-scope; a trashed tile on the stage leaves a [data-card-exit] copy",
    !trashed.isError && !!exited && !!scopes && scopes.main && scopes.dock,
    J({ trashed: trashed.isError ? trashed.text : "ok", exited, scopes }),
  );
});

await apart("V50", async (p) => {
  const many = await create(p, "root", "Vue many");
  for (let i = 0; i < 30; i++) await create(p, many, `Vue many ${String(i + 1)}`);
  await p.evaluate((id) => {
    window.__vueCounts = [];
    const sample = () => {
      const main = document.querySelector("main[data-chlorofil-card]");
      if (main?.getAttribute("data-chlorofil-card") === id) {
        window.__vueCounts.push(main.querySelectorAll("[data-tile-grid] > article").length);
      }
      if (window.__vueCounts.length < 20) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  }, many);
  await call(p, "workspace.nav.focus", { cardId: many });
  const counts = await until(() =>
    p.evaluate(() => (window.__vueCounts.length >= 20 ? window.__vueCounts : null)),
  );
  const first = counts?.find((n) => n > 0);
  R.record(
    "V50 the first render of a zoom into a card with 30 children mounts fewer tiles (the ones that paint), all 30 after the paint",
    first !== undefined && first < 30 && counts.at(-1) === 30,
    J({ counts }),
  );
});

await criterion("V52", async () => {
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fake = await startFake(port);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const lateLog = [];
  try {
    const api = (method, path, body) =>
      fetch(`${FAKE_URL}${path}`, {
        method,
        headers: { Authorization: "Bearer user:a", "Content-Type": "application/json" },
        body: J(body),
      });
    const A = "a0000000-0000-4000-8000-0000000000a5";
    const B = "b0000000-0000-4000-8000-0000000000b5";
    await api("POST", "/workspaces", { id: A, title: "Alpha" });
    await api("POST", "/workspaces", { id: B, title: "Beta" });
    const page = await context.newPage();
    captureConsole(page, lateLog, "[vue backend] ");
    if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
    await page.addInitScript(
      (id) => localStorage.setItem("chlorofil:tenant:local:workspaces:active", id),
      A,
    );
    const query = `?backend=${encodeURIComponent(FAKE_URL)}&ws=${A}&token=user:a&poll=1`;
    const ready = async () => {
      await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
      await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
    };
    const shareTool = () =>
      page.evaluate(() =>
        window.__chlorofil.registry.listTools("ui").some((t) => t.name === "workspace.share.grant"),
      );
    const open = (id) => call(page, "workspace.directory.open", { workspaceId: id });
    await page.goto(new URL(hostPage(SHELL) + query, BASE_URL).href, { waitUntil: "load" });
    await ready();
    const visitB = await open(B);
    const onB = await until(shareTool);
    const backToA = await open(A);
    await page.reload({ waitUntil: "load" });
    await ready();
    const onA = await until(shareTool);
    await page.route(`${FAKE_URL}/**`, (route) => route.abort());
    const offline = await open(B);
    const before = await shareTool();
    await page.unroute(`${FAKE_URL}/**`);
    const after = await untilWith({ timeout: 15000 })(shareTool);
    R.record(
      "V52 a workspace opened after boot while the backend is unreachable gets its share tools once its capabilities arrive, without a remount",
      !visitB.isError &&
        !!onB &&
        !backToA.isError &&
        !!onA &&
        !offline.isError &&
        before === false &&
        !!after,
      J({
        visitB: visitB.isError ?? false,
        onB,
        onA,
        offline: offline.isError ? offline.text : false,
        before,
        after,
      }),
    );
  } finally {
    await context.close().catch(() => {});
    fake.kill("SIGTERM");
    log.push(
      ...lateLog.filter(
        (l) =>
          !/Failed to load resource|ERR_FAILED|ERR_CONNECTION_REFUSED|EventSource/.test(l.text),
      ),
    );
  }
});

await apart("V53", async (p) => {
  const a = await call(p, "workspace.card.create", { parentId: "root", title: "Hazard A" });
  const id = a.data.id;
  await frames(p, 4);
  const kids = async () =>
    p.evaluate(() => document.querySelectorAll("main article[data-chlorofil-card]").length);
  const before = await kids();
  const button = p.locator(
    `main article[data-chlorofil-card="${id}"] [data-card-menu-button="${id}"]`,
  );
  await button.click();
  await p.locator('#chlorofil-card-menu [data-menu-item][data-label="Duplicate"]').click();
  const duplicated = await until(async () => ((await kids()) === before + 1 ? true : null));
  await button.click();
  await p.locator('#chlorofil-card-menu [data-menu-item][data-label="Size"]').click();
  await p.locator('[data-menu-popup] [data-menu-item][data-label="Wide"]').click();
  const sized = await until(async () => ((await tileOf(p, id))?.span === "2x2" ? true : null));
  const focus = await until(async () => {
    const f = await p.evaluate(() => {
      const el = document.activeElement;
      return {
        tag: el?.tagName ?? null,
        menuButton: el?.getAttribute("data-card-menu-button") ?? null,
      };
    });
    return f.tag !== "BODY" ? f : null;
  });
  R.record(
    "V53 a menu's chosen item runs after the menu closes (Duplicate adds the copy; Size ▸ Wide makes the tile 2x2); focus is back on the ⋮, not the body",
    !!duplicated && !!sized && focus?.menuButton === id,
    J({ before, duplicated, sized, focus }),
  );
});

await apart("V54", async (p) => {
  const ids = [];
  for (const t of ["H2 A", "H2 B", "H2 C"]) ids.push(await create(p, "root", t));
  const [a, b, c] = ids;
  await frames(p, 4);
  const mark = () =>
    p.evaluate((cardId) => {
      const tile = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
      const view = tile?.querySelector(`[data-chlorofil-card="${cardId}"][data-size]`);
      if (tile) tile.__hazard = 1;
      if (view) view.__hazard = 1;
      return !!tile && !!view;
    }, b);
  const kept = () =>
    p.evaluate((cardId) => {
      const tile = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
      const view = tile?.querySelector(`[data-chlorofil-card="${cardId}"][data-size]`);
      return { tile: tile?.__hazard === 1, view: view?.__hazard === 1 };
    }, b);
  const marked = await mark();
  await call(p, "workspace.card.create", { parentId: "root", title: "H2 first", index: 0 });
  await frames(p, 6);
  await settleAnimations(p);
  const afterInsert = await kept();
  await call(p, "workspace.card.move", { cardId: c, newParentId: "root", index: 1 });
  await frames(p, 6);
  await settleAnimations(p);
  const afterMove = await kept();
  R.record(
    "V54 a tile and its view container keep their DOM nodes when a sibling is inserted before them and when another tile moves past them",
    marked && afterInsert.tile && afterInsert.view && afterMove.tile && afterMove.view,
    J({ a, marked, afterInsert, afterMove }),
  );
});

await apart("V55", async (p) => {
  const ids = [];
  for (const t of ["H3 A", "H3 B", "H3 C"]) ids.push(await create(p, "root", t));
  const c = ids[2];
  await frames(p, 4);
  await p.locator(`main article[data-chlorofil-card="${c}"]`).focus();
  await p.keyboard.press("Alt+Shift+ArrowLeft");
  const result = await until(async () => {
    const r = await p.evaluate((cardId) => {
      const tiles = [...document.querySelectorAll("main article[data-chlorofil-card]")].map((el) =>
        el.getAttribute("data-chlorofil-card"),
      );
      const el = document.activeElement;
      return {
        order: tiles,
        focusCard: el?.getAttribute("data-chlorofil-card") ?? null,
        focusTag: el?.tagName ?? null,
        connected: !!el?.isConnected,
      };
    }, c);
    return r.order.indexOf(c) === 1 ? r : null;
  });
  R.record(
    "V55 after Alt+Shift+← on a focused tile, focus is on that card's rendered tile (connected) in its new place",
    !!result && result.focusCard === c && result.focusTag === "ARTICLE" && result.connected,
    J({ result }),
  );
});

await apart("V56", async (p) => {
  const box = await create(p, "root", "H11 box");
  const moving = await create(p, "root", "H11 moving");
  await frames(p, 4);
  await call(p, "workspace.card.move", { cardId: moving, newParentId: box });
  await frames(p, 6);
  await call(p, "workspace.card.move", { cardId: moving, newParentId: "root" });
  await frames(p, 6);
  await settleAnimations(p);
  const seen = await p.evaluate((cardId) => {
    const tiles = document.querySelectorAll(`main article[data-chlorofil-card="${cardId}"]`);
    const views = tiles[0]?.querySelectorAll(`[data-chlorofil-card="${cardId}"][data-size]`) ?? [];
    return { tiles: tiles.length, views: views.length };
  }, moving);
  const tile = await tileOf(p, moving);
  R.record(
    "V56 a card moved into a sibling container and back shows one tile with one view container, its title intact",
    seen.tiles === 1 && seen.views === 1 && tile?.title === "H11 moving" && !!tile?.view,
    J({ seen, tile }),
  );
});

await apart("V57", async (p) => {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const view = (text) => ({
      mount: (el) => {
        el.textContent = text;
        return { update() {}, unmount() {} };
      },
    });
    window.__loads = 0;
    core.registerCardType({
      type: "v57-lazy",
      label: "Lazy",
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: () => ({ text: "lazy" }),
      views: {
        thumbnail: view("thumb"),
        full: async () => {
          window.__loads += 1;
          if (window.__loads === 1) throw new Error("chunk gone");
          return { default: view("loaded at last") };
        },
      },
    });
  });
  const made = await call(p, "workspace.card.create", { parentId: "root", type: "v57-lazy" });
  await call(p, "workspace.nav.focus", { cardId: made.data.id });
  const alert = p.locator("main [role=alert]");
  await alert.waitFor({ state: "visible", timeout: 5000 });
  const failed = await alert.innerText();
  await alert.getByRole("button", { name: "Reload card" }).click();
  const shown = await until(() =>
    p.evaluate(() =>
      document.querySelector("main [data-stage-body]")?.textContent.includes("loaded at last"),
    ),
  );
  const loads = await p.evaluate(() => window.__loads);
  R.record(
    "V57 Reload card on a view whose lazy load failed loads it again and shows the view",
    /chunk gone/.test(failed) && !!shown && loads === 2,
    J({ failed, shown, loads }),
  );
});

await apart("V58", async (p) => {
  const target = await create(p, "root", "V58 target");
  const box = await create(p, "root", "V58 box");
  const first = await create(p, box, "V58 first");
  await call(p, "workspace.card.setData", { cardId: box, data: { layout: "tabs" } });
  await call(p, "workspace.nav.focus", { cardId: box });
  const strip = p.locator("main [data-tab-strip]");
  await strip.waitFor({ timeout: 5000 });
  const selected = () =>
    strip.locator('[role="tab"][aria-selected="true"]').getAttribute("data-layout-item");
  const linkFromPlus = async () => {
    await strip.getByRole("button", { name: "Add card", exact: true }).click();
    await p.getByRole("menuitem", { name: "Link to existing card…" }).click();
    const dialog = p.locator("dialog:not([data-exit-copy])[open]");
    await dialog.locator(`[data-picker-id="${target}"]`).waitFor({ timeout: 5000 });
    return dialog;
  };
  await linkFromPlus();
  await p.keyboard.press("Escape");
  await until(async () => (await p.locator("dialog:not([data-exit-copy])[open]").count()) === 0);
  const other = await create(p, box, "V58 from elsewhere");
  await strip.locator(`[data-layout-item="${other}"]`).waitFor({ timeout: 5000 });
  await frames(p, 10);
  const afterCancel = await selected();
  const dialog = await linkFromPlus();
  await dialog.locator(`[data-picker-id="${target}"]`).click();
  const linked = await until(async () => {
    const id = await selected();
    return id !== first && id !== other ? id : null;
  });
  R.record(
    "V58 a tab strip's Plus activates the card it added: a cancelled link picker leaves the active tab alone when a card arrives later; a chosen link becomes the active tab",
    afterCancel === first && !!linked,
    J({ first, other, afterCancel, linked }),
  );
});

await apart("V59", async (p) => {
  const { first, second } = await cellsStage(p, "table", {
    columns: [{ ref: { fact: "label" }, label: "Label", edit: "setLabel" }],
  });
  const input = p.locator(`main [data-layout-item="${first}"] [data-cell] input`);
  await input.click();
  await input.pressSequentially("typed");
  await call(p, "workspace.card.rename", { cardId: second, title: "Renamed elsewhere" });
  await call(p, "workspace.card.rename", { cardId: first, title: "Its own row too" });
  await frames(p, 6);
  const draft = await input.inputValue();
  const focused = await input.evaluate((el) => el === document.activeElement);
  R.record(
    "V59 a value being typed into a table cell keeps its draft and focus when another card and its own row change",
    draft === "typed" && focused,
    J({ draft, focused }),
  );
});

await apart("V60", async (p) => {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    window.__loads = 0;
    core.registerCardType({
      type: "v60-broken",
      label: "Broken",
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: () => ({ text: "broken" }),
      views: {
        thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
        full: () => {
          window.__loads += 1;
          return Promise.reject(new Error("chunk gone"));
        },
      },
    });
  });
  const made = await call(p, "workspace.card.create", { parentId: "root", type: "v60-broken" });
  await call(p, "workspace.nav.focus", { cardId: made.data.id });
  await p.locator("main [role=alert]").waitFor({ state: "visible", timeout: 5000 });
  for (const title of ["Once", "Twice"]) {
    await call(p, "workspace.card.rename", { cardId: made.data.id, title });
    await frames(p, 6);
  }
  const loads = await p.evaluate(() => window.__loads);
  const alerts = await p.locator("main [role=alert]").count();
  R.record(
    "V60 a view whose lazy load failed is not loaded again by a change of the card, only by Reload card",
    loads === 1 && alerts === 1,
    J({ loads, alerts }),
  );
});

await apart("V61", async (p) => {
  const { first } = await cellsStage(p, "icons");
  await settleAnimations(p);
  const view = p.locator(`main [data-layout-item="${first}"] [data-size="icon"]`);
  const mark = await view.evaluate((el) => {
    el.__mark = true;
    return window.__iconMounts;
  });
  await call(p, "workspace.card.rename", { cardId: first, title: "Renamed" });
  await frames(p, 6);
  const kept = await view.evaluate((el) => el.__mark === true && el.textContent === "cell");
  const mounts = await p.evaluate(() => window.__iconMounts);
  R.record(
    "V61 a type's icon view stays mounted when its card changes (03-views §1.2 rules 2-3)",
    kept && mounts === mark,
    J({ kept, mark, mounts }),
  );
});

await apart("V62", async (p) => {
  const due = { fact: "due" };
  const { box, first, second } = await cellsStage(p, "calendar", { date: due });
  const kept = {};
  for (const layout of ["calendar", "timeline"]) {
    await call(p, "workspace.card.setData", {
      cardId: box,
      data: { layout, layoutOptions: { date: due, start: due } },
    });
    const item = p.locator(`main [data-layout="${layout}"] [data-layout-item="${second}"]`);
    await item.waitFor({ timeout: 5000 });
    await item.focus();
    await call(p, "workspace.card.rename", { cardId: first, title: `Renamed in ${layout}` });
    await call(p, "workspace.card.rename", { cardId: second, title: `Mine in ${layout}` });
    await frames(p, 6);
    kept[layout] = await p.evaluate(() => {
      const el = document.activeElement;
      return { id: el?.getAttribute("data-layout-item"), text: el?.textContent };
    });
  }
  R.record(
    "V62 a focused calendar item and a focused timeline bar keep focus when cards change, and show their own new title",
    Object.entries(kept).every(
      ([layout, el]) => el.id === second && !!el.text?.includes(`Mine in ${layout}`),
    ),
    J({ second, kept }),
  );
});

await apart("V63", async (p) => {
  const { first } = await cellsStage(p, "table", {
    columns: [{ ref: { fact: "done" }, label: "Done", edit: "setDone" }],
  });
  const box = p.locator(`main [data-layout-item="${first}"] [data-cell] input[type=checkbox]`);
  await box.click();
  await p.locator("[data-toast-stack] [data-level=error]").waitFor({ timeout: 5000 });
  await frames(p, 6);
  const checked = await box.isChecked();
  R.record(
    "V63 a table cell's checkbox shows the stored value again when the type refuses the edit",
    !checked,
    J({ checked }),
  );
});

await apart("V64", async (p) => {
  const { first } = await cellsStage(p, "table", {
    columns: [{ ref: { fact: "tone" }, label: "Tone", edit: "setTone" }],
  });
  const select = p.locator(`main [data-layout-item="${first}"] [data-cell] select`);
  await select.selectOption("refused");
  await p.locator("[data-toast-stack] [data-level=error]").waitFor({ timeout: 5000 });
  await frames(p, 6);
  const shown = await select.inputValue();
  R.record(
    "V64 a table cell's select shows the stored value again when the type refuses the edit",
    shown === "calm",
    J({ shown }),
  );
});

await onFake("V65", "a0000000-0000-4000-8000-0000000000c5", async (p) => {
  await until(async () => !(await call(p, "ui.share.open", { cardId: "root" })).isError);
  const role = p.getByLabel("Role of a", { exact: true });
  await role.waitFor({ timeout: 5000 });
  await role.selectOption("editor");
  const alert = await p.locator("dialog [role=alert]").innerText({ timeout: 5000 });
  await frames(p, 20);
  const shown = await role.inputValue();
  R.record(
    "V65 the Share dialog's role select shows the stored role again when a role change is refused",
    /owner/.test(alert) && shown === "owner",
    J({ alert, shown }),
  );
});

await apart("V67", async (p) => {
  const box = await create(p, "root", "V67 box");
  for (const title of ["V67 a", "V67 b"]) await create(p, box, title);
  await call(p, "workspace.card.setData", {
    cardId: box,
    data: { layout: "canvas", layoutOptions: { group: { meta: "type" } } },
  });
  await call(p, "workspace.nav.focus", { cardId: box });
  await p.locator("main [data-canvas-item]").nth(1).waitFor({ timeout: 5000 });
  const groups = await p.locator("main [data-layout-group]").count();
  R.record(
    "V67 a canvas ignores `group`: no group section or heading",
    groups === 0,
    J({ groups }),
  );
});

await apart("V68", async (p) => {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const plain = { mount: () => ({ update() {}, unmount() {} }) };
    core.registerCardType({
      type: "v68-item",
      label: "Item",
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      fields: true,
      summarize: () => ({ text: "item" }),
      views: {
        thumbnail: plain,
        full: {
          mount: (el, ctx) => {
            const place = document.createElement("div");
            place.dataset.formPlace = "";
            el.append(place);
            const form = ctx.mountFields?.(place);
            window.__dropForm = () => form?.unmount();
            return { update() {}, unmount: () => form?.unmount() };
          },
        },
      },
    });
  });
  const parent = await create(p, "root", "V68 parent");
  const schema = { type: "object", properties: { note: { type: "string", title: "Note" } } };
  await call(p, "workspace.card.setData", {
    cardId: parent,
    data: { fieldsFor: { "v68-item": schema } },
  });
  const made = await call(p, "workspace.card.create", { parentId: parent, type: "v68-item" });
  const item = made.data.id;
  await call(p, "workspace.nav.focus", { cardId: item });
  await p.locator("main [data-form-place]").waitFor({ state: "attached", timeout: 5000 });
  const input = p.locator(
    `main [data-form-place] [data-fields-form="${item}"] input[data-field="note"]`,
  );
  const drawn = await input
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  let saved = null;
  if (drawn) {
    await input.fill("written");
    await input.press("Enter");
    saved = await until(async () => {
      const got = await call(p, "workspace.card.get", { cardId: item });
      return got.data?.data?.fields?.note === "written" ? true : null;
    });
    await p.evaluate(() => window.__dropForm());
    await frames(p, 4);
  }
  const left = await p.locator("main [data-fields-form]").count();
  R.record(
    "V68 ctx.mountFields draws the runtime fields form in the element a full view hands over, saves to data.fields, and goes when the view lets it go",
    drawn && !!saved && left === 0,
    J({ drawn, saved, left }),
  );
});

await apart("V69", async (p) => {
  const one = await create(p, "root", "V69 one");
  await call(p, "ui.pins.add", { cardId: one });
  await call(p, "ui.panel.toggle", { open: true });
  const menu = p.locator("#chlorofil-card-menu");
  const seen = {};
  for (const tree of ["pinned", "cards"]) {
    const row = p.locator(`#chlorofil-nav-${tree} [data-tree-id="${one}"]`);
    await row.waitFor({ timeout: 5000 });
    await p.mouse.move(1200, 700);
    const dots = row.locator("[data-row-menu]");
    const there = (await dots.count()) === 1;
    const atRest = there && (await dots.isVisible());
    let onHover = false;
    let clicked = false;
    for (let tries = 0; there && !clicked && tries < 5; tries += 1) {
      await row.hover();
      if (!(await dots.isVisible())) continue;
      onHover = true;
      clicked = await dots
        .click({ timeout: 1000 })
        .then(() => true)
        .catch(() => false);
    }
    let opened = false;
    let back = false;
    if (clicked) {
      opened = await menu
        .waitFor({ timeout: 5000 })
        .then(() => true)
        .catch(() => false);
      await p.keyboard.press("Escape");
      await menu.waitFor({ state: "detached", timeout: 5000 });
      back = await row.evaluate((el) => el === document.activeElement);
    }
    const press = (type, extra = {}) =>
      row.evaluate(
        (el, [name, init]) => {
          const { left, top } = el.getBoundingClientRect();
          const Kind = name.startsWith("pointer") ? PointerEvent : MouseEvent;
          const event = new Kind(name, {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: left + 40,
            clientY: top + 8,
            ...init,
          });
          el.lastElementChild.dispatchEvent(event);
        },
        [type, extra],
      );
    const touch = { pointerId: 7, pointerType: "touch" };
    await press("pointerdown", touch);
    const held = await menu
      .waitFor({ timeout: 3000 })
      .then(() => true)
      .catch(() => false);
    await press("pointerup", touch);
    await press("click");
    await frames(p, 6);
    const stayed = (await stage(p)).id === "root";
    if (held) {
      await p.keyboard.press("Escape");
      await menu.waitFor({ state: "detached", timeout: 5000 });
    }
    await call(p, "workspace.nav.focus", { cardId: "root" });
    seen[tree] = { there, atRest, onHover, opened, back, held, stayed };
  }
  R.record(
    "V69 a panel row's ⋮ shows on hover and opens the card menu (focus returns to the row); a touch long-press opens it too, its click swallowed",
    Object.values(seen).every(
      (s) => s.there && !s.atRest && s.onHover && s.opened && s.back && s.held && s.stayed,
    ),
    J(seen),
  );
});

await apart("V71", async (p) => {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const plain = { mount: () => ({ update() {}, unmount() {} }) };
    core.registerCardType({
      type: "v71-item",
      label: "Item",
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      fields: true,
      summarize: () => ({ text: "item" }),
      views: { thumbnail: plain, full: plain },
    });
  });
  const parent = await create(p, "root", "V71 parent");
  const level = { type: "string", title: "Level", enum: ["low", "mid", "high"] };
  await call(p, "workspace.card.setData", {
    cardId: parent,
    data: { fieldsFor: { "v71-item": { type: "object", properties: { level } } } },
  });
  const made = await call(p, "workspace.card.create", {
    parentId: parent,
    type: "v71-item",
    data: { fields: { level: "low" } },
  });
  const item = made.data.id;
  await call(p, "ui.settings.open", { cardId: item });
  const select = p.locator(`[data-fields-form="${item}"] select[data-field="level"]`);
  await select.waitFor({ timeout: 5000 });
  const shown = () => select.evaluate((el) => el.selectedOptions[0]?.textContent?.trim() ?? null);
  const storedLevel = async () =>
    (await call(p, "workspace.card.get", { cardId: item })).data?.data?.fields?.level;
  const first = await shown();
  await select.selectOption({ label: "high" });
  await until(async () => (await storedLevel()) === "high");
  await frames(p, 4);
  const chosen = await shown();
  const seen = [];
  for (const next of ["low", "high"]) {
    await call(p, "workspace.card.setData", { cardId: item, data: { fields: { level: next } } });
    await frames(p, 6);
    seen.push(await shown());
  }
  R.record(
    "V71 a runtime field's select shows the stored value when it changes elsewhere after the user has chosen in it",
    first === "low" && chosen === "high" && J(seen) === J(["low", "high"]),
    J({ first, chosen, seen }),
  );
});

await onFake(
  "V72",
  "a0000000-0000-4000-8000-0000000000c6",
  async (p) => {
    await until(async () => !(await call(p, "ui.notifications.open")).isError);
    const section = p.locator('[data-sheet="notifications"] [data-section="channels"]');
    const add = section.locator("[data-add-channel]");
    await add.locator("select").first().selectOption("ticket-desk");
    await add.locator('[data-field="queue"] input').fill("OPS");
    const priority = add.locator('[data-field="priority"] select');
    for (const value of ["high", "", "high"]) {
      await priority.selectOption(value);
      await frames(p, 4);
    }
    const chosen = await priority.inputValue();
    await add.getByRole("button", { name: "Add channel" }).click();
    await section.locator('[data-channel-kind="ticket-desk"]').waitFor({ timeout: 5000 });
    await frames(p, 6);
    const after = {
      queue: await add.locator('[data-field="queue"] input').inputValue(),
      priority: await priority.inputValue(),
    };
    R.record(
      "V72 the Add channel form is empty again after an add, its select too when the user had chosen the empty option in it before",
      chosen === "high" && after.queue === "" && after.priority === "",
      J({ chosen, after }),
    );
  },
  ["--features", "notifications"],
);

consoleCheck(R, log);
await browser.close();
R.finish();
