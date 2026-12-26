/**
 * Phase 2 — Theme: exit criteria of
 * plan phase 2, plus the scope items they imply (cross-tab, invalid / missing stored theme,
 * prefers-color-scheme ignored, idempotent tool).
 * IDs: C<n><letter> = plan criterion n; S* = scope checks.
 * No-flash: an init script records <html>'s class when the element is inserted, on every class
 * mutation (performance.now()), at DOMContentLoaded and in the first requestAnimationFrame; the
 * first-paint entry (Paint Timing) bounds "before first paint". The inline script in index.html
 * runs before <body> is parsed, so its removal must precede first paint and nothing may re-add
 * `dark` afterwards (React boot included).
 * Target: BASE_URL, the dev server started by setup.mjs (C4 needs the dev-only
 * window.__chlorofil.registry). Screenshots → test/e2e/out/p2-*.png.
 * Usage: npm run test:e2e -- theme-criteria   (env: ONLY=C1,C2,..., E2E_SHELL=<host>)
 */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  APP,
  appUrl,
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  DEVICE_KEY,
  frames,
  J,
  launch,
  OUT,
  settleStage,
  suiteShell,
  V3_KEY,
} from "./lib.mjs";
import { auditText, tokenPairs } from "./contrast.mjs";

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
const C1 = card("C1", [card("C1a")]),
  C2 = card("C2"),
  C3 = card("C3");
const A = card("A", [card("A1"), card("A2")]),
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
    ui: {
      focusId: "root",
      expandedRows: ["root", C.id],
      recent: [B.id],
      pinned: [A.id],
      theme: "dark",
      ...ui,
    },
  });

const host = await suiteShell();
const R = createReporter("theme-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
function recordTheme() {
  const log = [];
  window.__themeLog = log;
  const rec = (what) =>
    log.push({
      what,
      t: performance.now(),
      cls: document.documentElement?.getAttribute("class") ?? null,
    });
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "childList" && [...m.addedNodes].includes(document.documentElement))
        rec("html-inserted");
      if (m.type === "attributes" && m.target === document.documentElement) rec("class");
    }
  }).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["class"],
  });
  document.addEventListener("DOMContentLoaded", () => rec("dcl"));
  requestAnimationFrame(() => rec("raf1"));
  window.__themeEvents = [];
  document.addEventListener("chlorofil-theme-change", (e) => window.__themeEvents.push(e.detail));
}

let pageN = 0;
/** `seedJson`: undefined = seed(ui); null = empty storage; a string = stored as-is. */
async function open({
  ui = {},
  hash = "",
  viewport = { width: 1280, height: 800 },
  seedJson,
  colorScheme,
} = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    ...(colorScheme ? { colorScheme } : {}),
  });
  const value = seedJson === undefined ? seed(ui) : seedJson;
  await context.addInitScript(
    ({ key, value, origin }) => {
      if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
      if (value !== null) localStorage.setItem(key, value);
      localStorage.setItem("__pw_seeded__", "1");
    },
    { key: V3_KEY, value, origin: new URL(BASE_URL).origin },
  );
  await context.addInitScript(recordTheme);
  const newPage = async (h = hash) => {
    const page = await context.newPage();
    captureConsole(page, log, `[p${++pageN}] `);
    await page.goto(appUrl(h), { waitUntil: "load" });
    await settleStage(page);
    await frames(page, 2);
    return page;
  };
  const page = await newPage();
  return { context, page, newPage };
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
const look = (page) =>
  page.evaluate(
    ([t, b]) => {
      const tile = document.querySelector(t);
      const body = document.querySelector(b);
      return {
        dark: document.documentElement.classList.contains("dark"),
        tileBg: tile ? getComputedStyle(tile).backgroundColor : null,
        bodyBg: body ? getComputedStyle(body).backgroundColor : null,
      };
    },
    [thumbSel(A.id), STAGE_BODY],
  );
/**
 * The root's `color-scheme`, and a checkbox's `accentColor` against the `primary` token resolved
 * on a probe (plan decision 113, DS §2.10).
 */
const controls = (page) =>
  page.evaluate(() => {
    const box = Object.assign(document.createElement("input"), { type: "checkbox" });
    const probe = document.createElement("span");
    probe.style.color = "hsl(var(--primary))";
    document.body.append(box, probe);
    const out = {
      scheme: getComputedStyle(document.documentElement).colorScheme,
      accent: getComputedStyle(box).accentColor,
      primary: getComputedStyle(probe).color,
    };
    box.remove();
    probe.remove();
    return out;
  });
const DARK_LOOK = { tileBg: "rgb(30, 41, 59)", bodyBg: "rgb(15, 23, 42)" };
const LIGHT_LOOK = { tileBg: "rgb(255, 255, 255)", bodyBg: "rgb(241, 245, 249)" };
const isLook = (s, dark) =>
  s.dark === dark &&
  s.tileBg === (dark ? DARK_LOOK : LIGHT_LOOK).tileBg &&
  s.bodyBg === (dark ? DARK_LOOK : LIGHT_LOOK).bodyBg;

/**
 * The class history up to now, the first-paint time, and the verdict for `dark` expected or not.
 */
async function firstFrames(page, wantDark) {
  const { entries, fp } = await page.evaluate(() => ({
    entries: window.__themeLog,
    fp:
      performance.getEntriesByType("paint").find((p) => p.name === "first-paint")?.startTime ??
      null,
  }));
  const has = (e) => (e.cls ?? "").split(/\s+/).includes("dark");
  const raf1 = entries.find((e) => e.what === "raf1");
  const dcl = entries.find((e) => e.what === "dcl");
  const atPaint =
    fp === null ? raf1 : [...entries].filter((e) => e.t <= fp && e.cls !== null).at(-1);
  const afterPaint = entries.filter((e) => fp === null || e.t >= fp);
  const ok = wantDark
    ? entries.filter((e) => e.cls !== null).every(has)
    : !!raf1 &&
      !has(raf1) &&
      !!dcl &&
      !has(dcl) &&
      !!atPaint &&
      !has(atPaint) &&
      afterPaint.every((e) => !has(e));
  return {
    ok,
    detail: J({
      fp: fp && Math.round(fp),
      raf1: raf1?.cls,
      dcl: dcl?.cls,
      atPaint: atPaint?.cls,
      log: entries.map((e) => `${e.what}@${Math.round(e.t)}:${e.cls}`),
    }),
  };
}
const storedTheme = (page) =>
  page.evaluate((k) => {
    try {
      return JSON.parse(localStorage.getItem(k)).theme;
    } catch {
      return null;
    }
  }, DEVICE_KEY);
async function waitStored(page, mode, timeout = 4000) {
  try {
    await page.waitForFunction(
      ([k, m]) => {
        try {
          return JSON.parse(localStorage.getItem(k)).theme === m;
        } catch {
          return false;
        }
      },
      [DEVICE_KEY, mode],
      { timeout },
    );
  } catch {}
  return storedTheme(page);
}
async function waitClass(page, dark, timeout = 4000) {
  try {
    await page.waitForFunction(
      (d) => document.documentElement.classList.contains("dark") === d,
      dark,
      { timeout },
    );
  } catch {}
  await page.waitForTimeout(350);
  return look(page);
}
async function chooseTheme(page, label, opener) {
  await opener.click();
  await page
    .getByRole("menu", { name: "Workspace menu" })
    .waitFor({ state: "visible", timeout: 2000 });
  await page.getByRole("menuitemradio", { name: label, exact: true }).click();
  await frames(page, 2);
}
const wsButton = (page) => page.getByRole("button", { name: "Workspace menu", exact: true });

await block("C1", { seedJson: null }, async ({ page }) => {
  await R.check(
    "C1 fresh profile: <html> has `dark` from parse through boot (no light frame)",
    () => firstFrames(page, true),
  );
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await R.check("C1 reload (dark): `dark` in every recorded state, first frame included", () =>
    firstFrames(page, true),
  );
  await page.screenshot({ path: join(OUT, "fxth-fresh-dark.png") });
});
await block("C1", {}, async ({ page }) => {
  const k = await controls(page);
  await R.check(
    "C1 dark: <html> color-scheme `dark`, a checkbox's accent-color is the primary token",
    () => ({ ok: k.scheme === "dark" && k.accent === k.primary, detail: J(k) }),
  );
});

for (const layout of ["cards", "classic"]) {
  await block(
    "C2",
    { ui: layout === "classic" ? { shellLayout: "classic" } : {} },
    async ({ page }) => {
      const lay = await page
        .locator("[data-chlorofil-workspace]")
        .getAttribute("data-shell-layout");
      await chooseTheme(page, "Light", wsButton(page).first());
      const l = await waitClass(page, false);
      await R.check(
        `C2 [${lay}] [⋯] → Theme → Light: <html> loses \`dark\`, light tokens applied without reload`,
        () => ({ ok: lay === layout && isLook(l, false), detail: J(l) }),
      );
      const k = await controls(page);
      await R.check(
        `C2 [${lay}] light: <html> color-scheme \`light\`, checkbox accent-color = primary`,
        () => ({ ok: k.scheme === "light" && k.accent === k.primary, detail: J(k) }),
      );
      const events = await page.evaluate(() => window.__themeEvents);
      await R.check(`C2 [${lay}] one chlorofil-theme-change { mode: "light" }`, () => ({
        ok: J(events) === J([{ mode: "light" }]),
        detail: J(events),
      }));
      await R.check(`C2 [${lay}] ui.theme "light" persisted`, async () => ({
        ok: (await waitStored(page, "light")) === "light",
      }));
      await page.screenshot({ path: join(OUT, `p2-${layout}-light.png`) });
      await wsButton(page).first().click();
      const checked = await page
        .getByRole("menuitemradio")
        .evaluateAll((els) =>
          els.map((e) => `${e.dataset.label}:${e.getAttribute("aria-checked")}`),
        );
      await R.check(`C2 [${lay}] menu shows Theme as Dark / Light radios, Light checked`, () => ({
        ok: checked.includes("Dark:false") && checked.includes("Light:true"),
        detail: J(checked),
      }));
      await page.screenshot({ path: join(OUT, `p2-${layout}-light-menu.png`) });
      await page.keyboard.press("Escape");

      await page.reload({ waitUntil: "load" });
      await settleStage(page);
      await frames(page, 2);
      await R.check(
        `C2 [${lay}] reload: still light, no \`dark\` at DOMContentLoaded, first rAF or first paint, none added later`,
        () => firstFrames(page, false),
      );
      const r = await look(page);
      await R.check(`C2 [${lay}] reload: light look`, () => ({
        ok: isLook(r, false),
        detail: J(r),
      }));

      await chooseTheme(page, "Dark", wsButton(page).first());
      const d = await waitClass(page, true);
      await R.check(`C2 [${lay}] [⋯] → Theme → Dark: dark again, persisted`, async () => ({
        ok: isLook(d, true) && (await waitStored(page, "dark")) === "dark",
        detail: J(d),
      }));
    },
  );
}
await block("C2", { ui: { shellLayout: "classic" } }, async ({ page }) => {
  const bar = page.locator("header").first();
  const toLight = bar.getByRole("button", { name: "Switch to light theme", exact: true });
  const order = await bar
    .locator("button[aria-label]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  const iconLight = await toLight.locator("svg").getAttribute("class");
  await R.check(
    'C2 [classic] top bar: "Switch to light theme" (Sun) after Jump to card, before [⋯]',
    () => {
      const i = order.indexOf("Switch to light theme");
      return {
        ok:
          i > order.indexOf("Jump to card") &&
          i < order.indexOf("Workspace menu") &&
          /lucide-sun/.test(iconLight),
        detail: J({ order, iconLight }),
      };
    },
  );
  await toLight.click();
  const l = await waitClass(page, false);
  const toDark = bar.getByRole("button", { name: "Switch to dark theme", exact: true });
  const iconDark = await toDark.locator("svg").getAttribute("class");
  await R.check(
    'C2 [classic] top-bar button → light; it now reads "Switch to dark theme" (Moon); persisted',
    async () => ({
      ok:
        isLook(l, false) &&
        /lucide-moon/.test(iconDark) &&
        (await waitStored(page, "light")) === "light",
      detail: J({ l, iconDark }),
    }),
  );
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await R.check("C2 [classic] reload after top-bar toggle: light from the first frame", () =>
    firstFrames(page, false),
  );
  await page.getByRole("button", { name: "Switch to dark theme", exact: true }).click();
  const d = await waitClass(page, true);
  await R.check("C2 [classic] top-bar button → dark again", async () => ({
    ok: isLook(d, true) && (await waitStored(page, "dark")) === "dark",
    detail: J(d),
  }));
});
await block("C2", {}, async ({ page }) => {
  const n = await page.getByRole("button", { name: /^Switch to (light|dark) theme$/ }).count();
  await R.check(
    "C2 [cards] no top-bar theme button (the toggle is in the workspace menu only)",
    () => ({ ok: n === 0, detail: J({ n }) }),
  );
  await page.keyboard.press("Control+Backslash");
  const header = page
    .getByRole("navigation", { name: "Workspace" })
    .getByRole("button", { name: /^Workspace menu: / });
  await header.waitFor({ state: "visible", timeout: 2000 });
  await chooseTheme(page, "Light", header);
  const l = await waitClass(page, false);
  await R.check(
    "C2 [cards] the panel's workspace header opens the same menu; Theme → Light applies",
    () => ({ ok: isLook(l, false), detail: J(l) }),
  );
});

/* ------------------------------------------------------------------ C3: contrast */
const PAIRS_TEXT = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["muted-foreground", "card"],
  ["muted-foreground", "background"],
  ["muted-foreground", "popover"],
  ["accent-foreground", "accent"],
  ["secondary-foreground", "secondary"],
  ["primary-foreground", "primary"],
  ["primary", "card"],
  ["primary", "background"],
  ["primary", "accent"],
  ["destructive", "card"],
  ["destructive-foreground", "destructive"],
  ["chlorofil-success", "card"],
  ["chlorofil-warning", "card"],
  ["chlorofil-info", "card"],
].map(([a, b]) => [a, b, 4.5]);
const PAIRS_UI = [
  ["ring", "card"],
  ["ring", "background"],
  ["ring", "popover"],
  ["ring", "accent"],
  ["ring", "chlorofil-desktop"],
  ["muted-foreground", "accent"],
].map(([a, b]) => [a, b, 3]);
const STATES = [
  ["root", {}, "", null],
  ["focus C1", { focusId: C1.id }, `#/c/${C1.id}`, null],
  [
    "panel open",
    { focusId: C1.id },
    `#/c/${C1.id}`,
    async (p) => {
      await p.keyboard.press("Control+Backslash");
    },
  ],
  ["classic", { shellLayout: "classic", focusId: C1.id }, `#/c/${C1.id}`, null],
  [
    "tile toolbar revealed",
    {},
    "",
    async (p) => {
      await p.locator(thumbSel(C.id)).hover({ position: { x: 140, y: 200 } });
    },
  ],
  [
    "card menu",
    {},
    "",
    async (p) => {
      await p.locator(`${thumbSel(C.id)} button[aria-label="Card actions"]`).click();
    },
  ],
  [
    "workspace menu",
    {},
    "",
    async (p) => {
      await wsButton(p).first().click();
    },
  ],
  [
    "switcher",
    {},
    "",
    async (p) => {
      await p.keyboard.press("Control+k");
      await p.keyboard.type("C");
    },
  ],
  [
    "delete dialog",
    {},
    "",
    async (p) => {
      await p.locator(`${thumbSel(C.id)} button[aria-label="Card actions"]`).click();
      await p.getByRole("menuitem", { name: /Delete/ }).click();
    },
  ],
];
if (want("C3")) {
  for (const mode of ["dark", "light"]) {
    const tokens = [];
    const rendered = [];
    for (const [name, ui, hash, act] of STATES) {
      await block("C3", { ui: { ...ui, theme: mode }, hash }, async ({ page }) => {
        if (name === "root") tokens.push(...(await tokenPairs(page, [...PAIRS_TEXT, ...PAIRS_UI])));
        await act?.(page);
        await page.waitForTimeout(250);
        await frames(page, 2);
        for (const r of [...(await auditText(page)), ...(await auditText(page, true))])
          rendered.push({ state: name, ...r });
        if (name !== "root")
          await page.screenshot({
            path: join(OUT, `fxth-contrast-${mode}-${name.replace(/\s+/g, "-")}.png`),
          });
      });
    }
    const low = tokens.filter((t) => t.ratio < t.need);
    R.info(
      `C3 [${mode}] token pairs: ${tokens.map((t) => `${t.fg}/${t.bg} ${t.ratio}`).join(", ")}`,
    );
    await R.check(
      `C3 [${mode}] token pairs: text ≥ 4.5 (body, muted, primary-button, crumb = primary on card, destructive, tones on --card), ring and icons ≥ 3 (${tokens.length} pairs)`,
      () => ({
        ok: tokens.length === PAIRS_TEXT.length + PAIRS_UI.length && low.length === 0,
        detail: J(low),
      }),
    );
    const failing = rendered.filter((r) => !r.disabled && !r.onDemand && r.ratio < r.need);
    const revealed = rendered.filter(
      (r) =>
        r.state === "tile toolbar revealed" &&
        r.tag === "svg" &&
        /Card actions|Open/.test(r.text) &&
        !r.onDemand,
    );
    const min = (pred) => Math.min(...rendered.filter(pred).map((r) => r.ratio));
    const badges = rendered.filter((r) => r.number && /^\d+(\.\d+)*$/.test(r.text));
    const crumb = rendered.filter(
      (r) => /text-primary/.test(r.cls) && r.tag === "span" && r.px === 11,
    );
    R.info(
      `C3 [${mode}] rendered minima: number badges ${min((r) => badges.includes(r))}, current crumb ${min((r) => crumb.includes(r))}, text ${min((r) => !r.disabled && r.tag !== "svg")}, icons ${min((r) => !r.disabled && r.tag === "svg")}`,
    );
    await R.check(
      `C3 [${mode}] every rendered text run ≥ 4.5:1 (≥ 3 at large size) and every icon ≥ 3:1 in ${STATES.length} states (disabled controls exempt; the on-demand tile toolbar measured revealed: ${revealed.length} icons; ${rendered.length} runs, ${badges.length} number badges, ${crumb.length} current crumbs)`,
      () => ({
        ok:
          rendered.length > 100 &&
          badges.length > 0 &&
          crumb.length > 0 &&
          revealed.length > 0 &&
          failing.length === 0,
        detail: J(
          failing
            .slice(0, 6)
            .map((f) => `${f.state} "${f.text}" ${f.ratio} fg${f.fg} bg${f.bg} ${f.cls}`),
        ),
      }),
    );
  }
}

/* ------------------------------------------------------------------ C3 extras */
const colourOf = (loc, prop = "color") =>
  loc.evaluate((el, prop) => getComputedStyle(el)[prop], prop);
const tokenRgb = (page, name) =>
  page.evaluate((n) => {
    const el = document.createElement("div");
    el.style.color = `hsl(var(--${n}))`;
    document.body.append(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  }, name);
for (const mode of ["dark", "light"]) {
  await block(
    "C3",
    { ui: { theme: mode, focusId: C.id }, hash: `#/c/${C.id}` },
    async ({ page }) => {
      await page.keyboard.press("Control+k");
      await page.keyboard.type("C");
      await frames(page, 2);
      const opts = page.getByRole("option");
      const n = await opts.count();
      let idx = -1;
      for (let i = 0; i < n; i++)
        if ((await opts.nth(i).getAttribute("aria-label"))?.endsWith(", current")) idx = i;
      await opts.nth(idx).hover();
      await page.waitForTimeout(250);
      const selected = await opts.nth(idx).getAttribute("aria-selected");
      const runs = (await auditText(page)).filter((r) => r.text === "Current");
      await page.screenshot({ path: join(OUT, `p2-${mode}-current-pill.png`) });
      await R.check(
        `C3 [${mode}] switcher "Current" pill on the active (bg-accent) row ≥ 4.5:1`,
        () => ({
          ok: selected === "true" && runs.length === 1 && runs[0].ratio >= 4.5,
          detail: J({ selected, runs }),
        }),
      );
    },
  );
  await block(
    "C3",
    { ui: { theme: mode, focusId: A.id }, hash: `#/c/${A.id}` },
    async ({ page }) => {
      const badge = page.locator("main header [data-card-number]").first();
      const bg = await colourOf(badge, "backgroundColor");
      const muted = await tokenRgb(page, "muted");
      const mutedArr = muted.match(/\d+/g).map(Number);
      const run = (await auditText(page)).find(
        (r) => r.text === "1" && r.tag === "span" && J(r.bg) === J(mutedArr),
      );
      await R.check(
        `C3 [${mode}] default number badge filled with --muted (${muted}), text ≥ 4.5:1 on it`,
        () => ({
          ok: bg === muted && !!run && run.ratio >= 4.5,
          detail: J({ bg, run }),
        }),
      );
      await wsButton(page).first().click();
      const item = page.getByRole("menuitem", { name: /navigation panel$/ });
      const shortcut = item.locator('span[aria-hidden="true"]', { hasText: /\S/ });
      const rest = await colourOf(shortcut);
      await item.hover();
      await page.waitForTimeout(250);
      const hover = await colourOf(shortcut);
      const fg = await tokenRgb(page, "accent-foreground");
      const cls = await shortcut.getAttribute("class");
      const focused = await item.evaluate((el) => el === document.activeElement);
      await R.check(
        `C3 [${mode}] enabled menu item (not focused): shortcut hint muted at rest, accent-foreground on hover (the hover focuses the item, spec 05-shell §3.2)`,
        () => ({
          ok: hover === fg && rest !== fg && focused && /group-focus:/.test(cls),
          detail: J({ rest, hover, fg, focused, cls }),
        }),
      );
    },
  );
}
await block("C4", {}, async ({ page }) => {
  const run = (args, caller = "assistant") =>
    page.evaluate(
      async ([args, caller]) => {
        const before = window.__themeEvents.length;
        const r = await window.__chlorofil.registry.callTool("ui.theme.set", args, caller);
        await new Promise((res) => requestAnimationFrame(() => res()));
        return {
          isError: !!r.isError,
          content: r.structuredContent ?? r.content?.[0]?.text,
          events: window.__themeEvents.slice(before),
          dark: document.documentElement.classList.contains("dark"),
        };
      },
      [args, caller],
    );
  const r1 = await run({ mode: "light" });
  await R.check(
    'C4 callTool("ui.theme.set", { mode: "light" }, "assistant") switches to light and fires chlorofil-theme-change once',
    () => ({
      ok: !r1.isError && !r1.dark && J(r1.events) === J([{ mode: "light" }]),
      detail: J(r1),
    }),
  );
  const l = await waitClass(page, false);
  await R.check("C4 the light tokens apply (thumbnail white, stage body slate-100)", () => ({
    ok: isLook(l, false),
    detail: J(l),
  }));
  const r2 = await run({ mode: "light" });
  await R.check("C4 same mode again: success, no event, still light (idempotent)", () => ({
    ok: !r2.isError && r2.events.length === 0 && !r2.dark,
    detail: J(r2),
  }));
  const r3 = await run({ mode: "sepia" });
  const r4 = await run({ mode: "dark" }, "iframe");
  await R.check(
    "C4 invalid mode → isError; caller iframe (not exposed) → isError; neither changes the theme",
    () => ({
      ok: r3.isError && r4.isError && r3.events.length === 0 && r4.events.length === 0 && !r4.dark,
      detail: J({ r3, r4 }),
    }),
  );
  const desc = await page.evaluate(() =>
    window.__chlorofil.registry.listTools("assistant").find((t) => t.name === "ui.theme.set"),
  );
  await R.check(
    "C4 listed for the assistant: idempotent, not read-only, _meta action setTheme, client-only",
    () => ({
      ok:
        desc?.annotations?.idempotentHint === true &&
        desc.annotations.readOnlyHint === false &&
        desc._meta?.["chlorofil/action"] === "setTheme" &&
        desc._meta?.["chlorofil/clientOnly"] === true,
      detail: J(desc),
    }),
  );
  const r5 = await run({ mode: "dark" }, "ui");
  await R.check("C4 caller ui → dark, one event", () => ({
    ok: !r5.isError && r5.dark && J(r5.events) === J([{ mode: "dark" }]),
    detail: J(r5),
  }));
});

{
  const sh = (cmd) => spawnSync("bash", ["-c", cmd], { cwd: APP, encoding: "utf8" });
  const names = (sel) =>
    sh(`sed -n '/${sel} {/,/}/p' src/index.css | grep -oE -- '--[a-z-]+:' | sort`).stdout.trim();
  await R.check(
    "C5 no tokens added: :root and .dark declare the same names, the spec 05-shell §8 set (20 + 4 chlorofil-*, --radius in :root only)",
    () => {
      const root = names(":root").split("\n");
      const dark = names("\\.dark").split("\n");
      return {
        ok:
          root.length === 24 &&
          dark.length === 23 &&
          J(root.filter((n) => n !== "--radius:")) === J(dark),
        detail: J({ root: root.length, dark: dark.length }),
      };
    },
  );
}

await block("S1", { seedJson: null, colorScheme: "light" }, async ({ page }) => {
  const s = await look(page);
  const media = await page.evaluate(() => matchMedia("(prefers-color-scheme: light)").matches);
  await R.check(
    "S1 prefers-color-scheme: light, fresh profile → still dark (not followed)",
    () => ({ ok: media && s.dark && s.bodyBg === DARK_LOOK.bodyBg, detail: J({ media, s }) }),
  );
});
await block("S1", { ui: { theme: "light" }, colorScheme: "dark" }, async ({ page }) => {
  const s = await look(page);
  await R.check("S1 prefers-color-scheme: dark, stored light → light", () => ({
    ok: isLook(s, false),
    detail: J(s),
  }));
});
for (const [label, seedJson] of [
  ["unparsable JSON", "{not json"],
  ['ui.theme "sepia" (invalid workspace, app starts fresh)', seed({ theme: "sepia" })],
  ["no ui", JSON.stringify({ tree: TREE })],
]) {
  await block("S2", { seedJson }, async ({ page }) => {
    await R.check(`S2 stored ${label} → dark from the first frame`, () => firstFrames(page, true));
  });
}
await block("S3", {}, async ({ page, newPage }) => {
  const other = await newPage(`#/c/${C1.id}`);
  const otherFocus = await other.locator("main").getAttribute("data-chlorofil-card");
  await chooseTheme(page, "Light", wsButton(page).first());
  await waitStored(page, "light");
  const o = await waitClass(other, false, 5000);
  const events = await other.evaluate(() => window.__themeEvents);
  const focusAfter = await other.locator("main").getAttribute("data-chlorofil-card");
  await R.check(
    "S3 cross-tab: the other tab follows to light (class, stage body slate-100), fires one theme-change, keeps its own focus",
    () => ({
      ok:
        !o.dark &&
        o.bodyBg === LIGHT_LOOK.bodyBg &&
        J(events) === J([{ mode: "light" }]) &&
        otherFocus === C1.id &&
        focusAfter === C1.id,
      detail: J({ o, events, otherFocus, focusAfter }),
    }),
  );
  await other.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
  await other.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await waitStored(other, "dark");
  const p = await waitClass(page, true, 5000);
  await R.check("S3 cross-tab, the other way: first tab follows back to dark", () => ({
    ok: isLook(p, true),
    detail: J(p),
  }));
});

if (host.id === "react") {
  await block("S4", {}, async ({ page, newPage }) => {
    const other = await newPage();
    const heading = "main h1";
    await page.locator(heading + " button").click();
    const input = page.locator(heading + " input");
    await input.fill("Local draft");
    await other.locator(heading + " button").click();
    const remote = other.locator(heading + " input");
    await remote.fill("Remote title");
    await remote.press("Enter");
    await page.getByText("Remote title", { exact: true }).first().waitFor();
    R.record(
      "S4 cross-tab rename preserves a typed title",
      (await input.inputValue()) === "Local draft",
    );
    for (const key of ["Enter", "Escape"]) {
      await input.dispatchEvent("keydown", { key, isComposing: true });
      R.record("S4 composing " + key + " keeps editing", await input.isVisible());
    }
    await input.press("Escape");
    R.record(
      "S4 cancelling shows the latest remote title",
      (await page.locator(heading).innerText()) === "Remote title",
    );
  });
}

await browser.close();
consoleCheck(R, log, "console: no errors or pageerrors in any page");
R.finish();
