/**
 * Phase 14c — UI refresh, polish tier. Exit criteria of
 * plan phase 14c, in each shell (`react` at `/`, `wc` at test/e2e/fixtures/host/elements.html): C1
 * number badges in the UI sans with tabular figures, the full-view number a subtle chip before the
 * title; C2 the font token hook (`--chlorofil-font-sans` / `--chlorofil-font-mono`); C3 the focus
 * ring with offset on tiles, icon buttons and calendar items; C4 the receding navigation panel; C5
 * the `system` theme (follows an emulated `prefers-color-scheme` change without reload, no flash at
 * boot); C6 the container-query icon grid (a wide tile shows six columns). C7 icon captions two
 * lines in two rows, never a hyphen before the ellipsis; C8 the rollup count at the bar's right end
 * at rest; C9 Escape, the breadcrumb and the quick switcher zoom through the view transition
 * (fallback keyframes without it, none under reduced motion); C10b the tool confirmation dialog
 * returns focus to its opener (the Settings dialog's is top-layer-criteria C3); C11 breadcrumb forward trail and
 * ?chrome=-crumbTrail (decision 186): C11a zoom out keeps visited cards dimmed after current, C11b
 * trail crumb focus preserves deeper trail, C11c focus off path resets trail, C11d
 * ?chrome=-crumbTrail disables forward trail; C12 a toast's Undo stays clickable over an open modal
 * dialog (decision 196); C13 a pasted card URL, Back and Forward zoom like in-app navigation
 * (decision 205).
 *
 * Runs on the dev server. Tool calls go through the page's registry (`window.__chlorofil.registry`,
 * or the element's `commands`). The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else
 * `react` and `wc`.
 * Usage: npm run test:e2e -- ui-polish-criteria   (env: ONLY=react,wc,react-system,react-no-trail,
 * ..., DEBUG=1, E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
  cardHash,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  sleep,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("ui-polish-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const LONG_TITLES = [
  "Website relaunch",
  "Brand guidelines",
  "Idea: prototype onboarding",
  "Idea: onboarding experiments",
  "Idea: conversation design",
];

const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__fxup`): either shell's registry, queries through shadow roots, the
 * deep active element, token colours, a recorder of view transitions and of the theme-change
 * events.
 */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  const all = (selector, root = document) => {
    const out = [...root.querySelectorAll(selector)];
    for (const el of root.querySelectorAll("*")) {
      if (el.shadowRoot) out.push(...all(selector, el.shadowRoot));
    }
    return out;
  };
  const active = () => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  /** The computed colour of `hsl(var(--name) / alpha)` on a probe in the document. */
  const token = (name, alpha = 1) => {
    const probe = document.createElement("span");
    probe.style.color = `hsl(var(--${name}) / ${alpha})`;
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  };
  const vt = { calls: 0, pseudo: [] };
  const record = (owner) => {
    const animations =
      owner instanceof Element ? owner.getAnimations({ subtree: true }) : document.getAnimations();
    vt.pseudo.push(...animations.map((a) => a.effect?.pseudoElement).filter(Boolean));
  };
  for (const proto of [Document.prototype, Element.prototype]) {
    const start = proto.startViewTransition;
    if (typeof start !== "function") continue;
    proto.startViewTransition = function (...args) {
      vt.calls += 1;
      const t = start.apply(this, args);
      t.ready.then(() => setTimeout(() => record(this), 0)).catch((e) => (vt.error = String(e)));
      return t;
    };
  }
  const themes = [];
  window.addEventListener("chlorofil-theme-change", (e) => themes.push(e.detail?.mode), true);
  const boot = {};
  document.addEventListener("readystatechange", () => {
    if (document.readyState === "interactive") {
      boot.dark = document.documentElement.classList.contains("dark");
    }
  });
  window.__fxup = { registry, all, active, token, vt, themes, boot };
};

/** Removes `startViewTransition` (document and element), the fallback case. */
const NO_VIEW_TRANSITIONS = () => {
  delete Document.prototype.startViewTransition;
  delete Element.prototype.startViewTransition;
};

const call = registryCall({ registry: "window.__fxup.registry()" });

async function create(page, parentId, type, extra = {}) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.data.id;
}

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await until(async () => (await stageOf(page)) === id);
  await frames(page, 3);
}

/**
 * Registers, through the dev server's modules, the Phase 13b fixture types (dated items for the
 * calendar) and `fxup-wide`: a `wide` tile whose thumbnail is the shell's child icons.
 */
const registerFixtures = (page) =>
  page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const { P13B_TYPES } = await import("/test/e2e/fixtures/layouts/types.ts");
    for (const def of P13B_TYPES) if (!core.getCardType(def.type)) core.registerCardType(def);
    if (core.getCardType("fxup-wide")) return;
    const text = {
      mount(c) {
        c.textContent = "wide";
        return { update() {}, unmount: () => c.replaceChildren() };
      },
    };
    core.registerCardType({
      type: "fxup-wide",
      label: "Wide",
      icon: { name: "folder" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
      acceptsChildren: "any",
      thumbnailSize: "wide",
      summarize: () => ({}),
      views: {
        thumbnail: {
          mount(c, ctx) {
            const icons = ctx.mountChildIcons(c);
            return { update() {}, unmount: () => icons.unmount() };
          },
        },
        full: text,
      },
    });
  });

let pageN = 0;

/** A fresh context on `kind` with empty storage and the fixtures; `init` adds init scripts. */
async function openShell(kind, extra = {}) {
  const { init = [], query, ...contextOptions } = extra;
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    ...contextOptions,
  });
  await context.addInitScript(() => {
    if (window.name === "__fxup_cleared__") return;
    localStorage.clear();
    window.name = "__fxup_cleared__";
  });
  for (const script of init) await context.addInitScript(script);
  await context.addInitScript(PAGE_HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}${++pageN}] `);
  const base = `${BASE_URL}${hostPage(kind)}`;
  const url = query ? `${base}${base.includes("?") ? "&" : "?"}${query.replace(/^\?/, "")}` : base;
  await page.goto(url, { waitUntil: "load" });
  await ready(page);
  await registerFixtures(page);
  await frames(page, 2);
  return { context, page };
}

/** Waits for the shell's registry and stage. */
async function ready(page) {
  await page.waitForFunction(() => !!window.__fxup?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
}

/** `YYYY-MM-DD` of the page's local today. */
const pageToday = (page) =>
  page.evaluate(() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });

/**
 * Root's children: "Folder" (F, five containers with long titles: two rows of icons), "Wide" (W, a
 * `wide` tile with fourteen containers) and "Plan" (C, a calendar with one item due today).
 */
async function seed(page) {
  const F = await create(page, "root", "container", { title: "Folder" });
  const kids = [];
  for (const title of LONG_TITLES) kids.push(await create(page, F, "container", { title }));
  const W = await create(page, "root", "fxup-wide", { title: "Wide" });
  for (let i = 1; i <= 14; i++) await create(page, W, "container", { title: `W${i}` });
  const today = await pageToday(page);
  const C = await create(page, "root", "container", {
    title: "Plan",
    data: { layout: "calendar", layoutOptions: { date: { fact: "due" } } },
  });
  const item = await create(page, C, "fxls-item", {
    title: "Due item",
    data: { status: "todo", due: today, points: 0 },
  });
  return { F, kids, W, C, item };
}

/** Parks the pointer on the stage's empty lower part, away from the left edge. */
const park = (page) => page.mouse.move(700, 885);

const tileSel = (id) => `article[data-chlorofil-card="${id}"]`;

/** Whether a computed `font-family` leads with `first`. */
const leads = (family, first) => (family ?? "").replace(/"/g, "").startsWith(first);

/** C1: the tile's number, its rollup count and the full title bar's number chip. */
async function numbersCheck(tag, page, t) {
  await focus(page, "root");
  const tile = await page.evaluate((sel) => {
    const el = window.__fxup.all(sel)[0];
    const number = el?.querySelector(":scope > header [data-card-number]");
    const count = el?.querySelector(":scope > header [data-tile-count]");
    if (!number || !count) return null;
    const n = getComputedStyle(number);
    return {
      text: number.textContent,
      family: n.fontFamily,
      numeric: n.fontVariantNumeric,
      countNumeric: getComputedStyle(count).fontVariantNumeric,
    };
  }, tileSel(t.F));
  await focus(page, t.F);
  const chip = await page.evaluate(() => {
    const header = window.__fxup.all("main[data-chlorofil-card] > header, main header")[0];
    const number = header?.querySelector("[data-card-number]");
    const h1 = header?.querySelector("h1");
    if (!number || !h1) return null;
    const s = getComputedStyle(number);
    return {
      text: number.textContent,
      family: s.fontFamily,
      numeric: s.fontVariantNumeric,
      bg: s.backgroundColor,
      color: s.color,
      border: s.borderTopWidth,
      before: !!(number.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING),
      muted: window.__fxup.token("muted"),
      fg: window.__fxup.token("foreground"),
    };
  });
  R.record(
    `${tag} C1 number badges: the tile number and rollup count in the UI sans with tabular figures; the full-view number a subtle chip (muted, no border, sans, tabular) before the title`,
    !!tile &&
      tile.text === "1" &&
      leads(tile.family, "ui-sans-serif") &&
      tile.numeric === "tabular-nums" &&
      tile.countNumeric === "tabular-nums" &&
      !!chip &&
      chip.text === "1" &&
      leads(chip.family, "ui-sans-serif") &&
      chip.numeric === "tabular-nums" &&
      chip.bg === chip.muted &&
      chip.color === chip.fg &&
      chip.border === "0px" &&
      chip.before,
    J({ tile, chip }),
  );
}

/**
 * C2: the font token hook (the mono stack read from a `font-mono` probe in the root's Settings
 * dialog, which is closed again).
 */
async function fontAndSheetCheck(tag, page, t) {
  await focus(page, "root");
  const titleFont = () =>
    page.evaluate(
      (sel) =>
        getComputedStyle(window.__fxup.all(`${sel} header [data-tile-title] button`)[0]).fontFamily,
      tileSel(t.F),
    );
  const before = await titleFont();
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--chlorofil-font-sans", "Georgia"),
  );
  const after = await titleFont();
  await page.evaluate(() => document.documentElement.style.removeProperty("--chlorofil-font-sans"));
  await call(page, "ui.settings.open", { cardId: "root" });
  const capFont = () =>
    page.evaluate(() => {
      const dialog = window.__fxup.all("dialog[open]")[0];
      if (!dialog) return null;
      let cap = dialog.querySelector("[data-fxup-mono]");
      if (!cap) {
        cap = document.createElement("span");
        cap.className = "font-mono";
        cap.setAttribute("data-fxup-mono", "");
        dialog.append(cap);
      }
      return getComputedStyle(cap).fontFamily;
    });
  const monoBefore = await until(capFont);
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--chlorofil-font-mono", "Courier New"),
  );
  const monoAfter = await capFont();
  await page.evaluate(() => document.documentElement.style.removeProperty("--chlorofil-font-mono"));
  R.record(
    `${tag} C2 font token hook: unset, the sans and mono stacks lead with ui-sans-serif / ui-monospace; --chlorofil-font-sans and --chlorofil-font-mono on <html> replace them`,
    leads(before, "ui-sans-serif") &&
      leads(after, "Georgia") &&
      leads(monoBefore, "ui-monospace") &&
      leads(monoAfter, "Courier New"),
    J({ before, after, monoBefore, monoAfter }),
  );
  await page.keyboard.press("Escape");
  await until(() => page.evaluate(() => window.__fxup.all("dialog[open]").length === 0));
}

/**
 * C10b: the registry's confirmation dialog (an assistant's delete) returns focus to the button
 * that held it when the dialog opened (not the shadow host); declining deletes nothing.
 */
async function confirmCheck(tag, page, t) {
  await focus(page, "root");
  const opener = page.locator("main header").getByRole("button", { name: "Card actions" }).first();
  await opener.focus();
  await page.evaluate(
    (id) =>
      void window.__fxup.registry().callTool("workspace.card.delete", { cardId: id }, "assistant"),
    t.kids[4],
  );
  const shown = await until(() =>
    page.evaluate(() => {
      const d = window.__fxup.all("dialog[open]")[0];
      return d ? d.contains(window.__fxup.active()) : null;
    }),
  );
  await page.keyboard.press("Escape");
  const back = await until(() =>
    page.evaluate(() =>
      window.__fxup.all("dialog[open]").length === 0
        ? (window.__fxup.active()?.getAttribute("aria-label") ?? "none")
        : null,
    ),
  );
  const kept = await call(page, "workspace.card.get", { cardId: t.kids[4] });
  R.record(
    `${tag} C10b the tool confirmation dialog (an assistant's delete) takes focus, and Escape declines it and returns focus to the button that held it`,
    shown === true && back === "Card actions" && !kept.isError,
    J({ shown, back, kept: !kept.isError }),
  );
}

/**
 * C12 (decision 196): with an Undo toast showing (a UI trash), the root's Settings opens as a
 * modal dialog keeping its own focus; the toast's Undo takes a real click and brings the card back;
 * once the dialog closes the stack is out of it and still shown.
 */
async function toastOverModalCheck(tag, page, t) {
  await focus(page, "root");
  await create(page, "root", "trash");
  const trashed = await call(page, "workspace.card.trash", { cardId: t.kids[3] });
  const undo = page.locator("[data-chlorofil-toast] [data-toast-action]").last();
  await undo.waitFor({ timeout: 4000 }).catch(() => {});
  await call(page, "ui.settings.open", { cardId: "root" });
  const focused = await until(() =>
    page.evaluate(() => {
      const d = window.__fxup.all("dialog[open]")[0];
      const a = window.__fxup.active();
      return d
        ? { inDialog: d.contains(a), onToast: !!a?.closest("[data-chlorofil-toast]") }
        : null;
    }),
  );
  let clicked = true;
  await undo.click({ timeout: 3000 }).catch(() => (clicked = false));
  const listed = async () =>
    ((await call(page, "workspace.card.list", { parentId: t.F })).data?.cards ?? []).map(
      (c) => c.meta.id,
    );
  const back = await until(async () => (await listed()).includes(t.kids[3]));
  const open = await page.evaluate(() => window.__fxup.all("dialog[open]").length);
  const activeAfterUndo = await page.evaluate(() => {
    const a = window.__fxup.active();
    return a ? `${a.tagName}${a.closest("dialog") ? " in dialog" : ""}` : null;
  });
  await page.keyboard.press("Escape");
  const after = await until(() =>
    page.evaluate(() => {
      if (window.__fxup.all("dialog[open]").length > 0) return null;
      const stack = window.__fxup.all("[data-toast-stack]")[0];
      return stack
        ? { inDialog: !!stack.closest("dialog"), shown: stack.matches(":popover-open") }
        : null;
    }),
  );
  R.record(
    `${tag} C12 over an open modal dialog (the root's Settings) a toast's Undo takes a real click and undoes the trash; the dialog keeps focus (also after the click) and stays open; after it closes the stack is shown outside it`,
    !trashed.isError &&
      focused?.inDialog === true &&
      focused.onToast === false &&
      clicked &&
      back === true &&
      open === 1 &&
      / in dialog$/.test(activeAfterUndo ?? "") &&
      after?.inDialog === false &&
      after.shown === true,
    J({ trashed: !trashed.isError, focused, clicked, back, open, activeAfterUndo, after }),
  );
}

/** The ring of the focused element: its box shadow and ring offset width. */
const ringOf = (page) =>
  page.evaluate(() => {
    const el = window.__fxup.active();
    if (!el) return null;
    const s = getComputedStyle(el);
    return {
      tag: el.tagName,
      card: el.getAttribute("data-chlorofil-card"),
      shadow: s.boxShadow,
      offset: s.getPropertyValue("--tw-ring-offset-width").trim(),
    };
  });

/** Two box shadows, the ring 2px wide 2px off the edge (spread 2px, then 4px). */
const offsetRing = (r) =>
  !!r && r.offset === "2px" && /0px 0px 0px 2px/.test(r.shadow) && /0px 0px 0px 4px/.test(r.shadow);

/** C3: keyboard focus on a tile, an icon's Open button and a calendar item. */
async function focusRingCheck(tag, page, t) {
  await focus(page, "root");
  await park(page);
  await page.keyboard.press("Shift");
  await page.evaluate((sel) => window.__fxup.all(sel)[0]?.focus(), tileSel(t.F));
  await sleep(300);
  const tileRing = await ringOf(page);
  await page.evaluate(
    ([sel, id]) =>
      window.__fxup
        .all(`${sel} button[data-chlorofil-card="${id}"]`)
        .find((b) => b.querySelector('[data-size="icon"]'))
        ?.focus(),
    [tileSel(t.F), t.kids[0]],
  );
  await sleep(300);
  const iconRing = await ringOf(page);
  await focus(page, t.C);
  await park(page);
  const item = await until(() =>
    page.evaluate((id) => {
      const el = window.__fxup
        .all(`[data-layout-calendar] [data-chlorofil-card="${id}"]`)
        .find((e) => e.tagName === "BUTTON");
      el?.focus();
      return el ? true : null;
    }, t.item),
  );
  await sleep(300);
  const itemRing = item ? await ringOf(page) : null;
  R.record(
    `${tag} C3 focus ring with offset (2px ring 2px outside the edge) on a tile, an icon's Open button and a calendar item`,
    offsetRing(tileRing) &&
      tileRing.card === t.F &&
      offsetRing(iconRing) &&
      iconRing.tag === "BUTTON" &&
      offsetRing(itemRing),
    J({ tileRing, iconRing, itemRing }),
  );
}

/** C4: the receding panel docked in `classic`, the card docked in `cards`, and the overlay. */
async function panelCheck(tag, page, t) {
  await focus(page, t.F);
  await call(page, "ui.layout.set", { layout: "classic" });
  const docked = await until(() =>
    page.evaluate((current) => {
      const frame = window.__fxup.all('[data-panel-mode="docked"]')[0];
      if (!frame || frame.hidden) return null;
      const rows = window.__fxup.all('[role="treeitem"]');
      const rest = rows.find((r) => r.getAttribute("aria-current") !== "page");
      const cur = rows.find((r) => r.getAttribute("data-tree-id") === current);
      if (!rest || !cur) return null;
      return {
        bg: getComputedStyle(frame).backgroundColor,
        want: window.__fxup.token("muted", 0.4),
        rest: getComputedStyle(rest).color,
        restWant: window.__fxup.token("foreground", 0.65),
        current: getComputedStyle(cur).color,
        primary: window.__fxup.token("primary"),
        restId: rest.getAttribute("data-tree-id"),
      };
    }, t.F),
  );
  let hover = null;
  if (docked) {
    const row = page.locator(`[role="treeitem"][data-tree-id="${docked.restId}"]`).first();
    await row.hover();
    await sleep(250);
    hover = await row.evaluate((r) => getComputedStyle(r).color);
  }
  const accentFg = await page.evaluate(() => window.__fxup.token("accent-foreground"));
  await call(page, "ui.layout.set", { layout: "cards" });
  await frames(page, 3);
  await call(page, "ui.panel.toggle", { open: true });
  const surface = (mode, token) =>
    until(() =>
      page.evaluate(
        ([m, t]) => {
          const frame = window.__fxup.all(`[data-panel-mode="${m}"]`)[0];
          if (!frame || frame.hidden) return null;
          return { bg: getComputedStyle(frame).backgroundColor, want: window.__fxup.token(t) };
        },
        [mode, token],
      ),
    );
  const card = await surface("docked", "card");
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 900, height: viewport.height });
  const overlay = await surface("overlay", "popover");
  await call(page, "ui.panel.toggle", { open: false });
  await page.setViewportSize(viewport);
  await frames(page, 3);
  R.record(
    `${tag} C4 the navigation panel recedes: docked in classic on muted at 40%, rows dimmed (foreground at 65%) until hover (accent-foreground) or current (primary); docked in cards on card (decision 223); the overlay (below 1024px) on popover`,
    !!docked &&
      docked.bg === docked.want &&
      docked.rest === docked.restWant &&
      docked.current === docked.primary &&
      hover === accentFg &&
      !!card &&
      card.bg === card.want &&
      !!overlay &&
      overlay.bg === overlay.want,
    J({ docked, hover, accentFg, card, overlay }),
  );
}

/** C6 and C7: the wide tile's icon grid, and the captions in F's two rows. */
async function iconGridCheck(tag, page, t) {
  await focus(page, "root");
  await park(page);
  await sleep(400);
  const grid = (id) =>
    page.evaluate((sel) => {
      const tile = window.__fxup.all(sel)[0];
      const icons = tile
        ? [...tile.querySelectorAll("button[data-chlorofil-card]")].filter((b) =>
            b.querySelector('[data-size="icon"]'),
          )
        : [];
      const cells = icons[0]?.parentElement?.parentElement;
      if (!tile || !cells) return null;
      return {
        size: tile.getAttribute("data-tile-size"),
        width: tile.getBoundingClientRect().width,
        track: (() => {
          let grid = null;
          for (let n = tile; n && !grid; n = n.getRootNode().host ?? null) {
            grid = n.closest("[data-tile-grid]");
          }
          const g = grid ? getComputedStyle(grid) : null;
          return g
            ? 2 * parseFloat(g.gridTemplateColumns.split(" ")[0]) + parseFloat(g.columnGap)
            : null;
        })(),
        columns: getComputedStyle(cells).gridTemplateColumns.split(" ").length,
        icons: icons.length,
        more: cells.lastElementChild?.tagName === "P" ? cells.lastElementChild.textContent : null,
      };
    }, tileSel(id));
  const wide = await until(() => grid(t.W));
  const regular = await grid(t.F);
  R.record(
    `${tag} C6 container-query icon grid: the wide tile (two tracks and a gap) shows six columns or more and accounts for all 14 children (icons plus "+N more"), a regular tile three`,
    !!wide &&
      wide.size === "wide" &&
      Math.abs(wide.width - wide.track) <= 1 &&
      wide.columns >= 6 &&
      wide.icons + Number(/\d+/.exec(wide.more ?? "")?.[0] ?? 0) === 14 &&
      !!regular &&
      regular.columns === 3 &&
      regular.icons === 5,
    J({ wide, regular }),
  );
  const captions = await page.evaluate(
    ([sel, ids]) =>
      ids.map((id) => {
        const button = window.__fxup
          .all(`${sel} button[data-chlorofil-card="${id}"]`)
          .find((b) => b.querySelector('[data-size="icon"]'));
        const clamp = button?.querySelector('[data-size="icon"] [class*="line-clamp"]');
        if (!clamp) return null;
        const s = getComputedStyle(clamp);
        const line = parseFloat(s.lineHeight);
        const text = clamp.firstChild;
        const split = [];
        const re = /\S+/g;
        let m;
        while (text && (m = re.exec(text.textContent))) {
          const range = document.createRange();
          range.setStart(text, m.index);
          range.setEnd(text, m.index + m[0].length);
          const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
          if (tops.size > 1) split.push(m[0]);
        }
        return {
          text: clamp.textContent,
          lines: Math.round(clamp.getBoundingClientRect().height / line),
          clamp: s.webkitLineClamp,
          hyphens: s.hyphens,
          split,
          top: Math.round(button.getBoundingClientRect().top),
        };
      }),
    [tileSel(t.F), t.kids],
  );
  const rows = new Set((captions ?? []).map((c) => c?.top)).size;
  R.record(
    `${tag} C7 icon captions in a tile with two rows of icons: two lines ("Website relaunch", "Brand guidelines" in full), then the ellipsis; no hyphenation, no word split`,
    captions.every(Boolean) &&
      rows === 2 &&
      captions.every((c) => c.clamp === "2" && c.hyphens === "none" && c.split.length === 0) &&
      captions[0].lines === 2 &&
      captions[1].lines === 2,
    J({ rows, captions }),
  );
}

/** C8: the rollup count at the bar's right end at rest, covered by the shown toolbar. */
async function countCheck(tag, page, t) {
  await focus(page, "root");
  await page.evaluate(() => window.__fxup.active()?.blur());
  await park(page);
  await frames(page, 3);
  const read = () =>
    page.evaluate((sel) => {
      const tile = window.__fxup.all(sel)[0];
      const bar = tile?.querySelector(":scope > header");
      const count = bar?.querySelector("[data-tile-count]");
      const toolbar = bar?.querySelector('[role="group"]');
      const title = bar?.querySelector("[data-tile-title]");
      if (!bar || !count || !toolbar || !title) return null;
      const b = bar.getBoundingClientRect();
      const c = count.getBoundingClientRect();
      const tb = toolbar.getBoundingClientRect();
      const ti = title.getBoundingClientRect();
      const pad = parseFloat(getComputedStyle(bar).paddingRight);
      const root = bar.getRootNode();
      const hit = root.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
      return {
        gap: Math.round(b.right - pad - c.right),
        opacity: getComputedStyle(toolbar).opacity,
        covered: !!hit && toolbar.contains(hit),
        toolbarBg: getComputedStyle(toolbar).backgroundColor,
        titleEnd: Math.round(ti.right),
        toolbarStart: Math.round(tb.left),
      };
    }, tileSel(t.F));
  const rest = await read();
  await page
    .locator(tileSel(t.F))
    .first()
    .hover({ position: { x: 140, y: 200 } });
  await sleep(300);
  const hovered = await read();
  await park(page);
  R.record(
    `${tag} C8 the rollup count sits flush at the bar's right end at rest (toolbar transparent); the shown toolbar covers it on the bar's surface; the title ends before the toolbar`,
    !!rest &&
      Math.abs(rest.gap) <= 1 &&
      rest.opacity === "0" &&
      rest.titleEnd <= rest.toolbarStart + 1 &&
      !!hovered &&
      hovered.opacity === "1" &&
      hovered.covered &&
      hovered.toolbarBg !== "rgba(0, 0, 0, 0)",
    J({ rest, hovered }),
  );
}

/** Resets the recorders and starts sampling the stage body's animations for 30 frames. */
const watchZoom = (page) =>
  page.evaluate(() => {
    window.__fxup.vt.calls = 0;
    window.__fxup.vt.pseudo = [];
    window.__fxup.vt.error = null;
    window.__fxup.anim = [];
    const seen = window.__fxup.anim;
    let n = 0;
    const step = () => {
      for (const body of window.__fxup.all("main > div > div")) {
        for (const a of body.getAnimations()) if (a.animationName) seen.push(a.animationName);
      }
      if (++n < 30) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

/** What the last zoom did. */
const zoomResult = async (page) => {
  await sleep(500);
  return page.evaluate(() => ({
    calls: window.__fxup.vt.calls,
    pseudo: [...new Set(window.__fxup.vt.pseudo)].some((p) => p.includes("chlorofil-zoom")),
    error: window.__fxup.vt.error ?? null,
    animations: [...new Set(window.__fxup.anim)],
  }));
};

/** C9: Escape, a breadcrumb crumb and a quick-switcher pick, each a zoom. */
async function zoomRoutes(page, t) {
  await focus(page, t.kids[0]);
  await park(page);
  await page.evaluate(() => window.__fxup.active()?.blur());
  await sleep(400);
  await watchZoom(page);
  await page.keyboard.press("Escape");
  await until(async () => (await stageOf(page)) === t.F, 3000);
  const escape = await zoomResult(page);
  const escapeStage = await stageOf(page);
  await focus(page, t.kids[0]);
  await park(page);
  await sleep(400);
  await watchZoom(page);
  await page
    .getByRole("navigation", { name: "Card path" })
    .first()
    .getByRole("button", { name: "Folder", exact: true })
    .click();
  await until(async () => (await stageOf(page)) === t.F, 3000);
  const crumb = await zoomResult(page);
  const crumbStage = await stageOf(page);
  await park(page);
  await call(page, "ui.switcher.open", { query: "Brand guidelines" });
  await until(() =>
    page.evaluate(() => window.__fxup.all('dialog[open] [role="option"]').length > 0),
  );
  await sleep(400);
  await watchZoom(page);
  await page.keyboard.press("Enter");
  await until(async () => (await stageOf(page)) === t.kids[1], 3000);
  const switcher = await zoomResult(page);
  const switcherStage = await stageOf(page);
  return { escape, escapeStage, crumb, crumbStage, switcher, switcherStage };
}

/**
 * C13: hash-driven focus changes (decision 205): a pasted card URL of a child of the stage card,
 * then Back and Forward, each a zoom; returns each step's zoom result and the stage after it.
 */
async function hashRoutes(page, t) {
  const kid = t.kids[0];
  await focus(page, t.F);
  await park(page);
  await page.evaluate(() => window.__fxup.active()?.blur());
  await sleep(400);
  await watchZoom(page);
  await page.evaluate((id) => (location.hash = `#/c/${id}`), kid);
  await until(async () => (await stageOf(page)) === kid, 3000);
  const pasted = await zoomResult(page);
  const pastedStage = await stageOf(page);
  await watchZoom(page);
  await page.evaluate(() => history.back());
  await until(async () => (await stageOf(page)) === t.F, 3000);
  const back = await zoomResult(page);
  const backStage = await stageOf(page);
  await watchZoom(page);
  await page.evaluate(() => history.forward());
  await until(async () => (await stageOf(page)) === kid, 3000);
  const forward = await zoomResult(page);
  const forwardStage = await stageOf(page);
  const hash = await page.evaluate(() => location.hash);
  return { pasted, pastedStage, back, backStage, forward, forwardStage, hash, kid };
}

/**
 * The breadcrumb's current card title, forward trail titles (the crumb buttons of the items after
 * the current card's, their separator menus left out) and whether the trail is dimmed.
 */
const readCrumbs = (page) =>
  page.evaluate(() => {
    const nav = window.__fxup.all('nav[aria-label="Card path"]')[0];
    if (!nav) return null;
    const current = nav.querySelector('[aria-current="page"]');
    const trail = [];
    for (let li = current?.closest("li")?.nextElementSibling; li; li = li.nextElementSibling) {
      trail.push(...li.querySelectorAll("button:not([aria-haspopup])"));
    }
    const dimmed = window.__fxup.token("muted-foreground", 0.6);
    return {
      current: current ? current.textContent.trim() : null,
      trail: trail.map((b) => b.textContent.trim()),
      dimmed: trail.length > 0 && trail.every((b) => getComputedStyle(b).color === dimmed),
    };
  });

/**
 * C11a-C11c: forward breadcrumb trail after zoom out, navigation through it, and off-path reset.
 */
async function trailCheck(tag, page) {
  const A = await create(page, "root", "container", { title: "Trail-A" });
  const B = await create(page, A, "container", { title: "Trail-B" });
  const C = await create(page, B, "container", { title: "Trail-C" });
  const D = await create(page, A, "container", { title: "Trail-D" });
  await focus(page, C);
  await page
    .getByRole("navigation", { name: "Card path" })
    .first()
    .getByRole("button", { name: "Trail-A", exact: true })
    .click();
  await until(async () => (await stageOf(page)) === A, 3000);
  await frames(page, 2);
  const c11a = await until(async () => {
    const c = await readCrumbs(page);
    return c?.current === "Trail-A" ? c : null;
  });
  R.record(
    `${tag} C11a focus a card three levels deep (A > B > C), then zoom out to A: the breadcrumb shows A as current and B, C after it, marked as trail (dimmed)`,
    !!c11a &&
      c11a.current === "Trail-A" &&
      J(c11a.trail) === J(["Trail-B", "Trail-C"]) &&
      c11a.dimmed,
    J(c11a),
  );
  await page
    .getByRole("navigation", { name: "Card path" })
    .first()
    .getByRole("button", { name: "Trail-B", exact: true })
    .click();
  await until(async () => (await stageOf(page)) === B, 3000);
  await frames(page, 2);
  const c11b = await until(async () => {
    const c = await readCrumbs(page);
    return c?.current === "Trail-B" ? c : null;
  });
  R.record(
    `${tag} C11b from A, focus B through the trail crumb: the trail still ends at C`,
    !!c11b && c11b.current === "Trail-B" && J(c11b.trail) === J(["Trail-C"]) && c11b.dimmed,
    J(c11b),
  );
  await focus(page, D);
  await frames(page, 2);
  const c11c = await until(async () => {
    const c = await readCrumbs(page);
    return c?.current === "Trail-D" ? c : null;
  });
  R.record(
    `${tag} C11c focus a card off that path (a sibling of B): the trail is gone`,
    !!c11c && c11c.current === "Trail-D" && c11c.trail.length === 0,
    J(c11c),
  );
}

/** A fresh context per block; `body` gets the page and the seed. */
async function block(tag, kind, extra, body, { seeded = true } = {}) {
  if (ONLY && !ONLY.has(tag)) return;
  let c;
  try {
    c = await openShell(kind, extra);
    const t = seeded ? await seed(c.page) : null;
    await body(c.page, t);
  } catch (e) {
    R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

for (const { id: kind } of shellHosts()) {
  await block(kind, kind, {}, async (page, t) => {
    await call(page, "ui.theme.set", { mode: "light" });
    await numbersCheck(kind, page, t);
    await fontAndSheetCheck(kind, page, t);
    await confirmCheck(kind, page, t);
    await focusRingCheck(kind, page, t);
    await iconGridCheck(kind, page, t);
    await countCheck(kind, page, t);
    await panelCheck(kind, page, t);
    const z = await zoomRoutes(page, t);
    const vt = (r) =>
      r.calls === 1 && r.pseudo && !r.animations.some((a) => a.startsWith("chlorofil-zoom"));
    R.record(
      `${kind} C9a Escape, a breadcrumb crumb and a quick-switcher pick zoom as a view transition (shared chlorofil-zoom element, no stage keyframes)`,
      vt(z.escape) &&
        z.escapeStage === t.F &&
        vt(z.crumb) &&
        z.crumbStage === t.F &&
        vt(z.switcher) &&
        z.switcherStage === t.kids[1],
      J(z),
    );
    const h = await hashRoutes(page, t);
    R.record(
      `${kind} C13a a pasted card URL of a child, then Back and Forward, zoom as a view transition of the inner card (shared chlorofil-zoom element, no stage keyframes)`,
      vt(h.pasted) &&
        h.pastedStage === h.kid &&
        vt(h.back) &&
        h.backStage === t.F &&
        vt(h.forward) &&
        h.forwardStage === h.kid &&
        h.hash === cardHash(h.kid),
      J(h),
    );
    await trailCheck(kind, page);
    await toastOverModalCheck(kind, page, t);
  });
  await block(`${kind}-fallback`, kind, { init: [NO_VIEW_TRANSITIONS] }, async (page, t) => {
    const z = await zoomRoutes(page, t);
    R.record(
      `${kind}-fallback C9b without startViewTransition Escape and the breadcrumb play chlorofil-zoom-out, the switcher chlorofil-zoom-in`,
      z.escape.calls === 0 &&
        z.escape.animations.includes("chlorofil-zoom-out") &&
        z.crumb.calls === 0 &&
        z.crumb.animations.includes("chlorofil-zoom-out") &&
        z.switcher.calls === 0 &&
        z.switcher.animations.includes("chlorofil-zoom-in") &&
        z.switcherStage === t.kids[1],
      J(z),
    );
    const h = await hashRoutes(page, t);
    R.record(
      `${kind}-fallback C13b without startViewTransition a pasted child URL and Forward play chlorofil-zoom-in, Back chlorofil-zoom-out`,
      h.pasted.calls === 0 &&
        h.pasted.animations.includes("chlorofil-zoom-in") &&
        h.back.calls === 0 &&
        h.back.animations.includes("chlorofil-zoom-out") &&
        h.forward.calls === 0 &&
        h.forward.animations.includes("chlorofil-zoom-in") &&
        h.forwardStage === h.kid,
      J(h),
    );
  });
  await block(`${kind}-reduced`, kind, { reducedMotion: "reduce" }, async (page, t) => {
    const z = await zoomRoutes(page, t);
    const fade = (r) =>
      r.calls === 0 &&
      r.animations.includes("chlorofil-fade-in") &&
      !r.animations.some((a) => a.startsWith("chlorofil-zoom"));
    R.record(
      `${kind}-reduced C9c under prefers-reduced-motion Escape, the breadcrumb and the switcher run no view transition (a cross-fade)`,
      fade(z.escape) && fade(z.crumb) && fade(z.switcher),
      J(z),
    );
    const h = await hashRoutes(page, t);
    R.record(
      `${kind}-reduced C13c under prefers-reduced-motion a pasted child URL, Back and Forward run no view transition (a cross-fade)`,
      fade(h.pasted) && fade(h.back) && fade(h.forward) && h.forwardStage === h.kid,
      J(h),
    );
  });
  await block(
    `${kind}-system`,
    kind,
    { colorScheme: "light" },
    async (page) => {
      await call(page, "ui.theme.set", { mode: "system" });
      await frames(page, 2);
      const dark = () => page.evaluate(() => document.documentElement.classList.contains("dark"));
      const light = await dark();
      await page.evaluate(() => {
        window.__fxup.marker = 1;
        window.__fxup.themes.length = 0;
      });
      await page.emulateMedia({ colorScheme: "dark" });
      const followed = await until(dark, 2000);
      const after = await page.evaluate(() => ({
        marker: window.__fxup.marker ?? null,
        themes: [...window.__fxup.themes],
      }));
      await page.emulateMedia({ colorScheme: "light" });
      const back = await until(async () => !(await dark()), 2000);
      await page.getByRole("button", { name: "Workspace menu" }).first().click();
      const radio = page.getByRole("menuitemradio", { name: "System" }).first();
      const checked = await until(() => radio.getAttribute("aria-checked"), 2000);
      await page.keyboard.press("Escape");
      R.record(
        `${kind}-system C5a theme System: light under a light scheme; an emulated prefers-color-scheme change to dark switches to dark without reload (theme-change event "dark") and back; the menu's System is checked`,
        light === false &&
          followed === true &&
          after.marker === 1 &&
          J(after.themes) === J(["dark"]) &&
          back === true &&
          checked === "true",
        J({ light, followed, after, back, checked }),
      );
      await sleep(1200);
      await page.emulateMedia({ colorScheme: "light" });
      await page.reload({ waitUntil: "load" });
      await ready(page);
      const boot = await page.evaluate(() => ({
        atParse: window.__fxup.boot.dark ?? null,
        now: document.documentElement.classList.contains("dark"),
      }));
      R.record(
        `${kind}-system C5b no flash at boot: with System stored and a light scheme the page is light before the shell's modules run, and stays light`,
        boot.atParse === false && boot.now === false,
        J(boot),
      );
    },
    { seeded: false },
  );
  await block(
    `${kind}-no-trail`,
    kind,
    { query: "chrome=-crumbTrail" },
    async (page) => {
      const A = await create(page, "root", "container", { title: "NoTrail-A" });
      const B = await create(page, A, "container", { title: "NoTrail-B" });
      const C = await create(page, B, "container", { title: "NoTrail-C" });
      await focus(page, C);
      await page
        .getByRole("navigation", { name: "Card path" })
        .first()
        .getByRole("button", { name: "NoTrail-A", exact: true })
        .click();
      await until(async () => (await stageOf(page)) === A, 3000);
      await frames(page, 2);
      const c11d = await until(async () => {
        const c = await readCrumbs(page);
        return c?.current === "NoTrail-A" ? c : null;
      });
      R.record(
        `${kind}-no-trail C11d open the page with ?chrome=-crumbTrail: after the same zoom out, no trail crumbs render`,
        !!c11d && c11d.current === "NoTrail-A" && c11d.trail.length === 0,
        J(c11d),
      );
    },
    { seeded: false },
  );
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
