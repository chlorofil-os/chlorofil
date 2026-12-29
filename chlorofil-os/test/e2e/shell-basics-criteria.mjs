/**
 * Phase 1 exit criteria (browser) 1–18,
 * plan phase 1. IDs below use the PLAN's numbering (C6a/C6b =
 * tree per layout, C15 root frame, C16 layout switch, C17 developer lock, C18 load).
 * Each criterion runs in its own fresh browser context. Seeds (written once per context, before any
 * app script; current unversioned shape under `chlorofil:workspace`):
 *   ROOT — fixtures/baseline-storage.txt, `state` stripped, focus root, no panelVisible /
 *          shellLayout. Cards 1–6; 3 = "Probe Alpha" (3.1 > 3.1.1, 3.2); 5 has 5.1 and 5.2 (5.2 >
 *          5.2.1).
 *   PERF — generated workspace, 2,000 cards (fixed ids).
 * C17 needs the variant builds setup.mjs makes (the app with the mountChlorofil `layout` option
 * set, served from disk via context.route); the dev server is used for everything else.
 * The navigation panel is #chlorofil-nav-panel ([≡] = button[aria-controls]); Rename, Delete and a
 * tile's Share are in the card menu ("Card actions"); tree rows have no display numbers.
 * Runs on the shell host page of `suiteShell` (`react` unless E2E_SHELL names one); C17's variant
 * builds are the React app on any host.
 * Usage: npm run test:e2e -- shell-basics-criteria   (env: ONLY=C6a,C17,..., E2E_SHELL=<host>)
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  appUrl,
  BUILDS,
  cardHash,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  plusAdd,
  printsNothing,
  readBaseline,
  readKey,
  readStored,
  reloadStage,
  REPO,
  seedFromBaseline,
  serveDist,
  sleep,
  stageId,
  suiteShell,
  V3_KEY,
  waitStage,
} from "./lib.mjs";

await suiteShell();
const R = createReporter("shell-basics-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const ROOT_SEED = seedFromBaseline(BASELINE);
const CLASSIC_SEED = seedFromBaseline(BASELINE, { shellLayout: "classic" });
const ID = {
  c1: B.tree.children[0].id,
  c3: B.tree.children[2].id,
  c5: B.tree.children[4].id,
  c5_1: B.tree.children[4].children[0].id,
  c5_2: B.tree.children[4].children[1].id,
};
const C3_DESC = [];
(function walk(n) {
  for (const c of n.children) (C3_DESC.push(c.id), walk(c));
})(B.tree.children[2]);
const short = (s) =>
  typeof s !== "string"
    ? s
    : s
        .replaceAll(ID.c5_2, "<5.2>")
        .replaceAll(ID.c5_1, "<5.1>")
        .replaceAll(ID.c5, "<5>")
        .replaceAll(ID.c3, "<3>")
        .replaceAll(ID.c1, "<1>");
const VARIANTS = join(BUILDS, "variants");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);

const log = [];
const browser = await launch();
const ctx = (opts = {}) =>
  openStage(browser, { seeds: { [V3_KEY]: ROOT_SEED }, consoleLog: log, ...opts });

const tile = (page, name) => page.locator("main").getByRole("article", { name, exact: true });
const stageHeader = (page) => page.locator("main > header");
const rowsCurrent = (page) => page.locator("[role=tree] [role=treeitem][aria-current=page]");
const layoutOf = (page) =>
  page.locator("[data-chlorofil-workspace]").getAttribute("data-shell-layout");
/**
 * 1c: the cards drawer and the classic sidebar are one navigation panel (overlay / docked).
 */
const drawer = (page) => page.locator("#chlorofil-nav-panel");
const drawerHidden = (page) => drawer(page).evaluate((d) => d.hidden);
/**
 * The [≡] toggle (stage title bar in cards, top bar in classic); the panel has its own Hide button
 * too.
 */
const panelToggle = (page, open) =>
  page.locator('button[aria-controls="chlorofil-nav-panel"]').and(
    page.getByRole("button", {
      name: open ? "Hide navigation panel" : "Show navigation panel",
      exact: true,
    }),
  );
/** 1c sidebar = the docked panel while shown (count 0 when hidden). */
const SIDEBAR = '#chlorofil-nav-panel[data-panel-mode="docked"]:not([hidden])';
/**
 * 1c: the panel has Pinned / Recent / Cards trees; the Phase 1 tree is "Cards" (a row can repeat in
 * Recent).
 */
const CARDS_TREE = '#chlorofil-nav-panel [role=tree][aria-label="Cards"]';
/** 1c: Rename / Delete / Copy link live in the card menu ("Card actions" ⋮ in `scope`). */
async function cardMenuChoose(page, scope, item) {
  await scope.getByRole("button", { name: "Card actions", exact: true }).click();
  await page.getByRole("menu").waitFor({ timeout: 2000 });
  await page.getByRole("menu").getByRole("menuitem", { name: item, exact: true }).click();
}

async function openTile(page, name) {
  const t = tile(page, name);
  const id = await t.getAttribute("data-chlorofil-card", { timeout: 3000 });
  await t.getByRole("button", { name: "Open", exact: true }).click();
  const got = await waitStage(page, id);
  if (got !== id) throw new Error(`Open ${name}: stage shows ${got}, expected ${id}`);
  return id;
}

const thumbNames = (page) =>
  page.locator("main article[data-chlorofil-card]").evaluateAll((els) =>
    els.map((a) =>
      (a.getAttribute("aria-labelledby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent?.trim())
        .join(" "),
    ),
  );

/** Footer rename on the tile with card id `id`: click name, type, then press `key`. */
async function renameTile(page, id, text, key = "Enter") {
  const art = page.locator(`main article[data-chlorofil-card="${id}"]`);
  const input = art.locator("[data-tile-title] input");
  if ((await input.count()) === 0) await art.locator("[data-tile-title] button").click();
  else await input.focus();
  await input.waitFor({ timeout: 2000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  if (key) await page.keyboard.press(key);
  return input;
}

/**
 * Visible-truncation of the crumb whose text is the root title (button when ancestor, span when
 * current).
 */
const rootCrumb = (page) =>
  page
    .locator('nav[aria-label="Card path"]')
    .first()
    .evaluate((nav) => {
      const el = [...nav.querySelectorAll("li > button, li > span")].find(
        (e) => e.textContent === "ChloroFilOS Workspace",
      );
      if (!el) return { found: false };
      return {
        found: true,
        tag: el.tagName.toLowerCase(),
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth,
        maxW: getComputedStyle(el).maxWidth,
        truncated: el.scrollWidth > el.clientWidth,
        navW: nav.clientWidth,
      };
    });

async function chooseLayout(page, label) {
  await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
  await page.getByRole("menuitemradio", { name: label, exact: true }).click();
  await frames(page, 3);
}

async function criterion(name, opts, body) {
  if (!want(name)) return;
  let c;
  try {
    c = await ctx(opts);
    await body(c);
  } catch (e) {
    R.record(
      `${name} setup/flow`,
      false,
      `threw: ${short(String(e?.message ?? e).split("\n")[0])}`,
    );
    if (process.env.DEBUG) console.log(String(e?.message ?? e));
  } finally {
    await c?.context.close().catch(() => {});
  }
}

await criterion("C1", {}, async ({ page }) => {
  await tile(page, "5 New Card").getByRole("button", { name: "Open", exact: true }).click();
  await waitStage(page, ID.c5);
  await R.check(
    'C1 Open on "5 New Card": URL #/c/<5>, one <main> = card 5, one data-size=full, zero [role=dialog], thumbnails 5.1/5.2',
    async () => {
      const r = {
        url: short(page.url()),
        mains: await page.locator("main").count(),
        stage: (await stageId(page)) === ID.c5,
        full: await page.locator("[data-size=full]").count(),
        dialogs: await page.locator("[role=dialog]").count(),
        thumbs: await thumbNames(page),
      };
      const ok =
        page.url().endsWith(cardHash(ID.c5)) &&
        r.mains === 1 &&
        r.stage &&
        r.full === 1 &&
        r.dialogs === 0 &&
        JSON.stringify(r.thumbs) === JSON.stringify(["5.1 New Card", "5.2 New Card"]);
      return { ok, detail: JSON.stringify(r) };
    },
  );
});

await criterion("C2", {}, async ({ page }) => {
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  const seq = [await stageId(page)];
  await page.keyboard.press("Escape");
  seq.push(await waitStage(page, ID.c5));
  await page.keyboard.press("Escape");
  seq.push(await waitStage(page, "root"));
  const before = { url: page.url(), hist: await page.evaluate(() => history.length) };
  await page.keyboard.press("Escape");
  await frames(page, 3);
  const after = {
    url: page.url(),
    hist: await page.evaluate(() => history.length),
    stage: await stageId(page),
    dialogs: await page.locator("[role=dialog]").count(),
  };
  await R.check(
    "C2 Escape: 5.2 → 5 → root; Escape at root changes nothing (stage, URL, history.length)",
    () => {
      const ok =
        seq[0] === ID.c5_2 &&
        seq[1] === ID.c5 &&
        seq[2] === "root" &&
        after.stage === "root" &&
        after.url === before.url &&
        after.hist === before.hist &&
        after.dialogs === 0;
      return {
        ok,
        detail: short(
          `seq=${seq.join("→")} before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
        ),
      };
    },
  );
});

await criterion("C3", {}, async ({ page }) => {
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  const seq = [];
  const nav = async (fn, expect) => {
    await fn();
    const got = await waitStage(page, expect);
    seq.push({ expect, got, url: page.url().split("#")[1] });
  };
  await nav(() => page.goBack(), ID.c5);
  await nav(() => page.goBack(), "root");
  await nav(() => page.goForward(), ID.c5);
  await R.check("C3 history from 5.2: Back → 5, Back → root, Forward → 5 (stage and URL)", () => {
    const ok = seq.every((s) => s.got === s.expect && `#${s.url}` === cardHash(s.expect));
    return { ok, detail: short(JSON.stringify(seq)) };
  });
});

await criterion("C4", {}, async ({ page, newPage }) => {
  await R.check(
    'X2a root crumb "ChloroFilOS Workspace" on root (cards, current crumb) not truncated: scrollWidth ≤ clientWidth',
    async () => {
      const r = await rootCrumb(page);
      return { ok: r.found && !r.truncated, detail: JSON.stringify(r) };
    },
  );
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  const url = page.url();
  const p2 = await newPage(url.slice(appUrl().length));
  await R.check(
    'C4 deep link to 5.2 in a new tab (cards): stage = 5.2; breadcrumb "ChloroFilOS Workspace › New Card › New Card" inside the stage title bar (main > header); last item aria-current=page; no trailing chevron',
    async () => {
      const r = await p2.locator('nav[aria-label="Card path"]').evaluate((nav) => {
        const lis = [...nav.querySelectorAll("li")];
        const last = lis.at(-1);
        const cur = nav.querySelectorAll('[aria-current="page"]');
        return {
          inTitleBar: !!nav.closest("main > header"),
          navCount: document.querySelectorAll('nav[aria-label="Card path"]').length,
          text: lis.map((l) => l.textContent.trim()).join(" › "),
          chevrons: nav.querySelectorAll("svg").length,
          currentCount: cur.length,
          lastIsCurrent: cur.length === 1 && last.contains(cur[0]),
          lastChildIsCurrent: [...last.children].at(-1)?.getAttribute("aria-current") === "page",
          afterCurrent: cur[0] ? !!cur[0].nextElementSibling : null,
          currentClass: cur[0]?.className,
        };
      });
      const stage = await stageId(p2);
      const ok =
        stage === ID.c5_2 &&
        p2.url() === url &&
        r.inTitleBar &&
        r.navCount === 1 &&
        r.text === "ChloroFilOS Workspace › New Card › New Card" &&
        r.chevrons === 2 &&
        r.lastIsCurrent &&
        r.lastChildIsCurrent &&
        r.afterCurrent === false &&
        /text-primary/.test(r.currentClass ?? "");
      return {
        ok,
        detail: short(`stage=${stage} layout=${await layoutOf(p2)} ${JSON.stringify(r)}`),
      };
    },
  );
  await R.check(
    'X2b root crumb "ChloroFilOS Workspace" on 5.2 (cards, ancestor crumb) not truncated: scrollWidth ≤ clientWidth',
    async () => {
      const r = await rootCrumb(p2);
      return { ok: r.found && !r.truncated, detail: JSON.stringify(r) };
    },
  );
});

await criterion("C5", { hash: "#/c/not-a-real-id" }, async ({ page }) => {
  await R.check('C5 #/c/not-a-real-id → stage root, URL #/, a "Card not found" toast', async () => {
    const status = page.locator("[data-chlorofil-toast] p");
    await status
      .first()
      .waitFor({ timeout: 3000 })
      .catch(() => {});
    const r = {
      stage: await stageId(page),
      url: page.url(),
      status: (await status.count()) ? (await status.first().innerText()).trim() : null,
    };
    return {
      ok:
        r.stage === "root" &&
        r.url === appUrl(cardHash("root")) &&
        /Card not found/.test(r.status ?? ""),
      detail: JSON.stringify(r),
    };
  });
});

await criterion("C6a", { viewport: { width: 1000, height: 800 } }, async ({ page }) => {
  const toggle = (open) => panelToggle(page, open);
  const currentIs = async () => ({
    ids: await rowsCurrent(page).evaluateAll((e) => e.map((x) => x.getAttribute("data-tree-id"))),
    stage: await stageId(page),
  });
  const one = (c, exp) => c.ids.length === 1 && c.ids[0] === c.stage && c.stage === exp;

  const first = {
    layout: await layoutOf(page),
    hidden: await drawerHidden(page),
    rows: await page.locator("[role=treeitem]").count(),
    showBtn: await toggle(false).count(),
  };
  await R.check(
    'C6a-1 first load: layout cards, #chlorofil-nav-panel [hidden], no tree rows, button "Show navigation panel"',
    () => ({
      ok:
        first.layout === "cards" &&
        first.hidden === true &&
        first.rows === 0 &&
        first.showBtn === 1,
      detail: JSON.stringify(first),
    }),
  );

  await openTile(page, "5 New Card");
  await toggle(false).click();
  await frames(page, 2);
  const opened = {
    hidden: await drawerHidden(page),
    cur: await currentIs(),
    hideBtn: await toggle(true).count(),
    inMain: await drawer(page).evaluate((d) => !!d.closest("main")),
  };
  await R.check(
    "C6a-2 [≡] opens the navigation panel (overlay); exactly one [aria-current=page] row = stage card 5",
    () => ({
      ok: opened.hidden === false && opened.hideBtn === 1 && one(opened.cur, ID.c5),
      detail: short(JSON.stringify(opened)),
    }),
  );

  await page.keyboard.press("Escape");
  await frames(page, 3);
  const esc = {
    hidden: await drawerHidden(page),
    stage: await stageId(page),
    url: short(page.url().split("#")[1]),
    active: await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
    ),
  };
  await R.check(
    "C6a-3 Escape with the drawer open: drawer closes, stage stays on 5 (no zoom out)",
    () => ({
      ok: esc.hidden === true && esc.stage === ID.c5,
      detail: short(JSON.stringify(esc)),
    }),
  );

  await toggle(false).click();
  await frames(page, 2);
  await page.locator(`${CARDS_TREE} [role=treeitem][data-tree-id="${ID.c3}"]`).click();
  const rowClick = {
    stage: await waitStage(page, ID.c3),
    hidden: await drawerHidden(page),
    url: short(page.url().split("#")[1]),
  };
  await R.check("C6a-4 clicking tree row 3 focuses card 3 and closes the drawer", () => ({
    ok: rowClick.stage === ID.c3 && rowClick.hidden === true,
    detail: short(JSON.stringify(rowClick)),
  }));

  await page.keyboard.press("Escape");
  await waitStage(page, "root");
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  await toggle(false).click();
  await frames(page, 2);
  const row = (id) => page.locator(`${CARDS_TREE} [role=treeitem][data-tree-id="${id}"]`);
  const chev = (id) => row(id).locator("[data-tree-chevron]");
  const pre = {
    row5: await row(ID.c5).getAttribute("aria-expanded"),
    row3: await row(ID.c3).getAttribute("aria-expanded"),
  };
  await chev(ID.c3).click();
  await frames(page, 2);
  const mid3 = await row(ID.c3).getAttribute("aria-expanded");
  await chev(ID.c3).click();
  await chev(ID.c5).click();
  await frames(page, 2);
  const mid = {
    row5: await row(ID.c5).getAttribute("aria-expanded"),
    row3: await row(ID.c3).getAttribute("aria-expanded"),
    drawerStillOpen: !(await drawerHidden(page)),
  };
  await sleep(600);
  await reloadStage(page);
  const post = {
    hidden: await drawerHidden(page),
    row5: await row(ID.c5).getAttribute("aria-expanded"),
    row3: await row(ID.c3).getAttribute("aria-expanded"),
    stage: short(await stageId(page)),
    stored: JSON.parse(await readStored(page)).ui.panelVisible,
  };
  await R.check("C6a-5 drawer open → reload → open again (ui.panelVisible:true stored)", () => ({
    ok: post.hidden === false && post.stored === true,
    detail: JSON.stringify(post),
  }));
  await R.check(
    "C6a-6 collapsed rows stay collapsed after reload (row 5 = ancestor of stage 5.2; row 3 expanded then collapsed)",
    () => ({
      ok:
        pre.row5 === "true" &&
        mid3 === "true" &&
        mid.row5 === "false" &&
        mid.row3 === "false" &&
        mid.drawerStillOpen &&
        post.row5 === "false" &&
        post.row3 === "false" &&
        post.stage === "<5.2>",
      detail: `before=${JSON.stringify(pre)} row3AfterExpand=${mid3} collapsed=${JSON.stringify(mid)} afterReload=${JSON.stringify(post)}`,
    }),
  );
});

await criterion("C6b", { seeds: { [V3_KEY]: CLASSIC_SEED } }, async ({ page }) => {
  const sidebar = page.locator(SIDEBAR);
  const currentIs = async () => ({
    ids: await rowsCurrent(page).evaluateAll((e) => e.map((x) => x.getAttribute("data-tree-id"))),
    stage: await stageId(page),
  });
  const one = (c, exp) => c.ids.length === 1 && c.ids[0] === c.stage && c.stage === exp;
  await R.check(
    'C6b-1 [seed ui.shellLayout:"classic", panelVisible unset] layout classic; docked #chlorofil-nav-panel visible on the left (x≈0, right edge ≤ main left), rows rendered',
    async () => {
      const nb = await sidebar.boundingBox();
      const mb = await page.locator("main").boundingBox();
      const rows = await sidebar.locator("[role=treeitem]").count();
      const lay = await layoutOf(page);
      return {
        ok:
          lay === "classic" &&
          (await sidebar.isVisible()) &&
          rows > 1 &&
          nb &&
          mb &&
          nb.x < 5 &&
          nb.x + nb.width <= mb.x + 1,
        detail: `layout=${lay} sidebar=${JSON.stringify(nb)} main.x=${mb?.x} rows=${rows}`,
      };
    },
  );
  await R.check(
    'X2c root crumb "ChloroFilOS Workspace" on root (classic top bar) not truncated',
    async () => {
      const r = await rootCrumb(page);
      return { ok: r.found && !r.truncated, detail: JSON.stringify(r) };
    },
  );
  const atRoot = await currentIs();
  await openTile(page, "5 New Card");
  const at5 = await currentIs();
  await stageHeader(page).getByRole("button", { name: "Zoom out" }).click();
  await waitStage(page, "root");
  const afterOut = await currentIs();
  await R.check(
    "C6b-2 exactly one highlighted row = stage card: root → (Open 5) 5 → (Zoom out) root",
    () => ({
      ok: one(atRoot, "root") && one(at5, ID.c5) && one(afterOut, "root"),
      detail: short(JSON.stringify({ atRoot, at5, afterOut })),
    }),
  );
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  await R.check("X2d root crumb on 5.2 (classic, ancestor crumb) not truncated", async () => {
    const r = await rootCrumb(page);
    return { ok: r.found && !r.truncated, detail: JSON.stringify(r) };
  });
  await page.keyboard.press("Escape");
  const esc = {
    stage: short(await waitStage(page, ID.c5)),
    sidebar: await sidebar.isVisible(),
    cur: short(JSON.stringify(await currentIs())),
  };
  await R.check("C6b-3 Escape on 5.2 zooms out to 5; sidebar stays; highlight moves to 5", () => ({
    ok: esc.stage === "<5>" && esc.sidebar && esc.cur.includes('"ids":["<5>"]'),
    detail: JSON.stringify(esc),
  }));
  await openTile(page, "5.2 New Card");
  const row = (id) =>
    sidebar.locator(`[role=tree][aria-label="Cards"] [role=treeitem][data-tree-id="${id}"]`);
  const chev = (id) => row(id).locator("[data-tree-chevron]");
  const pre = await row(ID.c5).getAttribute("aria-expanded");
  await chev(ID.c3).click();
  await chev(ID.c3).click();
  await chev(ID.c5).click();
  await frames(page, 2);
  const mid = {
    row5: await row(ID.c5).getAttribute("aria-expanded"),
    row3: await row(ID.c3).getAttribute("aria-expanded"),
  };
  await panelToggle(page, true).click();
  await frames(page, 2);
  const closed = await sidebar.count();
  await sleep(600);
  await reloadStage(page);
  const afterReload1 = {
    sidebar: await sidebar.count(),
    showBtn: await panelToggle(page, false).count(),
    layout: await layoutOf(page),
    stored: JSON.parse(await readStored(page)).ui.panelVisible,
  };
  await panelToggle(page, false).click();
  await frames(page, 2);
  await sleep(600);
  await reloadStage(page);
  const afterReload2 = {
    sidebar: await sidebar.isVisible(),
    row5: await row(ID.c5).getAttribute("aria-expanded"),
    row3: await row(ID.c3).getAttribute("aria-expanded"),
    stage: short(await stageId(page)),
  };
  await R.check(
    'C6b-4 docked panel open state persists across reload ("Hide navigation panel" → reload → closed; "Show navigation panel" → reload → open)',
    () => ({
      ok:
        closed === 0 &&
        afterReload1.sidebar === 0 &&
        afterReload1.showBtn === 1 &&
        afterReload1.layout === "classic" &&
        afterReload2.sidebar,
      detail: `closedNow=${closed === 0} afterReload1=${JSON.stringify(afterReload1)} afterReload2.sidebar=${afterReload2.sidebar}`,
    }),
  );
  await R.check(
    "C6b-5 collapsed rows persist across reload (row 5 ancestor of 5.2; row 3 expanded then collapsed)",
    () => ({
      ok:
        pre === "true" &&
        mid.row5 === "false" &&
        mid.row3 === "false" &&
        afterReload2.row5 === "false" &&
        afterReload2.row3 === "false" &&
        afterReload2.stage === "<5.2>",
      detail: `before.row5=${pre} collapsed=${JSON.stringify(mid)} afterReloads=${JSON.stringify(afterReload2)}`,
    }),
  );
});

await criterion("C7", {}, async ({ page }) => {
  await openTile(page, "5 New Card");
  const url = page.url();
  await cardMenuChoose(page, stageHeader(page), "Rename");
  const hInput = page.locator("main h1 input");
  await hInput.waitFor({ timeout: 2000 });
  const focused = await hInput.evaluate((el) => el === document.activeElement);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Should Not Stick");
  await page.keyboard.press("Escape");
  await frames(page, 3);
  const a = {
    focused,
    inputGone: (await hInput.count()) === 0,
    title: (await page.locator("main h1").innerText()).trim(),
    stage: short(await stageId(page)),
    urlSame: page.url() === url,
  };
  await renameTile(page, ID.c5_1, "Nor This", "Escape");
  await frames(page, 3);
  const art = page.locator(`main article[data-chlorofil-card="${ID.c5_1}"]`);
  const b = {
    inputGone: (await art.locator("[data-tile-title] input").count()) === 0,
    title: (await art.locator("[data-tile-title] button").innerText()).trim(),
    stage: short(await stageId(page)),
    urlSame: page.url() === url,
  };
  await sleep(400);
  const stored = (await readKey(page, V3_KEY)) ?? "";
  await R.check(
    "C7 Escape mid-rename (title bar and tile footer): edit cancelled, title unchanged, stage stays on 5",
    () => ({
      ok:
        a.focused &&
        a.inputGone &&
        a.title === "New Card" &&
        a.stage === "<5>" &&
        a.urlSame &&
        b.inputGone &&
        b.title === "New Card" &&
        b.stage === "<5>" &&
        b.urlSame &&
        !stored.includes("Should Not Stick") &&
        !stored.includes("Nor This"),
      detail: `titleBar=${JSON.stringify(a)} footer=${JSON.stringify(b)}`,
    }),
  );
});

await criterion("C8", { permissions: ["clipboard-read", "clipboard-write"] }, async ({ page }) => {
  const art = page.locator(`main article[data-chlorofil-card="${ID.c3}"]`);
  await cardMenuChoose(page, art, "Copy link");
  const clip0 = await page.evaluate(async () => {
    for (let i = 0; i < 40; i++) {
      const t = await navigator.clipboard.readText().catch((e) => `ERR ${e}`);
      if (t.includes("/c/")) return t;
      await new Promise((r) => setTimeout(r, 50));
    }
    return navigator.clipboard.readText().catch((e) => `ERR ${e}`);
  });
  const r0 = { clip: clip0, fallback: (await page.locator("[role=dialog]").count()) > 0 };
  const stage = await stageId(page);
  await R.check(
    "C8a Copy link (card menu) on tile 3: clipboard holds <origin>/#/w/<ws>/c/<uuid of 3>; no fallback dialog; stage unchanged",
    () => ({
      ok: r0.clip === appUrl(cardHash(ID.c3)) && !r0.fallback && stage === "root",
      detail: short(
        `clipboard=${JSON.stringify(r0.clip)} fallbackDialog=${r0.fallback} stage=${stage}`,
      ),
    }),
  );
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await art.getByRole("button", { name: "Open", exact: true }).click();
  await waitStage(page, ID.c3);
  await page.evaluate(() => {
    const btn = document.querySelector('main > header button[aria-label="Share"]');
    window.__shareBtn = btn;
    window.__labels = [];
    new MutationObserver(() =>
      window.__labels.push({ t: performance.now(), label: btn.getAttribute("aria-label") }),
    ).observe(btn, { attributes: true, attributeFilter: ["aria-label"] });
  });
  const tClick = await page.evaluate(() => performance.now());
  await stageHeader(page).getByRole("button", { name: "Share", exact: true }).click();
  await sleep(2700);
  const r = await page.evaluate(async () => ({
    clip: await navigator.clipboard.readText().catch((e) => `ERR ${e}`),
    labels: window.__labels,
    sameBtn: window.__shareBtn.isConnected,
    fallback: !!document.querySelector("[role=dialog]"),
  }));
  const on = r.labels.find((l) => l.label === "Link copied");
  const off = r.labels.find((l) => on && l.t > on.t && l.label === "Share");
  const dur = on && off ? Math.round(off.t - on.t) : null;
  await R.check(
    'C8b [title bar Share on card 3] label "Link copied" then reverts to "Share" after ~2s (1.8–2.4s window); clipboard = link of 3',
    () => ({
      ok:
        !!on &&
        !!off &&
        dur >= 1800 &&
        dur <= 2400 &&
        r.sameBtn &&
        r.clip === appUrl(cardHash(ID.c3)) &&
        !r.fallback,
      detail: short(
        `labels=${JSON.stringify(r.labels.map((l) => ({ dt: Math.round(l.t - tClick), label: l.label })))} shown=${dur}ms clip=${r.clip}`,
      ),
    }),
  );
});

await criterion("C9", {}, async ({ page }) => {
  const dialog = page.getByRole("dialog", { name: "Delete card?" });
  const del3 = () =>
    cardMenuChoose(page, page.locator(`main article[data-chlorofil-card="${ID.c3}"]`), "Delete");
  await del3();
  await dialog.waitFor({ timeout: 2000 });
  const d = {
    msg: (await dialog.locator("p").first().innerText()).trim(),
    focused: await page.evaluate(() => document.activeElement?.textContent?.trim()),
  };
  await page.keyboard.press("Enter");
  await frames(page, 3);
  const afterEnter = {
    dialog: await dialog.count(),
    card3: await page.locator(`main article[data-chlorofil-card="${ID.c3}"]`).count(),
  };
  await del3();
  await dialog.waitFor({ timeout: 2000 });
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await frames(page, 3);
  const afterCancel = {
    dialog: await dialog.count(),
    card3: await page.locator(`main article[data-chlorofil-card="${ID.c3}"]`).count(),
  };
  await R.check(
    'C9a Delete card 3 (3 descendants): dialog "Delete card?" states the count; Cancel focused; Enter and Cancel both keep the card',
    () => ({
      ok:
        /3 cards inside/.test(d.msg) &&
        d.focused === "Cancel" &&
        afterEnter.dialog === 0 &&
        afterEnter.card3 === 1 &&
        afterCancel.dialog === 0 &&
        afterCancel.card3 === 1,
      detail: `${JSON.stringify(d)} afterEnter=${JSON.stringify(afterEnter)} afterCancel=${JSON.stringify(afterCancel)}`,
    }),
  );
  await del3();
  await dialog.waitFor({ timeout: 2000 });
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await frames(page, 3);
  await sleep(500);
  const all = [ID.c3, ...C3_DESC];
  const stored = (await readKey(page, V3_KEY)) ?? "";
  const gone = {
    dialog: await dialog.count(),
    tiles: await page.locator("main article[data-chlorofil-card]").count(),
    domHits: await page.evaluate(
      (ids) =>
        ids.filter((id) =>
          document.querySelector(`[data-chlorofil-card="${id}"],[data-tree-id="${id}"]`),
        ).length,
      all,
    ),
    storedHits: all.filter((id) => stored.includes(id)).length,
    focus: await page.evaluate(() => document.activeElement?.getAttribute("data-chlorofil-card")),
  };
  await R.check(
    "C9b Confirm removes card 3 and its 3 descendants (DOM, storage); 5 tiles remain, focus on the next one (4)",
    () => ({
      ok:
        gone.dialog === 0 &&
        gone.tiles === 5 &&
        gone.domHits === 0 &&
        gone.storedHits === 0 &&
        gone.focus === B.tree.children[3].id,
      detail: JSON.stringify(gone),
    }),
  );
  await openTile(page, "4 New Card");
  if ((await stageId(page)) !== ID.c5) throw new Error("renumbered tile 4 is not card 5");
  await openTile(page, "4.2 New Card");
  const urlBefore = page.url();
  await cardMenuChoose(page, stageHeader(page), "Delete");
  await dialog.waitFor({ timeout: 2000 });
  const msg2 = (await dialog.locator("p").first().innerText()).trim();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  const afterDel = { stage: await waitStage(page, ID.c5), url: page.url() };
  const backs = [];
  for (let i = 0; i < 2; i++) {
    await page.goBack({ timeout: 3000 }).catch(() => {});
    await sleep(200);
    await frames(page, 2);
    backs.push({ stage: await stageId(page), url: page.url().split("#")[1] });
  }
  await R.check(
    "C9c Delete stage card 5.2 from its title bar → stage shows parent 5 (URL #/c/<5>); Back ×2 never returns to 5.2",
    () => ({
      ok:
        /1 card inside/.test(msg2) &&
        afterDel.stage === ID.c5 &&
        afterDel.url.endsWith(cardHash(ID.c5)) &&
        backs.every((b) => b.stage !== ID.c5_2 && !b.url.includes(ID.c5_2)) &&
        urlBefore.endsWith(ID.c5_2),
      detail: short(`msg="${msg2}" after=${afterDel.stage} backs=${JSON.stringify(backs)}`),
    }),
  );
});

await criterion("C10", {}, async ({ page: a, newPage }) => {
  await a.evaluate(() => (window.__noReload = 1));
  const b = await newPage();
  const t0 = Date.now();
  await renameTile(b, ID.c1, "Renamed In B");
  let seen = null;
  try {
    await a.waitForFunction(
      (id) =>
        document.querySelector(`main article[data-chlorofil-card="${id}"] [data-tile-title] button`)
          ?.textContent === "Renamed In B",
      ID.c1,
      { timeout: 4000 },
    );
    seen = Date.now() - t0;
  } catch {}
  const aTitle = (
    await a
      .locator(`main article[data-chlorofil-card="${ID.c1}"] [data-tile-title] button`)
      .innerText()
  ).trim();
  await panelToggle(a, false).click();
  await frames(a, 2);
  const r = {
    seenAfterMs: seen,
    aTitle,
    noReload: await a.evaluate(() => window.__noReload === 1),
    aTreeRow: (await a.locator(`${CARDS_TREE} [data-tree-id="${ID.c1}"]`).textContent())?.trim(),
  };
  await R.check(
    "C10 rename in tab B → tab A shows new title (tile, then tree row in the drawer) without reload",
    () => ({
      ok: r.aTitle === "Renamed In B" && r.noReload && r.aTreeRow === "Renamed In B",
      detail: JSON.stringify(r),
    }),
  );
});

if (want("C11")) {
  let k = 0;
  const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
  const card = (title, children = []) => ({
    id: uid(),
    title,
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: {},
    children,
  });
  const perf = card(
    "Perf 1",
    Array.from({ length: 100 }, (_, i) =>
      card(
        `Perf 1.${i + 1}`,
        Array.from({ length: 9 }, (_, j) => card(`Leaf ${i + 1}.${j + 1}`)),
      ),
    ),
  );
  const bulk = Array.from({ length: 9 }, (_, i) =>
    card(
      `Bulk ${i + 2}`,
      Array.from({ length: 110 }, (_, j) => card(`Bulk ${i + 2}.${j + 1}`)),
    ),
  );
  const tree = {
    id: "root",
    title: "ChloroFilOS Workspace",
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: { canDelete: false, canResize: false, canMove: false },
    children: [perf, ...bulk],
  };
  let count = 0;
  (function walk(n) {
    count++;
    n.children.forEach(walk);
  })(tree);
  const PERF = JSON.stringify({
    tree,
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
  });
  R.info(
    `C11 seed: ${count} nodes (${count - 1} cards + root), ${(PERF.length / 1024).toFixed(0)} KiB`,
  );

  await criterion("C11", { seeds: { [V3_KEY]: PERF } }, async ({ page }) => {
    await tile(page, "1 Perf 1").getByRole("button", { name: "Open", exact: true }).click();
    await waitStage(page, perf.id);
    const full = await page
      .waitForFunction(
        () => {
          const tiles = [...document.querySelectorAll("main article[data-chlorofil-card]")];
          return (
            tiles.length === 100 &&
            tiles.every((t) => {
              const icons = t.querySelectorAll("[data-size=icon]").length;
              const more = Number(/\+(\d+) more/.exec(t.textContent)?.[1] ?? 0);
              return icons >= 5 && icons + more === 9;
            })
          );
        },
        null,
        { timeout: 5000 },
      )
      .then(() => true)
      .catch(() => false);
    const counts = await page.evaluate(() => {
      const tiles = [...document.querySelectorAll("main article[data-chlorofil-card]")];
      const shown = tiles.map(
        (t) =>
          `${t.querySelectorAll("[data-size=icon]").length}+${/\+(\d+) more/.exec(t.textContent)?.[1] ?? 0}`,
      );
      return {
        tiles: tiles.length,
        icons: document.querySelectorAll("main [data-size=icon]").length,
        shown: [...new Set(shown)],
      };
    });
    await R.check(
      'C11a zoom in root → "Perf 1": the stage reaches 100 tiles after the deferred mount, each showing all 9 children as icons plus "+N more" (at least 5 icons; more on wider tiles, decisions 215, 218)',
      () => ({ ok: full, detail: JSON.stringify(counts) }),
    );
    await openTile(page, "1.1 Perf 1.1");
    await stageHeader(page).getByRole("button", { name: "Zoom out" }).click();
    await waitStage(page, perf.id);
    await R.check('C11b zoom out "Perf 1.1" → "Perf 1"', async () => ({
      ok: (await stageId(page)) === perf.id,
      detail: await stageId(page),
    }));
  });
}

if (want("C12")) {
  const greps = [
    ["1a-2", `find chlorofil-os/src/core -name '*.tsx'`],
    [
      "1-12",
      `grep -rnE 'hashchange|popstate|location\\.hash|(window|document|globalThis|self)\\.addEventListener\\("keydown"' chlorofil-os/src --include='*.ts' --include='*.tsx' | grep -v src/core/browser/`,
    ],
  ];
  for (const [id, cmd] of greps) {
    await R.check(`C12 grep ${id} prints nothing: ${cmd}`, () => printsNothing(cmd));
  }
  const ctl = spawnSync(
    "bash",
    [
      "-c",
      `grep -rlnE 'hashchange|popstate|location\\.hash|(window|document|globalThis|self)\\.addEventListener\\("keydown"' chlorofil-os/src --include='*.ts' --include='*.tsx'`,
    ],
    { cwd: REPO, encoding: "utf8" },
  );
  R.info(
    `C12 control (unfiltered criterion-12 grep matches files): ${ctl.stdout.trim().split("\n").join(", ")}`,
  );
}

await criterion("C13", {}, async ({ page }) => {
  await page.evaluate(() => {
    window.__fc = [];
    document
      .querySelector("[data-chlorofil-workspace]")
      .addEventListener("chlorofil-focus-change", (e) => window.__fc.push(e.detail));
  });
  await openTile(page, "5 New Card");
  await openTile(page, "5.2 New Card");
  const ev = await page.evaluate(() => window.__fc);
  await R.check(
    "C13 chlorofil-focus-change on [data-chlorofil-workspace]: Open 5 → {id:5, path:[root,5]}, Open 5.2 → {id:5.2, path:[root,5,5.2]}",
    () => ({
      ok:
        ev.length === 2 &&
        ev[0].id === ID.c5 &&
        JSON.stringify(ev[0].path) === JSON.stringify(["root", ID.c5]) &&
        ev[1].id === ID.c5_2 &&
        JSON.stringify(ev[1].path) === JSON.stringify(["root", ID.c5, ID.c5_2]),
      detail: short(JSON.stringify(ev)),
    }),
  );
});

/* ---------------------------------------------------------------- 14: debounce + flushes */
/**
 * How far before an edit's recorded time the save loop may have seen it: the test's store listener
 * runs after the loop's, which subscribed at boot (ms).
 */
const LISTENER_SLACK = 50;

/**
 * The most workspace writes the save loop may make for edits at `times` (ms, ascending), spec
 * 06-persistence-sync §1.2: one per run of edits closed by a 300ms quiet gap or by the 2s max wait
 * from the run's first edit (each less `LISTENER_SLACK`). A late timer only merges runs, so the
 * count is an upper bound.
 */
const debouncedWrites = (times) => {
  let writes = 0;
  let first = null;
  let last = null;
  for (const t of times) {
    if (
      first !== null &&
      (t - last >= 300 - LISTENER_SLACK || t - first >= 2000 - LISTENER_SLACK)
    ) {
      writes++;
      first = null;
    }
    first ??= t;
    last = t;
  }
  return writes + (first === null ? 0 : 1);
};

/**
 * The writes at `writes` (ms) that no debounce timer allows (spec 06-persistence-sync §1.2): one
 * sooner than 300ms after the last edit before it and sooner than 2s after the first edit it saves
 * (each less `LISTENER_SLACK`).
 */
const earlyWrites = (writes, edits) => {
  let saved = 0;
  return writes.filter((t) => {
    const unsaved = edits.slice(saved).filter((e) => e <= t);
    saved += unsaved.length;
    if (unsaved.length === 0) return false;
    return t - unsaved.at(-1) < 300 - LISTENER_SLACK && t - unsaved[0] < 2000 - LISTENER_SLACK;
  });
};

const countWrites = (key) => {
  const orig = Storage.prototype.setItem;
  window.__writes = [];
  Storage.prototype.setItem = function (k, v) {
    if (this === window.localStorage && k === key)
      window.__writes.push({ t: performance.now(), v });
    return orig.call(this, k, v);
  };
};
await criterion(
  "C14",
  { initScripts: [{ content: `(${countWrites})(${JSON.stringify(V3_KEY)})` }] },
  async ({ page, newPage }) => {
    await sleep(500);
    const boot = await page.evaluate(() => window.__writes.length);
    await page.evaluate(() => {
      window.__writes.length = 0;
      window.__edits = [];
      const store = window.__chlorofil.mount.store;
      const shown = (ui) => Object.entries(ui).filter(([k]) => k !== "selection");
      let seen = store.getState();
      store.subscribe((state) => {
        const a = shown(state.ui);
        const b = new Map(shown(seen.ui));
        const edited =
          state.tree !== seen.tree || a.length !== b.size || a.some(([k, v]) => b.get(k) !== v);
        seen = state;
        if (edited) window.__edits.push(performance.now());
      });
    });
    const add = await stageHeader(page).getByRole("button", { name: "Add card" }).boundingBox();
    const t0 = Date.now();
    const tIn = await page.evaluate(() => performance.now());
    for (let i = 0; i < 10; i++) {
      await page.mouse.click(add.x + add.width / 2, add.y + add.height / 2);
      await page
        .getByRole("menu", { name: "Add card" })
        .getByRole("menuitem", { name: "Card", exact: true })
        .click();
    }
    const clickMs = Date.now() - t0;
    await sleep(2500);
    const w = await page.evaluate(() =>
      window.__writes.map((x) => ({ t: x.t, n: JSON.parse(x.v).tree.children.length })),
    );
    const tiles = await page.locator("main article[data-chlorofil-card]").count();
    const edits = await page.evaluate(() => window.__edits);
    const allowed = debouncedWrites(edits);
    const early = earlyWrites(
      w.map((x) => x.t),
      edits,
    );
    await R.check(
      "C14a 10 × Add card → Card (raw mouse clicks on the stage title bar, then the type menu) → at most the writes the 300ms trailing / 2s max-wait debounce allows for the edits' timing (≤ 2 when they come < 300ms apart), none sooner than it; 16 tiles",
      () => ({
        ok:
          w.length >= 1 &&
          w.length <= allowed &&
          early.length === 0 &&
          tiles === 16 &&
          w.at(-1).n === 16,
        detail: `writes=${w.length} allowed=${allowed} early=${early.length} (at +${w.map((x) => Math.round(x.t - tIn)).join(", +")}ms after first click; edits at +${edits.map((t) => Math.round(t - tIn)).join(", +")}ms; root children in last write=${w.at(-1)?.n}) 10 clicks took ${clickMs}ms tiles=${tiles} bootWrites=${boot}`,
      }),
    );

    const b = await newPage();
    await page.evaluate(() => {
      window.__writes.length = 0;
      window.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter") window.__tEnter = performance.now();
        },
        { capture: true },
      );
    });
    await renameTile(page, ID.c1, "Hidden Flush");
    const hid = await page.evaluate(() => {
      const before = window.__writes.length;
      const tDispatch = performance.now();
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => "hidden",
      });
      document.dispatchEvent(new Event("visibilitychange"));
      const tAfter = performance.now();
      return {
        before,
        sinceEnter: tDispatch - window.__tEnter,
        tDispatch,
        tAfter,
        tEnter: window.__tEnter,
      };
    });
    const tB0 = Date.now();
    let bSeen = null;
    try {
      await b.waitForFunction(
        (id) =>
          document.querySelector(
            `main article[data-chlorofil-card="${id}"] [data-tile-title] button`,
          )?.textContent === "Hidden Flush",
        ID.c1,
        { timeout: 2000 },
      );
      bSeen = Date.now() - tB0;
    } catch {}
    const hw = await page.evaluate(() =>
      window.__writes.map((x) => ({ t: x.t, has: x.v.includes("Hidden Flush") })),
    );
    const first = hw.find((x) => x.has);
    await page.evaluate(() => {
      delete document.visibilityState;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await R.check(
      "C14b [PROXY: visibilityState override + synthetic visibilitychange] rename, hidden before the debounced save → write inside the visibilitychange dispatch; other tab shows the title",
      () => ({
        ok:
          hid.before === 0 &&
          !!first &&
          first.t >= hid.tDispatch &&
          first.t <= hid.tAfter &&
          bSeen !== null,
        detail: `writesBeforeHidden=${hid.before} hiddenAt=+${hid.sinceEnter.toFixed(1)}ms writeAt=+${first ? (first.t - hid.tEnter).toFixed(1) : "none"}ms (inDispatch=${!!first && first.t >= hid.tDispatch && first.t <= hid.tAfter}) totalWrites=${hw.length} otherTabSawItAfter=${bSeen}ms`,
      }),
    );

    await b.close();
    await page.evaluate(() => (window.__writes.length = 0));
    await renameTile(page, ID.c1, "Pagehide Flush");
    const pre = await page.evaluate(() => window.__writes.length);
    const closed = page.waitForEvent("close");
    await page.close({ runBeforeUnload: true });
    await closed;
    const c = await newPage();
    const t = (
      await c
        .locator(`main article[data-chlorofil-card="${ID.c1}"] [data-tile-title] button`)
        .innerText()
    ).trim();
    const stored = (await readKey(c, V3_KEY)) ?? "";
    await R.check(
      "C14c rename then page.close({runBeforeUnload:true}) before the debounced save → reopened tab shows the rename (pagehide flush)",
      () => ({
        ok: pre === 0 && t === "Pagehide Flush" && stored.includes("Pagehide Flush"),
        detail: `writesBeforeClose=${pre} reopenedTitle=${JSON.stringify(t)} storedHasIt=${stored.includes("Pagehide Flush")}`,
      }),
    );
  },
);

/* ---------------------------------------------------------------- 15: root is a card */
/**
 * Frame signature of the stage: main + title bar tags/classes and the title bar's child structure.
 */
const frameSig = (page) =>
  page.evaluate(() => {
    const m = document.querySelector("main");
    const h = m.querySelector(":scope > header");
    return {
      main: `${m.tagName}.${m.className}|size=${m.dataset.size}`,
      header: h ? `${h.tagName}.${h.className}` : null,
      headerKids: h ? [...h.children].map((c) => `${c.tagName}.${c.className}`).join(" / ") : null,
      h1: !!h?.querySelector("h1#chlorofil-stage-title"),
      labelledby: m.getAttribute("aria-labelledby"),
      view: !!m.querySelector('[data-stage-body] [data-chlorofil-card][data-size="full"]'),
      body: [...m.children]
        .map((c) => c.tagName + (c.className ? `.${c.className.split(" ")[0]}` : ""))
        .join(" "),
    };
  });
const rootButtons = async (page) => {
  const btn = (n) => stageHeader(page).getByRole("button", { name: n, exact: true });
  await stageHeader(page).getByRole("button", { name: "Card actions", exact: true }).click();
  await page.getByRole("menu").waitFor({ timeout: 2000 });
  const del = page.getByRole("menu").getByRole("menuitem", { name: "Delete", exact: true });
  const deleteCount = await del.count();
  const deleteDisabled = deleteCount ? (await del.getAttribute("aria-disabled")) === "true" : null;
  await page.keyboard.press("Escape");
  await page.getByRole("menu").waitFor({ state: "detached", timeout: 2000 });
  return {
    deleteCount,
    deleteDisabled,
    zoomOutCount: await btn("Zoom out").count(),
    zoomOutDisabled: (await btn("Zoom out").count()) ? await btn("Zoom out").isDisabled() : null,
  };
};
for (const [layout, seed] of [
  ["cards", ROOT_SEED],
  ["classic", CLASSIC_SEED],
]) {
  await criterion(`C15-${layout}`, { seeds: { [V3_KEY]: seed } }, async ({ page }) => {
    const lay = await layoutOf(page);
    const rootSig = await frameSig(page);
    const rb = await rootButtons(page);
    await openTile(page, "5 New Card");
    const c5Sig = await frameSig(page);
    const same = JSON.stringify(rootSig) === JSON.stringify(c5Sig);
    await R.check(
      `C15 [${layout}] root on the stage uses the same frame as card 5 (main frame + its title bar header, same classes and title-bar structure), named by its H1, its full view in [data-stage-body]`,
      () => ({
        ok:
          lay === layout &&
          same &&
          /\bbg-card\b/.test(rootSig.main) &&
          /\bbg-card\b/.test(rootSig.header ?? "") &&
          rootSig.h1 &&
          rootSig.labelledby === "chlorofil-stage-title" &&
          rootSig.view,
        detail: same
          ? `layout=${lay} ${JSON.stringify(rootSig)}`
          : `layout=${lay} root=${JSON.stringify(rootSig)} card5=${JSON.stringify(c5Sig)}`,
      }),
    );
    await R.check(
      `C15 [${layout}] on root: Delete (title bar card menu) and Zoom out present and disabled in the stage title bar`,
      () => ({
        ok:
          rb.deleteCount === 1 &&
          rb.deleteDisabled === true &&
          rb.zoomOutCount === 1 &&
          rb.zoomOutDisabled === true,
        detail: JSON.stringify(rb),
      }),
    );
    if (layout !== "cards") return;
    await page.keyboard.press("Escape");
    await waitStage(page, "root");
    const outside = await page.evaluate(() => {
      const main = document.querySelector("main");
      const headers = [...document.querySelectorAll("header, [role=banner]")].filter(
        (h) => !h.closest("main, article, aside, nav, section"),
      );
      const visibleOutside = [...document.body.querySelectorAll("*")]
        .filter(
          (el) =>
            !main.contains(el) &&
            !el.contains(main) &&
            !el.closest("[role=dialog]") &&
            !["SCRIPT", "STYLE", "LINK"].includes(el.tagName),
        )
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 1 && r.height > 1 && cs.visibility !== "hidden" && cs.display !== "none";
        })
        .map(
          (el) =>
            `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${String(el.className).slice(0, 40)}`,
        );
      const wsKids = [...document.querySelector("[data-chlorofil-workspace]").children].map(
        (c) => `${c.tagName.toLowerCase()}.${String(c.className).slice(0, 30)}`,
      );
      return {
        headerLandmarks: headers.length,
        visibleOutside,
        wsKids,
        landmarks: [
          ...document.querySelectorAll(
            "main, nav, header, footer, aside, [role=banner], [role=navigation], [role=complementary]",
          ),
        ]
          .filter((e) => !e.closest("main") || e === main)
          .map(
            (e) =>
              e.tagName.toLowerCase() +
              (e.getAttribute("aria-label") ? `[${e.getAttribute("aria-label")}]` : ""),
          ),
      };
    });
    await R.check(
      "C15 [cards] no <header>/banner landmark outside main/article; no visible element outside the stage card (drawer closed, no dialogs)",
      () => ({
        ok: outside.headerLandmarks === 0 && outside.visibleOutside.length === 0,
        detail: JSON.stringify(outside),
      }),
    );
  });
}

await criterion("C16", {}, async ({ page }) => {
  await page.evaluate(() => (window.__noReload = 1));
  const fresh = {
    layout: await layoutOf(page),
    stored: JSON.parse((await readStored(page)) ?? "{}").ui?.shellLayout ?? null,
  };
  await openTile(page, "5 New Card");
  const before = {
    url: page.url(),
    hist: await page.evaluate(() => history.length),
    stage: await stageId(page),
  };
  await chooseLayout(page, "Classic");
  const sw = {
    layout: await layoutOf(page),
    noReload: await page.evaluate(() => window.__noReload === 1),
    topBar: await page
      .locator("[data-chlorofil-workspace] > header")
      .isVisible()
      .catch(() => false),
    path: await page
      .locator('[data-chlorofil-workspace] > header nav[aria-label="Card path"]')
      .count(),
    sidebar: await page
      .locator(SIDEBAR)
      .isVisible()
      .catch(() => false),
    stage: await stageId(page),
    url: page.url(),
    hist: await page.evaluate(() => history.length),
    activeEl: await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName,
    ),
  };
  await R.check(
    'C16-1 fresh profile → layout cards; Workspace menu → "Classic": top bar (with the card path) + open sidebar without reload; stage card, URL and history.length unchanged; focus on the new workspace menu button',
    () => ({
      ok:
        fresh.layout === "cards" &&
        sw.layout === "classic" &&
        sw.noReload &&
        sw.topBar &&
        sw.path === 1 &&
        sw.activeEl === "Workspace menu" &&
        sw.sidebar &&
        sw.stage === before.stage &&
        sw.url === before.url &&
        sw.hist === before.hist,
      detail: short(
        `fresh=${JSON.stringify(fresh)} before=${JSON.stringify(before)} after=${JSON.stringify(sw)}`,
      ),
    }),
  );
  await page.goBack();
  const back = {
    stage: await waitStage(page, "root"),
    url: page.url().split("#")[1],
    layout: await layoutOf(page),
  };
  await page.goForward();
  await waitStage(page, ID.c5);
  await R.check(
    "C16-2 Back after the switch goes where it went before (root), layout stays classic",
    () => ({
      ok: back.stage === "root" && `#${back.url}` === cardHash("root") && back.layout === "classic",
      detail: JSON.stringify(back),
    }),
  );
  await sleep(600);
  await reloadStage(page);
  const rl = {
    layout: await layoutOf(page),
    stored: JSON.parse(await readStored(page)).ui.shellLayout,
    stage: short(await stageId(page)),
    sidebar: await page.locator(SIDEBAR).isVisible(),
  };
  await R.check('C16-3 reload → still classic (ui.shellLayout:"classic" stored)', () => ({
    ok: rl.layout === "classic" && rl.stored === "classic",
    detail: JSON.stringify(rl),
  }));
  const hist2 = await page.evaluate(() => history.length);
  const url2 = page.url();
  await chooseLayout(page, "Cards");
  const backTo = {
    layout: await layoutOf(page),
    drawerHidden: await drawerHidden(page).catch(() => "no drawer"),
    sidebar: await page.locator(SIDEBAR).count(),
    urlSame: page.url() === url2,
    histSame: (await page.evaluate(() => history.length)) === hist2,
    stage: short(await stageId(page)),
    focus: await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
  };
  await R.check(
    "C16-4 switch back → cards with the drawer closed; URL/history unchanged; focus on the workspace menu button",
    () => ({
      ok:
        backTo.layout === "cards" &&
        backTo.drawerHidden === true &&
        backTo.sidebar === 0 &&
        backTo.urlSame &&
        backTo.histSame &&
        backTo.focus === "Workspace menu",
      detail: JSON.stringify(backTo),
    }),
  );
});

/* ---------------------------------------------------------------- 17: developer lock (variant builds) */
const variant = (name) => serveDist(join(VARIANTS, name));
const menuLayoutItems = async (page) => {
  await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
  await page.getByRole("menu", { name: "Workspace menu" }).waitFor({ timeout: 2000 });
  const r = {
    radios: await page
      .getByRole("menuitemradio")
      .filter({ hasText: /^(Cards|Classic)/ })
      .count(),
    layoutLabel: await page.getByRole("menu").getByText("Layout", { exact: true }).count(),
  };
  await page.keyboard.press("Escape");
  return r;
};
const isProd = (page) =>
  page.evaluate(() => ![...document.scripts].some((s) => s.src.includes("/@vite/client")));
await criterion(
  "C17",
  { setup: variant("lock-cards"), seeds: { [V3_KEY]: CLASSIC_SEED } },
  async ({ page }) => {
    const r = {
      prod: await isProd(page),
      layout: await layoutOf(page),
      drawer: await drawer(page).count(),
      sidebar: await page.locator(SIDEBAR).count(),
      ...(await menuLayoutItems(page)),
    };
    await plusAdd(page, stageHeader(page));
    await sleep(700);
    const st = JSON.parse(await readStored(page));
    r.storedAfterSave = st.ui.shellLayout;
    r.rootChildren = st.tree.children.length;
    await R.check(
      'C17-1 [variant build LAYOUT={default:"cards",userCanChange:false}; stored ui.shellLayout:"classic"] renders cards; no Layout item in [⋯]; stored value still "classic" after a save',
      () => ({
        ok:
          r.prod &&
          r.layout === "cards" &&
          r.drawer === 1 &&
          r.sidebar === 0 &&
          r.radios === 0 &&
          r.layoutLabel === 0 &&
          r.storedAfterSave === "classic" &&
          r.rootChildren === 7,
        detail: JSON.stringify(r),
      }),
    );
  },
);
await criterion("C17", { setup: variant("default-classic") }, async ({ page }) => {
  const r = {
    prod: await isProd(page),
    stored: await readStored(page),
    layout: await layoutOf(page),
    sidebar: await page
      .locator(SIDEBAR)
      .isVisible()
      .catch(() => false),
  };
  await R.check(
    'C17-2 [variant LAYOUT={default:"classic",userCanChange:true}; stored ui has no shellLayout] renders classic with sidebar open',
    () => ({
      ok:
        r.prod &&
        r.layout === "classic" &&
        r.sidebar &&
        !JSON.parse(r.stored ?? '{"ui":{}}').ui.shellLayout,
      detail: JSON.stringify({ ...r, stored: r.stored ? "workspace without shellLayout" : null }),
    }),
  );
});
await criterion("C17", { setup: variant("default-classic"), seeds: {} }, async ({ page }) => {
  const r = {
    stored: await readStored(page),
    layout: await layoutOf(page),
    ...(await menuLayoutItems(page)),
  };
  await R.check(
    'C17-3 [variant default:"classic", userCanChange:true; empty storage] renders classic; [⋯] has the Layout items',
    () => ({
      ok: r.layout === "classic" && r.radios === 2,
      detail: JSON.stringify({ ...r, stored: r.stored === null ? null : "set" }),
    }),
  );
});
await criterion(
  "C17",
  {
    setup: variant("lock-classic"),
    seeds: { [V3_KEY]: seedFromBaseline(BASELINE, { shellLayout: "cards" }) },
  },
  async ({ page }) => {
    const r = {
      layout: await layoutOf(page),
      sidebar: await page
        .locator(SIDEBAR)
        .isVisible()
        .catch(() => false),
      ...(await menuLayoutItems(page)),
    };
    await stageHeader(page).getByRole("button", { name: "Add card" }).click();
    await sleep(700);
    r.storedAfterSave = JSON.parse(await readStored(page)).ui.shellLayout;
    await R.check(
      'C17-4 (builder\'s variant) [LAYOUT={default:"classic",userCanChange:false}; stored "cards"] renders classic; no Layout item; stored "cards" kept',
      () => ({
        ok:
          r.layout === "classic" &&
          r.sidebar &&
          r.radios === 0 &&
          r.layoutLabel === 0 &&
          r.storedAfterSave === "cards",
        detail: JSON.stringify(r),
      }),
    );
  },
);

for (const [where, setup] of [
  ["dev", undefined],
  ["prod build", variant("default")],
]) {
  if (!want("C18")) break;
  const c18log = [];
  const keyAtStart = (key) => {
    window.__keyAtStart = localStorage.getItem(key);
  };
  await criterion(
    "C18",
    {
      setup,
      seeds: { [V3_KEY]: "{" },
      consoleLog: c18log,
      initScripts: [{ content: `(${keyAtStart})(${JSON.stringify(V3_KEY)})` }],
    },
    async ({ page }) => {
      await sleep(300);
      const state = async () => ({
        keyAtStart: await page.evaluate(() => window.__keyAtStart),
        stage: await stageId(page),
        url: page.url().split("#")[1] ?? "",
        title: (await page.locator("main h1").innerText()).trim(),
        tiles: await page.locator("main article[data-chlorofil-card]").count(),
        layout: await layoutOf(page),
        warnings: c18log.filter((l) => l.kind === "console.warning").map((l) => l.text),
        errors: c18log.filter((l) => l.kind !== "console.warning").map((l) => l.text),
      });
      const a = await state();
      const keyAfter = await readKey(page, V3_KEY);
      await R.check(
        `C18-1 [${where}] chlorofil:workspace = "{" → initial workspace (root "ChloroFilOS Workspace", no cards) and exactly one console.warn`,
        () => ({
          ok:
            a.keyAtStart === "{" &&
            a.stage === "root" &&
            a.title === "ChloroFilOS Workspace" &&
            a.tiles === 0 &&
            a.warnings.length === 1 &&
            a.errors.length === 0,
          detail: `${JSON.stringify(a)} keyAfterLoad=${keyAfter === "{" ? '"{" (untouched)' : keyAfter === null ? "null" : keyAfter.slice(0, 80)}`,
        }),
      );
      c18log.length = 0;
      await page.evaluate((k) => localStorage.removeItem(k), V3_KEY);
      await reloadStage(page);
      await sleep(300);
      const b = await state();
      await R.check(
        `C18-2 [${where}] key removed → reload → initial workspace, no warning (key absent at document start)`,
        () => ({
          ok:
            b.keyAtStart === null &&
            b.stage === "root" &&
            b.title === "ChloroFilOS Workspace" &&
            b.tiles === 0 &&
            b.warnings.length === 0 &&
            b.errors.length === 0,
          detail: JSON.stringify(b),
        }),
      );
    },
  );
  for (const l of c18log) if (l.kind !== "console.warning") log.push(l);
}

/* ---------------------------------------------------------------- X1: storage full */
const quota = (key) => {
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    if (window.__pwFull && this === window.localStorage && k === key)
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    return orig.call(this, k, v);
  };
};
await criterion(
  "X1",
  { initScripts: [{ content: `(${quota})(${JSON.stringify(V3_KEY)})` }] },
  async ({ page }) => {
    const pre = await page.evaluate(() =>
      document.documentElement.hasAttribute("data-save-failed"),
    );
    await page.evaluate(() => (window.__pwFull = true));
    await renameTile(page, ID.c1, "Quota Probe");
    await sleep(800);
    const banner = page.locator("[role=alert]");
    const r = {
      attrBefore: pre,
      attr: await page.evaluate(() => document.documentElement.getAttribute("data-save-failed")),
      banner: (await banner.count()) ? (await banner.first().innerText()).trim() : null,
      bannerInMainAfterTitleBar: await banner
        .first()
        .evaluate((b) => !!b.closest("main") && b.previousElementSibling?.matches("main > header"))
        .catch(() => null),
      live: await page.evaluate(
        () =>
          document.querySelector('[data-chlorofil-workspace] > div[aria-live="polite"]')
            ?.textContent,
      ),
    };
    await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
    r.menuStatus = (await page.getByRole("menu").innerText()).replace(/\s+/g, " ").trim();
    await page.keyboard.press("Escape");
    await R.check(
      'X1a [PROXY: Storage.setItem throws QuotaExceededError for chlorofil:workspace] html[data-save-failed] set together with the "Not saved" banner (under the stage title bar in cards), announced; [⋯] says "Not saved"',
      () => ({
        ok:
          r.attrBefore === false &&
          r.attr !== null &&
          /Not saved/.test(r.banner ?? "") &&
          r.bannerInMainAfterTitleBar === true &&
          /Not saved/.test(r.live ?? "") &&
          /Not saved/.test(r.menuStatus),
        detail: JSON.stringify(r),
      }),
    );
    await page.evaluate(() => (window.__pwFull = false));
    await renameTile(page, ID.c1, "Quota Recovered");
    await sleep(800);
    const rec = {
      attr: await page.evaluate(() => document.documentElement.hasAttribute("data-save-failed")),
      banner: await banner.count(),
      stored: ((await readKey(page, V3_KEY)) ?? "").includes("Quota Recovered"),
    };
    await R.check(
      "X1b storage writable again → next save clears html[data-save-failed] and the banner",
      () => ({ ok: !rec.attr && rec.banner === 0 && rec.stored, detail: JSON.stringify(rec) }),
    );
  },
);

await criterion("X3", {}, async ({ page }) => {
  const art = page.locator(`main article[data-chlorofil-card="${ID.c1}"]`);
  await art.locator("[data-tile-title] button").click();
  await art.locator("[data-tile-title] input").waitFor({ timeout: 2000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Enter Probe");
  await page.keyboard.press("Enter");
  await frames(page, 3);
  const tile = { inputOpen: await art.locator("[data-tile-title] input").count() };
  await page.keyboard.press("Escape");
  await openTile(page, "5 New Card");
  await cardMenuChoose(page, stageHeader(page), "Rename");
  await page.locator("main h1 input").waitFor({ timeout: 2000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Bar Probe");
  await page.keyboard.press("Enter");
  await frames(page, 3);
  const bar = {
    inputOpen: await page.locator("main h1 input").count(),
    title: await page
      .locator("main h1")
      .evaluate((h) => h.querySelector("input")?.value ?? h.textContent.trim()),
  };
  await R.check(
    "X3 a rename committed with Enter leaves edit mode (tile footer and stage title bar)",
    () => ({
      ok: tile.inputOpen === 0 && bar.inputOpen === 0,
      detail: `tile=${JSON.stringify(tile)} titleBar=${JSON.stringify(bar)}`,
    }),
  );
});

await browser.close();
consoleCheck(
  R,
  log,
  "console: no errors or pageerrors across all contexts (C18 expected warning excluded)",
);
R.finish();
