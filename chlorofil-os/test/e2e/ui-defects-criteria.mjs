/**
 * Phase 14a — defects and small refresh (plan decisions 181–185). Exit criteria of
 * plan phase 14a. IDs: C<n> = exit criterion n, run in each shell (`react` at `/`,
 * `wc` at test/e2e/fixtures/host/elements.html) and theme (`dark`, `light`): C1 icon captions, C2 the
 * calendar header, today and "+N more", C3 state colours, C4 overlay entry motion, C5 the tile
 * toolbar on demand, C6 the UUID line (`chrome.cardIdLine`). Criterion 7 is `npm run check` and
 * the touched suites. The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and
 * `wc`.
 *
 * Runs on the dev server. The calendar items are the Phase 13b fixture type `fxls-item`
 * (test/e2e/fixtures/layouts/types.ts, registered in the page through its own `@/core`). Tool calls go
 * through the page's registry (`window.__chlorofil.registry`, or the element's `commands`); the
 * React shell gets `chrome.cardIdLine` by a rewrite of src/main.tsx's mount call, the Web
 * Components shell through the element's `options`, any other host by `?chrome=cardIdLine`.
 * Usage: npm run test:e2e -- ui-defects-criteria   (env: ONLY=react-dark,wc-light,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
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

const R = createReporter("ui-defects-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const LONG_TITLE = "Weekly team notes and the plan";
const CAPTIONS = ["Contacts", "Mobile app", LONG_TITLE];

const log = [];
const browser = await launch();

/** In-page helpers (`window.__fxud`): either shell's registry and queries through shadow roots. */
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
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== "none";
  };
  const active = () => {
    let a = document.activeElement;
    while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
    return a;
  };
  /**
   * Runs `open`, then on each animation frame looks for the first shown element matching
   * `selector` that was not shown before; resolves its computed opacity on the first frame it is
   * found.
   */
  const firstFrameOpacity = (selector, open) =>
    new Promise((resolve) => {
      const before = new Set(all(selector).filter(shown));
      open();
      let n = 0;
      const step = () => {
        const el = all(selector).find((e) => !before.has(e) && shown(e));
        if (el) resolve(getComputedStyle(el).opacity);
        else if (++n > 120) resolve(null);
        else requestAnimationFrame(step);
      };
      step();
    });
  window.__fxud = { registry, all, shown, active, firstFrameOpacity };
};

const call = registryCall({ registry: "window.__fxud.registry()" });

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

/** Registers the Phase 13b fixture types in the page through its dev-server modules. */
const registerFixtures = (page) =>
  page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const { P13B_TYPES } = await import("/test/e2e/fixtures/layouts/types.ts");
    for (const def of P13B_TYPES) if (!core.getCardType(def.type)) core.registerCardType(def);
  });

/** Rewrites src/main.tsx so the React mount gets `chrome: { cardIdLine: true }`. */
async function routeCardIdLine(context) {
  await context.route(/\/src\/main\.tsx(\?.*)?$/, async (route) => {
    const resp = await route.fetch();
    const body = (await resp.text()).replace(
      "mountChlorofil(container, options)",
      "mountChlorofil(container, { ...options, chrome: { cardIdLine: true } })",
    );
    await route.fulfill({ response: resp, body });
  });
}

let pageN = 0;

/** A fresh context on `kind` with empty storage, the fixtures and theme `theme`. */
async function openShell(kind, theme, extra = {}) {
  const { cardIdLine = false, reducedMotion, ...contextOptions } = extra;
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
    ...(reducedMotion ? { reducedMotion } : {}),
    ...contextOptions,
  });
  await context.addInitScript(() => {
    if (window.name === "__fxud_cleared__") return;
    localStorage.clear();
    window.name = "__fxud_cleared__";
  });
  await context.addInitScript(PAGE_HELPERS);
  if (cardIdLine && kind === "react") await routeCardIdLine(context);
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}-${theme}${++pageN}] `);
  const query = cardIdLine && kind !== "react" && kind !== "wc" ? "?chrome=cardIdLine" : "";
  await page.goto(`${BASE_URL}${hostPage(kind)}${query}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__fxud?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  if (cardIdLine && kind === "wc") {
    await page.evaluate(() => {
      document.querySelector("chlorofil-workspace").options = { chrome: { cardIdLine: true } };
    });
    await sleep(500);
    await page.waitForFunction(() => !!window.__fxud.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  }
  await registerFixtures(page);
  await call(page, "ui.theme.set", { mode: theme });
  await frames(page, 2);
  return { context, page };
}

/** `YYYY-MM-DD` of the page's local today. */
const pageToday = (page) =>
  page.evaluate(() => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });

/**
 * Root's children: "Captions" (P) with three containers under it (its tile shows them as icons) and
 * "Plan" (C), a calendar of five `fxls-item`s due today.
 */
async function seed(page) {
  const P = await create(page, "root", "container", { title: "Captions" });
  const kids = [];
  for (const title of CAPTIONS) kids.push(await create(page, P, "container", { title }));
  const today = await pageToday(page);
  const C = await create(page, "root", "container", { title: "Plan" });
  const items = [];
  for (let i = 1; i <= 5; i++) {
    items.push(
      await create(page, C, "fxls-item", {
        title: `Item ${i}`,
        data: { status: "todo", due: today, points: 0 },
      }),
    );
  }
  return { P, kids, C, items, today };
}

/** Parks the pointer on the empty stage, away from the left edge (its hover peeks the panel). */
const park = (page) => page.mouse.move(700, 885);

/** A tile (no `main` prefix: in the Web Components shell it sits in a nested shadow root). */
const tileSel = (id) => `article[data-chlorofil-card="${id}"]`;
const toolbarOf = (page, id) => page.locator(`${tileSel(id)} [role="group"]`).first();

/** The computed opacity of the tile toolbar of `id`. */
const toolbarOpacity = (page, id) =>
  page.evaluate((sel) => {
    const tile = window.__fxud.all(sel)[0];
    const group = tile?.querySelector('[role="group"]');
    return group ? getComputedStyle(group).opacity : null;
  }, tileSel(id));

/** C1: captions of P's icons in its tile on the root stage. */
async function captionsCheck(tag, page, t) {
  const captions = await until(() =>
    page.evaluate(
      ({ ids }) => {
        const out = [];
        for (const id of ids) {
          const button = window.__fxud
            .all(`button[data-chlorofil-card="${id}"]`)
            .find((b) => b.querySelector('[data-size="icon"]'));
          const clamp = button?.querySelector('[data-size="icon"] [class*="line-clamp"]');
          if (!clamp) return null;
          const text = clamp.firstChild;
          const words = [];
          const re = /\S+/g;
          let m;
          while (text && (m = re.exec(text.textContent))) {
            const range = document.createRange();
            range.setStart(text, m.index);
            range.setEnd(text, m.index + m[0].length);
            const tops = [...new Set([...range.getClientRects()].map((r) => Math.round(r.top)))];
            words.push({ word: m[0], lines: tops.length });
          }
          const style = getComputedStyle(clamp);
          out.push({
            text: clamp.textContent,
            children: clamp.childElementCount,
            label: button.getAttribute("aria-label"),
            tooltip: clamp.parentElement.getAttribute("title"),
            split: words.filter((w) => w.lines > 1).map((w) => w.word),
            clamp: style.webkitLineClamp,
            clipped: clamp.scrollHeight > clamp.clientHeight + 1,
            cell: Math.round(button.parentElement.getBoundingClientRect().width),
          });
        }
        return out;
      },
      { ids: t.kids },
    ),
  );
  const long = captions?.[2];
  R.record(
    `${tag} C1 icon captions: "Contacts", "Mobile app" and a 30-character title draw the name only (no number), break only between words, two lines then an ellipsis (clamped); 80px cells; the number stays in the accessible name and tooltip`,
    !!captions &&
      captions.every(
        (c, i) =>
          c.text === CAPTIONS[i] &&
          c.children === 0 &&
          c.split.length === 0 &&
          c.cell === 80 &&
          c.clamp === "2" &&
          new RegExp(`^Open 1\\.${i + 1} `).test(c.label ?? "") &&
          c.tooltip === `1.${i + 1} ${CAPTIONS[i]}`,
      ) &&
      long.clipped,
    J(captions),
  );
}

/** C2: the calendar of C (its first row the weekday headers, today, the day with 5 items). */
async function calendarCheck(tag, page, t) {
  await call(page, "workspace.card.setData", {
    cardId: t.C,
    data: { layout: "calendar", layoutOptions: { date: { fact: "due" } } },
  });
  await focus(page, t.C);
  const cal = await until(() =>
    page.evaluate((today) => {
      const grid = window.__fxud.all('[data-layout-calendar] [role="grid"]')[0];
      if (!grid) return null;
      const first = grid.querySelector('[role="row"]');
      const heads = [...first.querySelectorAll('[role="columnheader"]')].map((e) => e.textContent);
      const fmt = new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" });
      const want = [1, 2, 3, 4, 5, 6, 7].map((d) =>
        fmt.format(new Date(`2024-01-0${d}T00:00:00Z`)),
      );
      const day = grid.querySelector(`[data-day="${today}"]`);
      if (!day) return null;
      const marked = [...grid.querySelectorAll('[data-today="true"]')].map((e) => e.dataset.day);
      const date = day.firstElementChild;
      const probe = document.createElement("span");
      probe.className = "bg-primary";
      day.append(probe);
      const primary = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        heads,
        want,
        firstRowCells: first.querySelectorAll('[role="gridcell"]').length,
        marked,
        current: day.getAttribute("aria-current"),
        dateBg: getComputedStyle(date).backgroundColor,
        primary,
        items: day.querySelectorAll("[data-layout-item]").length,
        more: day.querySelector("[data-day-more]")?.textContent ?? null,
      };
    }, t.today),
  );
  R.record(
    `${tag} C2 calendar: the first row has 7 columnheader cells, locale short names from Monday; today carries the marker (data-today, aria-current="date", the date filled primary); a day with 5 items shows 3 and "+2 more"`,
    !!cal &&
      cal.heads.length === 7 &&
      J(cal.heads) === J(cal.want) &&
      cal.firstRowCells === 0 &&
      J(cal.marked) === J([t.today]) &&
      cal.current === "date" &&
      cal.dateBg === cal.primary &&
      cal.items === 3 &&
      cal.more === "+2 more",
    J(cal),
  );
}

/** C3: `--border` vs `--accent`; a hovered and a selected row (tree and list layout). */
async function coloursCheck(tag, theme, page, t) {
  const tokens = await page.evaluate((sel) => {
    const el = window.__fxud.all(sel)[0] ?? document.documentElement;
    const s = getComputedStyle(el);
    return {
      border: s.getPropertyValue("--border").trim(),
      accent: s.getPropertyValue("--accent").trim(),
    };
  }, "main");
  R.record(
    `${tag} C3a computed --border ≠ --accent`,
    !!tokens.border && !!tokens.accent && tokens.border !== tokens.accent,
    J(tokens),
  );

  await focus(page, "root");
  await call(page, "ui.panel.toggle", { open: true });
  await until(() => page.locator('[role="treeitem"][aria-current="page"]').first().isVisible());
  const other = page.locator('[role="treeitem"]', { hasText: "Captions" }).first();
  await other.hover();
  await sleep(300);
  const tree = await page.evaluate(() => {
    const rows = window.__fxud.all('[role="treeitem"]').filter(window.__fxud.shown);
    const current = rows.find((r) => r.getAttribute("aria-current") === "page");
    const hovered = rows.filter((r) => r.matches(":hover")).pop();
    return {
      current: current && getComputedStyle(current).backgroundColor,
      hovered: hovered && getComputedStyle(hovered).backgroundColor,
      hoveredText: hovered?.textContent,
    };
  });
  await call(page, "ui.panel.toggle", { open: false });
  await park(page);

  await call(page, "workspace.card.setData", {
    cardId: t.C,
    data: { layout: "list", layoutOptions: {} },
  });
  await focus(page, t.C);
  await until(() => page.locator(`main [data-layout-item="${t.items[1]}"]`).first().isVisible());
  await call(page, "ui.selection.set", { cardIds: [t.items[0]] });
  await page.locator(`main [data-layout-item="${t.items[1]}"]`).first().hover();
  await sleep(300);
  const list = await page.evaluate((ids) => {
    const row = (id) => window.__fxud.all(`[role="option"][data-layout-item="${id}"]`)[0];
    const sel = row(ids[0]);
    const hov = row(ids[1]);
    const rest = row(ids[2]);
    return {
      selected: sel && getComputedStyle(sel).backgroundColor,
      selectedState: sel?.getAttribute("aria-selected"),
      hovered: hov && getComputedStyle(hov).backgroundColor,
      rest: rest && getComputedStyle(rest).backgroundColor,
    };
  }, t.items);
  await call(page, "ui.selection.clear", {});
  await park(page);
  R.record(
    `${tag} C3b a hovered row and a selected row have different backgrounds (tree: current vs hovered; list layout: selected vs hovered, hover ≠ rest)`,
    !!tree.current &&
      !!tree.hovered &&
      tree.current !== tree.hovered &&
      list.selectedState === "true" &&
      !!list.selected &&
      list.selected !== list.hovered &&
      list.hovered !== list.rest,
    J({ tree, list }),
  );
}

/** The first-frame opacity of a menu, a dialog, a toast and the overlay panel. */
async function overlayOpacities(page) {
  await focus(page, "root");
  await park(page);
  const out = {};
  out.menu = await page.evaluate(() =>
    window.__fxud.firstFrameOpacity('[role="menu"]', () => {
      const button = window.__fxud
        .all(
          'main > header button[aria-label="Card actions"], main header button[aria-label="Card actions"]',
        )
        .find(window.__fxud.shown);
      button.click();
    }),
  );
  await page.keyboard.press("Escape");
  await sleep(200);
  out.dialog = await page.evaluate(() =>
    window.__fxud.firstFrameOpacity('[role="dialog"], dialog[open]', () => {
      void window.__fxud.registry().callTool("ui.settings.open", { cardId: "root" }, "ui");
    }),
  );
  await page.keyboard.press("Escape");
  await sleep(200);
  out.toast = await page.evaluate(() =>
    window.__fxud.firstFrameOpacity("[data-chlorofil-toast]", () => {
      void window.__fxud
        .registry()
        .callTool("ui.notify", { level: "info", text: "Phase 14a toast" }, "ui");
    }),
  );
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 900, height: viewport.height });
  await frames(page, 2);
  out.panel = await page.evaluate(() =>
    window.__fxud.firstFrameOpacity('#chlorofil-nav-panel[data-panel-mode="overlay"]', () => {
      void window.__fxud.registry().callTool("ui.panel.toggle", { open: true }, "ui");
    }),
  );
  await call(page, "ui.panel.toggle", { open: false });
  await page.setViewportSize(viewport);
  await frames(page, 2);
  return out;
}

/** C4 with motion allowed: every overlay starts below opacity 1. */
async function motionCheck(tag, page) {
  const op = await overlayOpacities(page);
  R.record(
    `${tag} C4a with motion allowed a menu, a dialog, a toast and the overlay panel start their first frame at opacity < 1`,
    Object.values(op).every((v) => v !== null && Number(v) < 1),
    J(op),
  );
}

/** C5: the tile toolbar of P at rest, hovered, with focus inside and with its menu open. */
async function toolbarCheck(tag, page, t) {
  await focus(page, "root");
  await park(page);
  await page.evaluate(() => window.__fxud.active()?.blur());
  await sleep(300);
  const rest = await toolbarOpacity(page, t.P);
  await page.locator(tileSel(t.P)).hover();
  await sleep(300);
  const hover = await toolbarOpacity(page, t.P);
  await park(page);
  await toolbarOf(page, t.P).getByRole("button", { name: "Add card" }).focus();
  await sleep(300);
  const focused = await toolbarOpacity(page, t.P);
  await page.evaluate(() => window.__fxud.active()?.blur());
  await toolbarOf(page, t.P).getByRole("button", { name: "Card actions" }).click();
  await page.getByRole("menu").first().waitFor({ timeout: 3000 });
  await park(page);
  await sleep(300);
  const menuOpen = await toolbarOpacity(page, t.P);
  const expanded = await toolbarOf(page, t.P)
    .getByRole("button", { name: "Card actions" })
    .getAttribute("aria-expanded");
  await page.keyboard.press("Escape");
  await park(page);
  await page.evaluate(() => window.__fxud.active()?.blur());
  await sleep(300);
  let reached = null;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Tab");
    reached = await page.evaluate((sel) => {
      const tile = window.__fxud.all(sel)[0];
      const a = window.__fxud.active();
      const group = tile?.querySelector('[role="group"]');
      return group && a && group.contains(a) ? a.getAttribute("aria-label") : null;
    }, tileSel(t.P));
  }
  R.record(
    `${tag} C5a tile toolbar opacity 0 at rest, 1 on hover, with keyboard focus inside and with its menu open (aria-expanded); Tab reaches its buttons at rest`,
    rest === "0" &&
      hover === "1" &&
      focused === "1" &&
      menuOpen === "1" &&
      expanded === "true" &&
      !!reached,
    J({ rest, hover, focused, menuOpen, expanded, reached }),
  );
}

/** C6: no UUID line by default; Copy card ID in the card menu and Settings copy the UUID. */
async function uuidDefaultCheck(tag, page, t) {
  await focus(page, t.P);
  const line = await page
    .locator("main [data-card-uuid]")
    .first()
    .isVisible()
    .catch(() => false);
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await page.locator("main header").getByRole("button", { name: "Card actions" }).first().click();
  const item = page.getByRole("menu").getByRole("menuitem", { name: "Copy card ID", exact: true });
  await item.waitFor({ timeout: 3000 });
  await item.click();
  const fromMenu = await until(async () => {
    const v = await page.evaluate(() => navigator.clipboard.readText());
    return v || null;
  });
  await page.evaluate(() => navigator.clipboard.writeText(""));
  await call(page, "ui.settings.open", { cardId: t.P });
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 3000 });
  const row = await dialog.locator("[data-settings-uuid]").innerText();
  await dialog.getByRole("button", { name: "Copy card ID" }).click();
  const fromSettings = await until(async () => {
    const v = await page.evaluate(() => navigator.clipboard.readText());
    return v || null;
  });
  await page.keyboard.press("Escape");
  R.record(
    `${tag} C6a the full-view title bar has no UUID line by default; Copy card ID in the card menu and the Settings UUID row copy the card's UUID`,
    !line && fromMenu === t.P && row.trim() === t.P && fromSettings === t.P,
    J({ line, fromMenu, row, fromSettings }),
  );
}

/** A fresh context per block; `body` gets the page and the seed. */
async function block(tag, kind, theme, extra, body) {
  if (ONLY && !ONLY.has(tag.split(" ")[0])) return;
  let c;
  try {
    c = await openShell(kind, theme, extra);
    const t = await seed(c.page);
    await body(c.page, t);
  } catch (e) {
    R.record(`${tag} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

for (const { id: kind } of shellHosts()) {
  for (const theme of ["dark", "light"]) {
    const tag = `${kind}-${theme}`;
    await block(tag, kind, theme, {}, async (page, t) => {
      await captionsCheck(tag, page, t);
      await toolbarCheck(tag, page, t);
      await motionCheck(tag, page);
      await uuidDefaultCheck(tag, page, t);
      await calendarCheck(tag, page, t);
      await coloursCheck(tag, theme, page, t);
    });
    await block(`${tag} reduced`, kind, theme, { reducedMotion: "reduce" }, async (page) => {
      const op = await overlayOpacities(page);
      R.record(
        `${tag} C4b under prefers-reduced-motion: reduce a menu, a dialog, a toast and the overlay panel are at opacity 1 on their first frame`,
        Object.values(op).every((v) => v === "1"),
        J(op),
      );
    });
    await block(
      `${tag} touch`,
      kind,
      theme,
      { hasTouch: true, isMobile: true },
      async (page, t) => {
        await focus(page, "root");
        const media = await page.evaluate(() => matchMedia("(hover: none)").matches);
        const opacity = await until(async () => {
          const v = await toolbarOpacity(page, t.P);
          return v === "1" ? v : null;
        }, 2000);
        R.record(
          `${tag} C5b under (hover: none) the tile toolbar is always at opacity 1`,
          media && opacity === "1",
          J({ media, opacity: opacity ?? (await toolbarOpacity(page, t.P)) }),
        );
      },
    );
    await block(`${tag} idline`, kind, theme, { cardIdLine: true }, async (page, t) => {
      await focus(page, t.P);
      const line = page.locator("main [data-card-uuid]").first();
      const visible = await until(() => line.isVisible(), 3000);
      const text = visible ? await line.innerText() : null;
      R.record(
        `${tag} C6b chrome.cardIdLine: true restores the UUID line under the full-view title`,
        !!visible && text === t.P,
        J({ visible, text }),
      );
    });
  }
}

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
