/**
 * What only the Web Components shell has (`<chlorofil-workspace>`, `<chlorofil-card>`, src/elements;
 * spec 09-architecture §5), on its demo page: the element API, its shadow roots, and the focus
 * around the parts it draws itself. The shell-generic suites check the rest with `E2E_SHELL=wc`.
 */
import {
  BASE_URL,
  consoleCheck,
  createReporter,
  frames,
  J,
  launch,
  openStage,
  printsNothing,
  readBaseline,
  readKey,
  seedFromBaseline,
  sleep,
  until,
  V3_KEY,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("web-components-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const ROOT_SEED = seedFromBaseline(BASELINE);
const DEMO = hostPage("wc");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
const ID = { c1: B.tree.children[0].id, c5: B.tree.children[4].id };
const short = (s) => (typeof s === "string" ? s.replaceAll(ID.c5, "<5>") : s);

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
const tile = (page, name) => page.locator("main").getByRole("article", { name, exact: true });
async function openTile(page, name) {
  const t = tile(page, name);
  const id = await t.getAttribute("data-chlorofil-card", { timeout: 5000 });
  await t.getByRole("button", { name: "Open", exact: true }).click();
  const got = await waitStage(page, id);
  if (got !== id) throw new Error(`Open ${name}: stage shows ${got}, expected ${id}`);
  return id;
}
/** A tool call on the element, caller `ui`: its structured content; throws when it is refused. */
const call = (page, name, args) =>
  page.evaluate(
    async ([n, a]) => {
      const r = await document.querySelector("chlorofil-workspace").commands.callTool(n, a, "ui");
      if (r.isError) throw new Error(`${n}: ${r.content[0]?.text}`);
      return r.structuredContent;
    },
    [name, args],
  );
/** The focused element through the open shadow roots: its id, label and whether a dialog holds it. */
const focused = (page) =>
  page.evaluate(() => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return {
      id: a?.id ?? null,
      label: a?.getAttribute("aria-label") ?? null,
      inDialog: !!a?.closest("dialog"),
    };
  });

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
          tokenRules: rules.filter((r) => r.selectorText === ":root" || r.selectorText === ".dark")
            .length,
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
      () => document.querySelector("chlorofil-workspace").store.getState().ui.dockedCardId ?? null,
    );
    const r = {
      docked: short(docked),
      aside: short(await page.locator("aside[data-docked-card]").getAttribute("data-docked-card")),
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

await criterion("O1", {}, async ({ page }) => {
  await page.evaluate(() => {
    const registry = document.querySelector("chlorofil-workspace").commands;
    const callTool = registry.callTool.bind(registry);
    window.__focusCalls = [];
    registry.callTool = (tool, args, caller) => {
      if (tool === "workspace.nav.focus") window.__focusCalls.push(args);
      return callTool(tool, args, caller);
    };
  });
  await openTile(page, "1 New Card");
  await call(page, "workspace.nav.focus", { cardId: "root" });
  await waitStage(page, "root");
  await tile(page, "5 New Card").getByRole("button", { name: "Card actions", exact: true }).click();
  await page
    .getByRole("menu", { name: /^Actions for / })
    .getByRole("menuitem", { name: "Open", exact: true })
    .click();
  const byMenu = await waitStage(page, ID.c5);
  const calls = await page.evaluate(() => window.__focusCalls);
  await R.check(
    "O1 Open from the tile and from the card menu: workspace.nav.focus with open true; the card is on the stage",
    () => ({
      ok:
        J(calls) ===
          J([{ cardId: ID.c1, open: true }, { cardId: "root" }, { cardId: ID.c5, open: true }]) &&
        byMenu === ID.c5,
      detail: J({ calls, byMenu }),
    }),
  );
});

await criterion("L1", {}, async ({ page }) => {
  const layout = () => page.locator("[data-chlorofil-workspace]").getAttribute("data-shell-layout");
  const pick = async (name) => {
    await page.getByRole("button", { name: "Workspace menu", exact: true }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitemradio", { name, exact: true }).press("Enter");
    await frames(page, 3);
    return { layout: await layout(), focus: (await focused(page)).label };
  };
  const seen = [await pick("Classic"), await pick("Cards")];
  await R.check(
    "L1 choosing Classic, then Cards in the workspace menu by keyboard leaves focus on that layout's workspace menu button",
    () => ({
      ok:
        J(seen) ===
        J([
          { layout: "classic", focus: "Workspace menu" },
          { layout: "cards", focus: "Workspace menu" },
        ]),
      detail: J(seen),
    }),
  );
});

await browser.close();
consoleCheck(
  R,
  log,
);
R.finish();
