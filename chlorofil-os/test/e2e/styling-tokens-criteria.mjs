/**
 * Phase 1d — Tailwind-only styling and the shadcn token contract: exit criteria of
 * plan phase 1d, plus decision
 * 67(a) (a control disabled for now shows its `canCall` reason as tooltip and aria-description).
 * IDs: C<n><letter> = plan criterion n; D67* = decision 67(a). Criterion 9's other suites run
 * through setup.mjs; 9's overflow part is here. Criteria 7 (the Tailwind preset's shape), 10 (real
 * browser) and 11 (built CSS, implied by C2) have no check here.
 *
 * Target: BASE_URL, the dev server started by setup.mjs, for everything except C6, which serves the
 * Rose build from disk (setup.mjs: the app with the token blocks of index.css replaced by
 * fixtures/rose-theme.css). C8 renders the className story (setup.mjs bundles
 * fixtures/classname-story.tsx) on a blank page. Screenshots → test/e2e/out/1d-*.png.
 * Usage: npm run test:e2e -- styling-tokens-criteria   (env: ONLY=C4,C5,C6,..., E2E_SHELL=<host>)
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  APP,
  BASE_URL,
  BUILDS,
  FIXTURES,
  OUT,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  printsNothing,
  serveDist,
  settleStage,
  J,
  appUrl,
  suiteShell,
} from "./lib.mjs";

const ROSE = join(BUILDS, "rose");
const STORY = join(BUILDS, "story.js");

/* ------------------------------------------------------------------ seed */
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
const C1 = card("C1"),
  C2 = card("C2"),
  C3 = card("C3");
const A = card("A"),
  B = card("B"),
  C = card("C", [C1, C2, C3]),
  D = card("D");
const TREE = {
  id: "root",
  title: "Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: { canDelete: false, canResize: false, canMove: false },
  children: [A, B, C, D],
};
const seed = (ui = {}) =>
  JSON.stringify({
    tree: TREE,
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark", ...ui },
  });

await suiteShell();
const R = createReporter("styling-tokens-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
async function open({
  ui = {},
  hash = "",
  viewport = { width: 1280, height: 800 },
  seedJson,
  dist,
} = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  if (dist) await serveDist(dist)(context);
  const value = seedJson === undefined ? seed(ui) : seedJson;
  await context.addInitScript(
    ({ key, value, origin }) => {
      if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
      if (value !== null) localStorage.setItem(key, value);
      localStorage.setItem("__pw_seeded__", "1");
    },
    { key: V3_KEY, value, origin: new URL(BASE_URL).origin },
  );
  const page = await context.newPage();
  captureConsole(page, log, `[p${++pageN}] `);
  await page.goto(appUrl(hash), { waitUntil: "load" });
  await settleStage(page);
  await frames(page, 2);
  return { context, page };
}
async function block(id, opts, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await open(opts);
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}
const STAGE_BODY = "main > div.relative > div";
const thumbSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const styles = (page, id) =>
  page.evaluate(
    ([t, b]) => {
      const tile = document.querySelector(t);
      const body = document.querySelector(b);
      const ts = tile ? getComputedStyle(tile) : null;
      return {
        dark: document.documentElement.classList.contains("dark"),
        card: getComputedStyle(document.documentElement).getPropertyValue("--card").trim(),
        tileBg: ts?.backgroundColor ?? null,
        tileCv: ts?.contentVisibility ?? null,
        bodyBg: body ? getComputedStyle(body).backgroundColor : null,
      };
    },
    [thumbSel(id), STAGE_BODY],
  );
/** `hsl(<channels>)` as the browser computes it (rgb(...)). */
const rgbOf = (page, channels) =>
  page.evaluate((c) => {
    const el = document.createElement("div");
    el.style.color = `hsl(${c})`;
    document.body.append(el);
    const v = getComputedStyle(el).color;
    el.remove();
    return v;
  }, channels);
const navPanel = (page) => page.getByRole("navigation", { name: "Workspace" });
async function openPanel(page) {
  if (!(await navPanel(page).isVisible())) await page.keyboard.press("Control+Backslash");
  await navPanel(page).waitFor({ state: "visible", timeout: 2000 });
  await frames(page, 2);
}
const menu = (page) => page.getByRole("menu");
async function openCardMenu(page, id) {
  await page.locator(`${thumbSel(id)} button[aria-label="Card actions"]`).click();
  await menu(page).first().waitFor({ state: "visible", timeout: 2000 });
  await frames(page, 2);
}
/** Every colour the page paints (computed), per property, deduplicated. */
const paintedColours = (page) =>
  page.evaluate(() => {
    const props = [
      "color",
      "backgroundColor",
      "borderTopColor",
      "borderRightColor",
      "borderBottomColor",
      "borderLeftColor",
      "outlineColor",
      "boxShadow",
      "scrollbarColor",
      "caretColor",
      "textDecorationColor",
    ];
    const seen = new Map();
    const rgbRe = /rgba?\([^)]*\)/g;
    for (const el of document.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      for (const p of props) {
        for (const c of String(cs[p] ?? "").match(rgbRe) ?? []) {
          const key = c.replace(/\s+/g, "").replace(/^rgba\((\d+,\d+,\d+),1\)$/, "rgb($1)");
          if (!seen.has(key))
            seen.set(key, `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${p}`);
        }
      }
    }
    return [...seen.entries()];
  });
const DEFAULT_CHANNELS = (() => {
  const css = readFileSync(join(APP, "src", "index.css"), "utf8");
  return [...css.matchAll(/--[a-z-]+:\s*([\d.]+ [\d.]+% [\d.]+%);/g)].map((m) => m[1]);
})();
const NEUTRAL = new Set(["rgb(255,255,255)", "rgb(0,0,0)", "rgba(0,0,0,0)"]);

{
  const sh = (cmd) => spawnSync("bash", ["-c", cmd], { cwd: APP, encoding: "utf8" });
  const c1a = sh(`grep -cE '@apply|@layer components|@import' src/index.css`).stdout.trim();
  const c1b = sh(`grep -nE '\\{' src/index.css`)
    .stdout.trim()
    .split("\n")
    .map((l) => l.replace(/^\d+:\s*/, ""));
  await R.check(
    'C1 index.css: no @apply / @layer components / @import; only "@layer base {", ":root {", ".dark {" open a block',
    () => ({
      ok: c1a === "0" && J(c1b) === J(["@layer base {", ":root {", ".dark {"]),
      detail: J({ c1a, c1b }),
    }),
  );
  const none = (...cmds) => {
    const runs = cmds.map((cmd) => printsNothing(cmd, APP));
    return { ok: runs.every((r) => r.ok), detail: J(runs.map((r) => r.detail)) };
  };
  await R.check("C2 no .card-* classes in .tsx; no --color-/--radius-/--shadow- variables", () =>
    none(
      `grep -rnE 'card-(icon|tile|header|body|footer|stage|title-bar|toolbar|empty)' src --include='*.tsx'`,
      `grep -rn --exclude=appHost.ts -- '--color-\\|--radius-\\|--shadow-' src tailwind.config.js tailwind.preset.js`,
    ),
  );
  await R.check(
    "C3 colour utilities only from the contract (fixtures/colour-filter.sh prints nothing); no palette primitives or arbitrary hex",
    () =>
      none(
        `bash "${join(FIXTURES, "colour-filter.sh")}"`,
        `grep -rnE '(slate|gray|zinc|neutral|indigo|red|green|blue)-[0-9]' src`,
        `grep -rnE '(bg|text|border)-\\[#' src`,
      ),
  );
}

for (const layout of ["cards", "classic"]) {
  const opts = { ui: layout === "classic" ? { shellLayout: "classic" } : {} };
  await block("C4", opts, async ({ page }) => {
    const lay = await page.locator("[data-chlorofil-workspace]").getAttribute("data-shell-layout");
    const s = await styles(page, A.id);
    await R.check(
      `C4 [${lay}] dark default: <html>.dark, --card "217.2 32.6% 17.5%", thumbnail rgb(30, 41, 59) + content-visibility auto, stage body rgb(15, 23, 42)`,
      () => ({
        ok:
          lay === layout &&
          s.dark &&
          s.card === "217.2 32.6% 17.5%" &&
          s.tileBg === "rgb(30, 41, 59)" &&
          s.tileCv === "auto" &&
          s.bodyBg === "rgb(15, 23, 42)",
        detail: J(s),
      }),
    );
    await page.screenshot({ path: join(OUT, `1d-${layout}-dark-root.png`) });
  });
  await block("C5", opts, async ({ page }) => {
    const lay = await page.locator("[data-chlorofil-workspace]").getAttribute("data-shell-layout");
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await frames(page, 2);
    const l = await styles(page, A.id);
    await page.screenshot({ path: join(OUT, `1d-${layout}-light-root.png`) });
    await R.check(
      `C5 [${lay}] .dark removed, no reload: thumbnail rgb(255, 255, 255), stage body rgb(241, 245, 249)`,
      () => ({
        ok:
          lay === layout &&
          !l.dark &&
          l.tileBg === "rgb(255, 255, 255)" &&
          l.bodyBg === "rgb(241, 245, 249)",
        detail: J(l),
      }),
    );
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await frames(page, 2);
    const d = await styles(page, A.id);
    await R.check(`C5 [${lay}] .dark added back: dark values again`, () => ({
      ok: d.dark && d.tileBg === "rgb(30, 41, 59)" && d.bodyBg === "rgb(15, 23, 42)",
      detail: J(d),
    }));
  });
}
await block("C4", { seedJson: null }, async ({ page }) => {
  const s = await styles(page, "none");
  await R.check(
    "C4 empty storage (first run): <html>.dark, --card dark, stage body rgb(15, 23, 42)",
    () => ({
      ok: s.dark && s.card === "217.2 32.6% 17.5%" && s.bodyBg === "rgb(15, 23, 42)",
      detail: J(s),
    }),
  );
});

if (want("C6")) {
  if (!existsSync(join(ROSE, "index.html"))) {
    R.record("C6 Rose build present (made by setup.mjs)", false, ROSE);
  } else {
    const rose = readFileSync(join(FIXTURES, "rose-theme.css"), "utf8");
    const token = (mode, name) => {
      const blockText =
        mode === "dark" ? rose.slice(rose.indexOf(".dark")) : rose.slice(0, rose.indexOf(".dark"));
      return new RegExp(`--${name}:\\s*([^;]+);`).exec(blockText)[1].trim();
    };
    await block("C6", { dist: ROSE }, async ({ page }) => {
      const defaults = new Set();
      for (const c of DEFAULT_CHANNELS) defaults.add((await rgbOf(page, c)).replace(/\s+/g, ""));
      for (const n of NEUTRAL) defaults.delete(n);
      for (const mode of ["dark", "light"]) {
        await page.evaluate(
          (m) => document.documentElement.classList.toggle("dark", m === "dark"),
          mode,
        );
        await frames(page, 2);
        const roseColours = new Set();
        for (const name of [
          "background",
          "foreground",
          "card",
          "card-foreground",
          "popover",
          "popover-foreground",
          "primary",
          "primary-foreground",
          "secondary",
          "muted",
          "muted-foreground",
          "accent",
          "accent-foreground",
          "border",
          "input",
          "ring",
          "destructive",
        ])
          roseColours.add((await rgbOf(page, token(mode, name))).replace(/\s+/g, ""));
        const s = await styles(page, A.id);
        const cardRgb = await rgbOf(page, token(mode, "card"));
        const backgroundRgb = await rgbOf(page, token(mode, "background"));
        await R.check(
          `C6 [rose ${mode}] thumbnail = hsl(theme --card) ${cardRgb}; stage body = hsl(theme --background) ${backgroundRgb} (no --chlorofil-desktop: fallback)`,
          () => ({
            ok: s.tileBg === cardRgb && s.bodyBg === backgroundRgb,
            detail: J(s),
          }),
        );
        await page.locator(`${thumbSel(A.id)} button[aria-label="Add card"]`).focus();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Tab");
        await frames(page, 2);
        const ring = await page.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
        const ringRgb = (await rgbOf(page, token(mode, "ring"))).replace(/\s+/g, "");
        await R.check(
          `C6 [rose ${mode}] focused button's ring is the theme's --ring ${ringRgb}`,
          () => ({
            ok: ring.replace(/\s+/g, "").includes(ringRgb),
            detail: ring,
          }),
        );
        await page.evaluate(() => document.activeElement?.blur());

        const scan = async (where) => {
          const painted = await paintedColours(page);
          const left = painted.filter(([c]) => defaults.has(c) && !roseColours.has(c));
          await R.check(
            `C6 [rose ${mode}] ${where}: no painted colour from the default palette`,
            () => ({
              ok: left.length === 0,
              detail: J(left.slice(0, 6)),
            }),
          );
        };
        await page.screenshot({ path: join(OUT, `1d-rose-${mode}-root.png`) });
        await scan("root + thumbnail grid");
        await openPanel(page);
        await page.screenshot({ path: join(OUT, `1d-rose-${mode}-panel.png`) });
        await scan("navigation panel open");
        await page.keyboard.press("Control+Backslash");
        await frames(page, 2);
        await openCardMenu(page, C.id);
        await page.screenshot({ path: join(OUT, `1d-rose-${mode}-menu.png`) });
        await scan("card menu open");
        await page.keyboard.press("Escape");
        await frames(page, 2);
      }
    });
  }
}

if (want("C8")) {
  const context = await browser.newContext();
  const page = await context.newPage();
  captureConsole(page, log, "[story] ");
  try {
    await page.setContent('<!doctype html><div id="root"></div>');
    await page.addScriptTag({ content: readFileSync(STORY, "utf8") });
    const cls = await page.evaluate(() => window.storyClass);
    const list = cls.split(" ");
    await R.check(
      'C8 <CardThumbnail className="ring-2">: tile class list ends with ring-2, after the built-in classes',
      () => ({
        ok:
          list.at(-1) === "ring-2" &&
          list.filter((c) => c === "ring-2").length === 1 &&
          list.includes("rounded-lg") &&
          list.length > 5,
        detail: cls,
      }),
    );
  } catch (e) {
    R.record("C8 story", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
  } finally {
    await context.close();
  }
}

for (const width of [360, 768, 1280]) {
  for (const layout of ["cards", "classic"]) {
    await block(
      "C9",
      {
        ui: layout === "classic" ? { shellLayout: "classic" } : {},
        viewport: { width, height: 800 },
      },
      async ({ page }) => {
        const over = await page.evaluate(() =>
          [...document.querySelectorAll("main > header, main article > header")]
            .filter((h) => h.scrollWidth > h.clientWidth)
            .map(
              (h) =>
                `${h.closest("article") ? "tile" : "title bar"} ${h.scrollWidth}>${h.clientWidth}`,
            ),
        );
        const n = await page.locator("main article > header").count();
        await R.check(
          `C9 [${layout} ${width}px] no thumbnail header or title bar has scrollWidth > clientWidth (${n} tiles)`,
          () => ({ ok: over.length === 0 && n === 4, detail: J(over) }),
        );
        if (width === 1280) await page.screenshot({ path: join(OUT, `1d-${layout}-${width}.png`) });
      },
    );
  }
}

await block("D67", { ui: { pinned: [A.id, B.id] } }, async ({ page }) => {
  const btnState = (b) => ({
    native: b.disabled,
    aria: b.getAttribute("aria-disabled"),
    title: b.getAttribute("data-chlorofil-tip"),
    description: b.getAttribute("aria-description"),
  });
  const zoomBtn = page
    .locator("main > header")
    .getByRole("group", { name: "Card toolbar" })
    .getByRole("button", { name: "Zoom out", exact: true });
  const zoom = await zoomBtn.evaluate(btnState);
  await R.check(
    'D67a root title bar: Zoom out aria-disabled (not native disabled), tooltip "Zoom out: Already at the top", aria-description "Already at the top"',
    () => ({
      ok:
        !zoom.native &&
        zoom.aria === "true" &&
        zoom.title === "Zoom out: Already at the top" &&
        zoom.description === "Already at the top",
      detail: J(zoom),
    }),
  );
  const add = await page
    .locator(`${thumbSel(A.id)} button[aria-label="Add card"]`)
    .evaluate(btnState);
  await R.check(
    "D67b an enabled button: tooltip (data-chlorofil-tip) = label, no aria-disabled or aria-description",
    () => ({
      ok: !add.native && add.aria === null && add.title === "Add card" && add.description === null,
      detail: J(add),
    }),
  );
  await page
    .locator("main > header")
    .getByRole("button", { name: "Card actions", exact: true })
    .focus();
  await page.keyboard.press("Tab");
  const focusedLabel = await page.evaluate(() =>
    document.activeElement?.getAttribute("aria-label"),
  );
  await R.check("D67e the disabled Zoom out is a Tab stop (after Card actions)", () => ({
    ok: focusedLabel === "Zoom out",
    detail: J({ focusedLabel }),
  }));
  const groups = await page.getByRole("group", { name: "Card toolbar" }).count();
  await R.check(
    'D67f every card toolbar is a group named "Card toolbar" (title bar + 4 tiles)',
    () => ({ ok: groups === 5, detail: J({ groups }) }),
  );

  await page.locator('main > header button[aria-label="Card actions"]').click();
  await menu(page).first().waitFor({ state: "visible", timeout: 2000 });
  const items = await menu(page)
    .locator("[data-menu-item]")
    .evaluateAll((els) =>
      els.map((e) => ({
        name: e.dataset.label,
        disabled: e.getAttribute("aria-disabled"),
        description: e.getAttribute("aria-description"),
        title: e.getAttribute("title"),
      })),
    );
  const del = items.find((i) => i.name === "Delete");
  const enabled = items.filter((i) => i.disabled !== "true");
  await R.check(
    'D67c root card menu: Delete aria-disabled with reason "This card cannot be deleted" (tooltip and aria-description); enabled items carry none',
    () => ({
      ok:
        del?.disabled === "true" &&
        del.description === "This card cannot be deleted" &&
        del.title === "This card cannot be deleted" &&
        enabled.length > 0 &&
        enabled.every((i) => i.description === null && i.title === null),
      detail: J(items),
    }),
  );
  await page.keyboard.press("Escape");

  await openPanel(page);
  const pinnedRow = navPanel(page)
    .getByRole("tree", { name: "Pinned", exact: true })
    .getByRole("treeitem", { name: "A", exact: true });
  await pinnedRow.click({ button: "right" });
  await menu(page).first().waitFor({ state: "visible", timeout: 2000 });
  const pinItems = await menu(page)
    .locator("[data-menu-item]")
    .evaluateAll((els) =>
      els.map((e) => ({
        name: e.dataset.label,
        disabled: e.getAttribute("aria-disabled"),
        description: e.getAttribute("aria-description"),
      })),
    );
  const up = pinItems.find((i) => i.name === "Move up");
  const down = pinItems.find((i) => i.name === "Move down");
  await R.check(
    'D67d first pinned row: Move up disabled, reason "Already the first pin" (not the schema message); Move down enabled',
    () => ({
      ok:
        up?.disabled === "true" &&
        up.description === "Already the first pin" &&
        down?.disabled === null &&
        down.description === null,
      detail: J(pinItems),
    }),
  );
  await page.keyboard.press("Escape");
});

await browser.close();
consoleCheck(R, log, "console: no errors or pageerrors in any page");
R.finish();
