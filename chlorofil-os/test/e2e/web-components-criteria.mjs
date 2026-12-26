/**
 * The Web Components shell (`<chlorofil-workspace>`, `<chlorofil-card>`, src/elements; spec
 * 09-architecture §5) on its demo page, test/e2e/fixtures/host/elements.html (dev server): Phase
 * 9 exit criteria 1–2 (plan phase 9).
 * Every ID carries the tag `9A` where the three Web Components suites share it ("9A S1",
 * "PA S1"; "PA P1" / "PB P1", likewise P2, D1, D2, X1, X2). Fresh browser contexts; one browser.
 * Usage: npm run test:e2e -- web-components-criteria   (env: ONLY=C1,9A S1,...; DEBUG=1)
 */
import {
  BASE_URL,
  cardHash,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  printsNothing,
  readBaseline,
  readKey,
  readStored,
  seedFromBaseline,
  sleep,
  V3_KEY,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("web-components-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const DEMO = hostPage("wc");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();

/**
 * Phase 9a (tag 9A). Criterion 1 replays Phase 1 exit criteria 1–7 on the demo page (C1–C7, the
 * Phase 1 numbering; tree per layout C6a / C6b) and checks `routing="none"` (C8: the URL does not
 * change on zoom, `chlorofil-focus-change` still fires, Ctrl/Cmd+[ moves no host history);
 * criterion 2 is the file check (C9). 9A S1, S2: the shadow roots adopt the compiled stylesheet, and the
 * `dark` class follows the host's `<html>` through `chlorofil-theme-change`; S3: a workspace
 * stored with a docked card loads docked (the dock, plan decision 136); R1: the element's `ready`
 * resolves with the store set, and a write right after it is saved (decision 267).
 * Seed: fixtures/baseline-storage.txt in the current shape (lib `seedFromBaseline`), under
 * `chlorofil:workspace`: cards 1–6, 5 with 5.1 and 5.2. Locators pierce the open shadow roots;
 * `document.querySelector` does not, so in-page reads walk `shadowRoot`s.
 */
async function phase9a() {
  const ROOT_SEED = seedFromBaseline(BASELINE);
  const CLASSIC_SEED = seedFromBaseline(BASELINE, { shellLayout: "classic" });
  const ID = {
    c3: B.tree.children[2].id,
    c5: B.tree.children[4].id,
    c5_1: B.tree.children[4].children[0].id,
    c5_2: B.tree.children[4].children[1].id,
  };
  const short = (s) =>
    typeof s !== "string"
      ? s
      : s
          .replaceAll(ID.c5_2, "<5.2>")
          .replaceAll(ID.c5_1, "<5.1>")
          .replaceAll(ID.c5, "<5>")
          .replaceAll(ID.c3, "<3>");
  const DEMO_URL = `${BASE_URL}${DEMO}`;

  /* ------------------------------------------------------------------ helpers */
  const stageId = (page) => page.locator("main").getAttribute("data-chlorofil-card");
  /** Waits until the stage shows `id`; returns the id actually shown. */
  async function waitStage(page, id, timeout = 5000) {
    await page
      .locator(`main[data-chlorofil-card="${id}"]`)
      .waitFor({ timeout })
      .catch(() => {});
    await frames(page, 2);
    return stageId(page);
  }
  const settle = async (page) => {
    await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
    await frames(page, 3);
  };
  const reload = async (page) => {
    await page.reload({ waitUntil: "load" });
    await settle(page);
  };
  const tile = (page, name) => page.locator("main").getByRole("article", { name, exact: true });
  async function openTile(page, name) {
    const t = tile(page, name);
    const id = await t.getAttribute("data-chlorofil-card", { timeout: 5000 });
    await t.getByRole("button", { name: "Open", exact: true }).click();
    const got = await waitStage(page, id);
    if (got !== id) throw new Error(`Open ${name}: stage shows ${got}, expected ${id}`);
    return id;
  }
  const thumbNames = async (page) => {
    const tiles = page.locator("main article[data-chlorofil-card]");
    const names = [];
    for (let i = 0; i < (await tiles.count()); i++) {
      names.push(
        await tiles.nth(i).evaluate((a) =>
          a
            .getAttribute("aria-labelledby")
            .split(" ")
            .map((id) => a.getRootNode().getElementById(id)?.textContent?.trim())
            .join(" "),
        ),
      );
    }
    return names;
  };
  const titleBar = (page) => page.locator("main > header");
  const panel = (page) => page.locator("#chlorofil-nav-panel");
  const panelHidden = (page) => panel(page).evaluate((d) => d.hidden);
  const panelToggle = (page, open) =>
    page.locator('button[aria-controls="chlorofil-nav-panel"]').and(
      page.getByRole("button", {
        name: open ? "Hide navigation panel" : "Show navigation panel",
        exact: true,
      }),
    );
  const CARDS_TREE = '#chlorofil-nav-panel [role=tree][aria-label="Cards"]';
  const treeRow = (page, id) => page.locator(`${CARDS_TREE} [role=treeitem][data-tree-id="${id}"]`);
  const currentRows = (page) =>
    page
      .locator(`${CARDS_TREE} [role=treeitem][aria-current=page]`)
      .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-tree-id")));
  const layoutOf = (page) =>
    page.locator("[data-chlorofil-workspace]").getAttribute("data-shell-layout");

  async function criterion(name, opts, body) {
    if (!want(name)) return;
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: ROOT_SEED },
        consoleLog: log,
        hash: DEMO,
        ...opts,
      });
      await settle(c.page);
      await body(c);
    } catch (e) {
      R.record(
        `${name} setup/flow`,
        false,
        `threw: ${short(String(e?.message ?? e).split("\n")[0])}`,
      );
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  await criterion("C1", {}, async ({ page }) => {
    await page.evaluate(() => {
      window.__focusEvents = [];
      document
        .querySelector("chlorofil-workspace")
        .addEventListener("chlorofil-focus-change", (e) => window.__focusEvents.push(e.detail));
    });
    await openTile(page, "5 New Card");
    await R.check(
      'C1 Open on "5 New Card": URL #/w/<ws>/c/<5>, one <main> = card 5, one data-size=full, no [role=dialog], thumbnails 5.1/5.2; chlorofil-focus-change {id, path} on <chlorofil-workspace>',
      async () => {
        const r = {
          url: short(page.url()),
          mains: await page.locator("main").count(),
          stage: short(await stageId(page)),
          full: await page.locator("[data-size=full]").count(),
          dialogs: await page.locator("[role=dialog]").count(),
          thumbs: await thumbNames(page),
          events: short(JSON.stringify(await page.evaluate(() => window.__focusEvents))),
        };
        const ok =
          page.url() === `${DEMO_URL}${cardHash(ID.c5)}` &&
          r.mains === 1 &&
          r.stage === "<5>" &&
          r.full === 1 &&
          r.dialogs === 0 &&
          JSON.stringify(r.thumbs) === JSON.stringify(["5.1 New Card", "5.2 New Card"]) &&
          r.events === JSON.stringify([{ id: "<5>", path: ["root", "<5>"] }]);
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
    };
    await R.check(
      "C2 Escape: 5.2 → 5 → root; Escape at root changes nothing (stage, URL, history.length)",
      () => ({
        ok:
          seq[0] === ID.c5_2 &&
          seq[1] === ID.c5 &&
          seq[2] === "root" &&
          after.stage === "root" &&
          after.url === before.url &&
          after.hist === before.hist,
        detail: short(
          `seq=${seq.join("→")} before=${JSON.stringify(before)} after=${JSON.stringify(after)}`,
        ),
      }),
    );
  });

  await criterion("C3", {}, async ({ page }) => {
    await openTile(page, "5 New Card");
    await openTile(page, "5.2 New Card");
    const seq = [];
    const nav = async (fn, expect) => {
      await fn();
      const got = await waitStage(page, expect);
      seq.push({ expect, got, hash: page.url().split("#")[1] });
    };
    await nav(() => page.goBack(), ID.c5);
    await nav(() => page.goBack(), "root");
    await nav(() => page.goForward(), ID.c5);
    await R.check(
      "C3 history from 5.2: Back → 5, Back → root, Forward → 5 (stage and URL)",
      () => ({
        ok: seq.every((s) => s.got === s.expect && `#${s.hash}` === cardHash(s.expect)),
        detail: short(JSON.stringify(seq)),
      }),
    );
  });

  await criterion("C4", {}, async ({ page, newPage }) => {
    await openTile(page, "5 New Card");
    await openTile(page, "5.2 New Card");
    const url = page.url();
    const p2 = await newPage(url.slice(BASE_URL.length));
    await settle(p2);
    await R.check(
      'C4 deep link to 5.2 in a new tab: stage = 5.2; breadcrumb "ChloroFilOS Workspace › New Card › New Card" in the stage card\'s title bar (slot "leading" of main > header); last item aria-current=page, text-primary, nothing after it',
      async () => {
        const r = await p2.locator('nav[aria-label="Card path"]').evaluate((nav) => {
          const header = nav.closest("[slot]")?.assignedSlot?.closest("header");
          const items = [...nav.querySelectorAll("li")];
          const current = nav.querySelectorAll('[aria-current="page"]');
          return {
            inTitleBar: header?.parentElement?.tagName === "MAIN",
            text: items.map((li) => li.textContent.trim()).join(" › "),
            separators: nav.querySelectorAll('li > button[aria-haspopup="menu"]').length,
            currentCount: current.length,
            lastIsCurrent: current.length === 1 && items.at(-1).contains(current[0]),
            afterCurrent: current[0] ? !!current[0].nextElementSibling : null,
            currentClass: current[0]?.className,
          };
        });
        const stage = await stageId(p2);
        return {
          ok:
            stage === ID.c5_2 &&
            p2.url() === url &&
            r.inTitleBar &&
            r.text === "ChloroFilOS Workspace › New Card › New Card" &&
            r.separators === 2 &&
            r.lastIsCurrent &&
            r.afterCurrent === false &&
            /text-primary/.test(r.currentClass ?? ""),
          detail: short(`stage=${stage} ${JSON.stringify(r)}`),
        };
      },
    );
  });

  await criterion("C5", { hash: `${DEMO}#/c/not-a-real-id` }, async ({ page }) => {
    await R.check(
      'C5 #/c/not-a-real-id → stage root, URL #/w/<ws>, a "Card not found" toast',
      async () => {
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
            r.url === `${DEMO_URL}${cardHash("root")}` &&
            /Card not found/.test(r.status ?? ""),
          detail: JSON.stringify(r),
        };
      },
    );
  });

  await criterion("C6a", { viewport: { width: 1000, height: 800 } }, async ({ page }) => {
    const first = {
      layout: await layoutOf(page),
      hidden: await panelHidden(page),
      rows: await page.locator("[role=treeitem]").count(),
      show: await panelToggle(page, false).count(),
    };
    await R.check(
      'C6a-1 first load: layout cards, #chlorofil-nav-panel [hidden], no tree rows, "Show navigation panel"',
      () => ({
        ok: first.layout === "cards" && first.hidden && first.rows === 0 && first.show === 1,
        detail: JSON.stringify(first),
      }),
    );
    await openTile(page, "5 New Card");
    await panelToggle(page, false).click();
    await frames(page, 3);
    const opened = {
      hidden: await panelHidden(page),
      current: await currentRows(page),
      hide: await panelToggle(page, true).count(),
    };
    await R.check("C6a-2 [≡] opens the panel; exactly one highlighted row = stage card 5", () => ({
      ok:
        !opened.hidden &&
        opened.hide === 1 &&
        JSON.stringify(opened.current) === JSON.stringify([ID.c5]),
      detail: short(JSON.stringify(opened)),
    }));
    await page.keyboard.press("Escape");
    await frames(page, 3);
    const esc = { hidden: await panelHidden(page), stage: await stageId(page) };
    await R.check("C6a-3 Escape with the panel open: it closes, the stage stays on 5", () => ({
      ok: esc.hidden && esc.stage === ID.c5,
      detail: short(JSON.stringify(esc)),
    }));
    await panelToggle(page, false).click();
    await frames(page, 2);
    await treeRow(page, ID.c3).click();
    const rowClick = { stage: await waitStage(page, ID.c3), hidden: await panelHidden(page) };
    await R.check("C6a-4 clicking row 3 focuses card 3 and closes the panel", () => ({
      ok: rowClick.stage === ID.c3 && rowClick.hidden,
      detail: short(JSON.stringify(rowClick)),
    }));
    await page.keyboard.press("Escape");
    await waitStage(page, "root");
    await openTile(page, "5 New Card");
    await openTile(page, "5.2 New Card");
    await panelToggle(page, false).click();
    await frames(page, 2);
    const chevron = (id) => treeRow(page, id).locator("[data-tree-chevron]");
    const pre = { row5: await treeRow(page, ID.c5).getAttribute("aria-expanded") };
    await chevron(ID.c3).click();
    await frames(page, 2);
    const mid3 = await treeRow(page, ID.c3).getAttribute("aria-expanded");
    await chevron(ID.c3).click();
    await chevron(ID.c5).click();
    await frames(page, 2);
    const mid = {
      row5: await treeRow(page, ID.c5).getAttribute("aria-expanded"),
      row3: await treeRow(page, ID.c3).getAttribute("aria-expanded"),
      open: !(await panelHidden(page)),
    };
    await sleep(600);
    await reload(page);
    const post = {
      hidden: await panelHidden(page),
      row5: await treeRow(page, ID.c5).getAttribute("aria-expanded"),
      row3: await treeRow(page, ID.c3).getAttribute("aria-expanded"),
      stage: short(await stageId(page)),
      stored: JSON.parse(await readStored(page)).ui.panelVisible,
    };
    await R.check("C6a-5 panel open → reload → open again (ui.panelVisible: true stored)", () => ({
      ok: post.hidden === false && post.stored === true,
      detail: JSON.stringify(post),
    }));
    await R.check(
      "C6a-6 collapsed rows stay collapsed after reload (5 = ancestor of 5.2; 3 expanded, then collapsed)",
      () => ({
        ok:
          pre.row5 === "true" &&
          mid3 === "true" &&
          mid.row5 === "false" &&
          mid.row3 === "false" &&
          mid.open &&
          post.row5 === "false" &&
          post.row3 === "false" &&
          post.stage === "<5.2>",
        detail: `before=${JSON.stringify(pre)} row3=${mid3} collapsed=${JSON.stringify(mid)} reload=${JSON.stringify(post)}`,
      }),
    );
  });

  await criterion("C6b", { seeds: { [V3_KEY]: CLASSIC_SEED } }, async ({ page }) => {
    const docked = page.locator('#chlorofil-nav-panel[data-panel-mode="docked"]:not([hidden])');
    await R.check(
      "C6b-1 classic: the docked panel is visible on the left (x≈0, right edge ≤ the stage's left), with rows",
      async () => {
        const nb = await docked.boundingBox();
        const mb = await page.locator("main").boundingBox();
        const rows = await docked.locator("[role=treeitem]").count();
        const layout = await layoutOf(page);
        return {
          ok:
            layout === "classic" &&
            rows > 1 &&
            !!nb &&
            !!mb &&
            nb.x < 5 &&
            nb.x + nb.width <= mb.x + 1,
          detail: `layout=${layout} panel=${JSON.stringify(nb)} main.x=${mb?.x} rows=${rows}`,
        };
      },
    );
    const atRoot = await currentRows(page);
    await openTile(page, "5 New Card");
    const at5 = await currentRows(page);
    await titleBar(page).getByRole("button", { name: "Zoom out", exact: true }).click();
    await waitStage(page, "root");
    const afterOut = await currentRows(page);
    await R.check(
      "C6b-2 one highlighted row = stage card: root → (Open 5) 5 → (Zoom out) root",
      () => ({
        ok:
          JSON.stringify(atRoot) === '["root"]' &&
          JSON.stringify(at5) === JSON.stringify([ID.c5]) &&
          JSON.stringify(afterOut) === '["root"]',
        detail: short(JSON.stringify({ atRoot, at5, afterOut })),
      }),
    );
    await openTile(page, "5 New Card");
    await openTile(page, "5.2 New Card");
    await page.keyboard.press("Escape");
    const esc = {
      stage: short(await waitStage(page, ID.c5)),
      panel: await docked.isVisible(),
      current: short(JSON.stringify(await currentRows(page))),
    };
    await R.check(
      "C6b-3 Escape on 5.2 zooms out to 5; the panel stays; the highlight moves to 5",
      () => ({
        ok: esc.stage === "<5>" && esc.panel && esc.current === '["<5>"]',
        detail: JSON.stringify(esc),
      }),
    );
    await openTile(page, "5.2 New Card");
    const row = (id) =>
      docked.locator(`[role=tree][aria-label="Cards"] [role=treeitem][data-tree-id="${id}"]`);
    const chevron = (id) => row(id).locator("[data-tree-chevron]");
    await chevron(ID.c3).click();
    await chevron(ID.c3).click();
    await chevron(ID.c5).click();
    await frames(page, 2);
    const mid = {
      row5: await row(ID.c5).getAttribute("aria-expanded"),
      row3: await row(ID.c3).getAttribute("aria-expanded"),
    };
    await panelToggle(page, true).click();
    await frames(page, 2);
    const closed = await docked.count();
    await sleep(600);
    await reload(page);
    const reload1 = {
      panel: await docked.count(),
      show: await panelToggle(page, false).count(),
      layout: await layoutOf(page),
      stored: JSON.parse(await readStored(page)).ui.panelVisible,
    };
    await panelToggle(page, false).click();
    await frames(page, 2);
    await sleep(600);
    await reload(page);
    const reload2 = {
      panel: await docked.isVisible(),
      row5: await row(ID.c5).getAttribute("aria-expanded"),
      row3: await row(ID.c3).getAttribute("aria-expanded"),
      stage: short(await stageId(page)),
    };
    await R.check(
      "C6b-4 the docked panel's open state persists across reload (hide → closed; show → open)",
      () => ({
        ok:
          closed === 0 &&
          reload1.panel === 0 &&
          reload1.show === 1 &&
          reload1.layout === "classic" &&
          reload2.panel,
        detail: `closed=${closed} reload1=${JSON.stringify(reload1)} reload2.panel=${reload2.panel}`,
      }),
    );
    await R.check(
      "C6b-5 collapsed rows persist across reload (row 5 ancestor of 5.2; row 3 expanded then collapsed)",
      () => ({
        ok:
          mid.row5 === "false" &&
          mid.row3 === "false" &&
          reload2.row5 === "false" &&
          reload2.row3 === "false" &&
          reload2.stage === "<5.2>",
        detail: `collapsed=${JSON.stringify(mid)} reload=${JSON.stringify(reload2)}`,
      }),
    );
  });

  await criterion("C7", {}, async ({ page }) => {
    await openTile(page, "5 New Card");
    const url = page.url();
    await page.locator("main h1 button").click();
    const input = page.locator("main h1 input");
    await input.waitFor({ timeout: 2000 });
    const focused = await input.evaluate((el) => el.getRootNode().activeElement === el);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Should Not Stick");
    await page.keyboard.press("Escape");
    await frames(page, 3);
    const a = {
      focused,
      inputGone: (await input.count()) === 0,
      title: (await page.locator("main h1").innerText()).trim(),
      stage: short(await stageId(page)),
      urlSame: page.url() === url,
    };
    const art = page.locator(`main article[data-chlorofil-card="${ID.c5_1}"]`);
    await art.locator("[data-tile-title] button").click();
    const footerInput = art.locator("[data-tile-title] input");
    await footerInput.waitFor({ timeout: 2000 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("Nor This");
    await page.keyboard.press("Escape");
    await frames(page, 3);
    const b = {
      inputGone: (await footerInput.count()) === 0,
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

  await criterion("C8", { hash: `${DEMO}?routing=none` }, async ({ page }) => {
    const start = page.url();
    await page.evaluate(() => {
      window.__focusEvents = [];
      document
        .querySelector("chlorofil-workspace")
        .addEventListener("chlorofil-focus-change", (e) => window.__focusEvents.push(e.detail));
    });
    const hist = await page.evaluate(() => history.length);
    await openTile(page, "5 New Card");
    const opened = { url: page.url(), events: await page.evaluate(() => window.__focusEvents) };
    await page.keyboard.press("Escape");
    const out = { stage: await waitStage(page, "root"), url: page.url() };
    const after = {
      events: short(JSON.stringify(await page.evaluate(() => window.__focusEvents))),
      hist: await page.evaluate(() => history.length),
      routing: await page.locator("chlorofil-workspace").getAttribute("routing"),
    };
    const hostUrl = await page.evaluate(() => {
      history.pushState({ host: 1 }, "", `${location.pathname}${location.search}&host=1`);
      return location.href;
    });
    const hostHist = await page.evaluate(() => history.length);
    await page.keyboard.press("ControlOrMeta+BracketLeft");
    await page.waitForTimeout(400);
    const back = {
      url: page.url(),
      hist: await page.evaluate(() => history.length),
      state: await page.evaluate(() => JSON.stringify(history.state)),
      stage: await waitStage(page, "root"),
    };
    await R.check(
      'C8 routing="none": Ctrl/Cmd+[ moves neither the URL nor the host history (a host entry stays current)',
      () => ({
        ok:
          back.url === hostUrl &&
          back.hist === hostHist &&
          back.state === JSON.stringify({ host: 1 }) &&
          back.stage === "root",
        detail: short(`hostUrl=${hostUrl} hostHist=${hostHist} back=${JSON.stringify(back)}`),
      }),
    );
    await R.check(
      'C8 routing="none": Open 5 and Escape leave the URL and history.length unchanged; chlorofil-focus-change fires for 5, then root',
      () => ({
        ok:
          after.routing === "none" &&
          opened.url === start &&
          out.url === start &&
          out.stage === "root" &&
          after.hist === hist &&
          after.events ===
            JSON.stringify([
              { id: "<5>", path: ["root", "<5>"] },
              { id: "root", path: ["root"] },
            ]),
        detail: short(
          `start=${start} opened=${opened.url} out=${JSON.stringify(out)} ${JSON.stringify(after)}`,
        ),
      }),
    );
  });

  await criterion("9A S1", {}, async ({ page }) => {
    await R.check(
      "9A S1 the stage card's shadow root adopts the compiled stylesheet (main: rounded border, card background; no token rules in it)",
      async () => {
        const r = await page.evaluate(() => {
          const stage = document
            .querySelector("chlorofil-workspace")
            .shadowRoot.querySelector("chlorofil-card");
          const main = stage.shadowRoot.querySelector("main");
          const style = getComputedStyle(main);
          const sheets = stage.shadowRoot.adoptedStyleSheets;
          const rules = sheets.flatMap((s) => [...s.cssRules]);
          return {
            sheets: sheets.length,
            radius: style.borderTopLeftRadius,
            background: style.backgroundColor,
            tokenRules: rules.filter(
              (r) => r.selectorText === ":root" || r.selectorText === ".dark",
            ).length,
          };
        });
        return {
          ok:
            r.sheets === 1 &&
            r.radius !== "0px" &&
            r.background !== "rgba(0, 0, 0, 0)" &&
            r.tokenRules === 0,
          detail: JSON.stringify(r),
        };
      },
    );
  });

  await criterion("S2", {}, async ({ page }) => {
    const darkState = () =>
      page.evaluate(() => {
        const ws = document.querySelector("chlorofil-workspace").shadowRoot;
        const stage = ws.querySelector("chlorofil-card").shadowRoot.querySelector("main");
        return {
          html: document.documentElement.classList.contains("dark"),
          workspace: ws.firstElementChild.classList.contains("dark"),
          stage: stage.classList.contains("dark"),
        };
      });
    const before = await darkState();
    await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
    await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await frames(page, 3);
    const after = await darkState();
    await R.check(
      "S2 Theme Light from the workspace menu: chlorofil-theme-change → the host drops <html class=dark> → every shadow frame follows",
      () => ({
        ok:
          before.html &&
          before.workspace &&
          before.stage &&
          !after.html &&
          !after.workspace &&
          !after.stage,
        detail: JSON.stringify({ before, after }),
      }),
    );
  });

  await criterion(
    "S3",
    { seeds: { [V3_KEY]: seedFromBaseline(BASELINE, { dockedCardId: ID.c5 }) } },
    async ({ page }) => {
      await page
        .locator("aside[data-docked-card]")
        .waitFor({ timeout: 5000 })
        .catch(() => {});
      const docked = await page.evaluate(
        () =>
          document.querySelector("chlorofil-workspace").store.getState().ui.dockedCardId ?? null,
      );
      const r = {
        docked: short(docked),
        aside: short(
          await page.locator("aside[data-docked-card]").getAttribute("data-docked-card"),
        ),
        stage: short(await stageId(page)),
        placeholder: await page.locator("main article[data-docked-tile]").count(),
      };
      await R.check(
        "S3 a workspace stored with card 5 docked (by either shell) loads docked: the dock shows 5, the stage stays root with 5's tile the Docked placeholder",
        () => ({
          ok: docked === ID.c5 && r.aside === "<5>" && r.stage === "root" && r.placeholder === 1,
          detail: JSON.stringify(r),
        }),
      );
    },
  );

  await criterion("R1", {}, async ({ page }) => {
    const r = await page.evaluate(async () => {
      const el = document.querySelector("chlorofil-workspace");
      const ready = el.ready;
      const isPromise = ready instanceof Promise;
      if (isPromise) await ready;
      const handles = !!el.store && !!el.commands;
      const result = await el.commands?.callTool(
        "workspace.card.create",
        { parentId: "root", title: "After ready" },
        "ui",
      );
      return { isPromise, handles, created: !!result && !result.isError };
    });
    await R.check(
      "R1a `ready` (decision 267) is a promise that resolves with `store` and `commands` set",
      () => ({ ok: r.isPromise && r.handles && r.created, detail: JSON.stringify(r) }),
    );
    let saved = false;
    for (let i = 0; i < 30 && !saved; i++) {
      await sleep(100);
      saved = ((await readKey(page, V3_KEY)) ?? "").includes("After ready");
    }
    await R.check(
      "R1b a card created as soon as `ready` resolved is saved by the boot's persistence loop, no other change",
      () => ({ ok: saved, detail: JSON.stringify({ saved }) }),
    );
  });

  if (want("C9")) {
    const cmd = `find chlorofil-os/src/elements -name "*.css" -o -name "*.tsx"`;
    await R.check(`C9b prints nothing: ${cmd}`, () => printsNothing(cmd));
  }
}

await phase9a();

await browser.close();
consoleCheck(R, log);
R.finish();
