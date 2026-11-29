/**
 * The tile preview (plan decision 189; spec 03-views §3.1), in both shells: the React host page
 * (`/`) and the Web Components host page (test/e2e/fixtures/host/elements.html). Runs on the dev
 * server (BASE_URL).
 *
 * Tile preview (decision 189), one flow per shell: P1 by default a container's tile shows the
 * icon grid (5 icons and "+5 more" of 10), its Settings view and the root's offer "Tile preview"
 * (Icons, List, Table; Icons chosen); P2 picking List stores `preview: "list"` and the tile shows
 * 28px rows 2px apart (type icon 16 and title), 6 and "+4 more", inside the tile; a container of 3
 * shows 3 rows and no "+N more"; a row's hover surface is `accent`; P3 a list row opens its child;
 * P4 Table shows the header (Title, Type, Changed), 5 rows and "+5 more" with the type label and a
 * change stamp, inside the tile; a click on a row's Type cell and Enter on a row open the child; in
 * dark the hovered row is `accent`; P5 picking Icons removes `preview` and brings the icon grid
 * back.
 *
 * Tool calls go through the page's registry (`window.__chlorofil.registry`, or the element's
 * `commands`). Each block opens its own fresh context with empty storage and its own seed.
 * Usage: npm run test:e2e -- tile-preview-criteria   (env: ONLY=react|wc|preview|P1..P5 runs a whole flow;
 * E2E_SHELL=<host name of test/e2e/hosts.mjs>, DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleAnimations,
  J,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("tile-preview-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const SHELLS = shellHosts();

/**
 * Whether a whole preview or icons flow on shell `kind` runs: no ONLY, or ONLY names the shell,
 * the flow (`source`) or one of its check ids.
 */
const wantFlow = (kind, source, ids) =>
  !ONLY || ONLY.has(kind) || ONLY.has(source) || ids.some((id) => ONLY.has(id));

const log = [];
const browser = await launch();

/** Tile preview (decision 189): one seeded flow per shell. */
async function previewFlows() {
  /**
   * In-page helpers (`window.__tp`): either shell's registry, queries through shadow roots, a token
   * colour, and the preview of a tile (`preview(id)`): its kind, rows (height, top, icon size,
   * cells' text), the "+N more" text, the header texts, and whether the rows fit in the tile.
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
    const token = (name) => {
      const probe = document.createElement("span");
      probe.style.backgroundColor = `hsl(var(--${name}))`;
      document.body.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    };
    const tile = (id) => all(`article[data-chlorofil-card="${id}"]`)[0] ?? null;
    const preview = (id) => {
      const t = tile(id);
      if (!t) return null;
      const box = t.querySelector("[data-child-preview]");
      const icons = [...t.querySelectorAll("button[data-chlorofil-card]")].filter((b) =>
        b.querySelector('[data-size="icon"]'),
      );
      const more = [...t.querySelectorAll("p")].find((p) => /^\+\d+ more$/.test(p.textContent));
      const bottom = t.getBoundingClientRect().bottom;
      if (!box) return { kind: "icons", icons: icons.length, more: more?.textContent ?? null };
      const buttons = [...box.querySelectorAll("button[data-chlorofil-card]")];
      const frames = buttons.map((b) => b.closest("tr") ?? b.parentElement);
      const rows = frames.map((f) => {
        const r = f.getBoundingClientRect();
        const svg = f.querySelector("svg");
        return {
          id: f.querySelector("button").getAttribute("data-chlorofil-card"),
          h: Math.round(r.height),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          icon: svg ? Math.round(svg.getBoundingClientRect().width) : 0,
          cells: f.tagName === "TR" ? [...f.cells].map((c) => c.textContent.trim()) : [],
          label: f.querySelector("button").getAttribute("aria-label"),
        };
      });
      const last = more ?? frames.at(-1);
      return {
        kind: box.getAttribute("data-child-preview"),
        icons: icons.length,
        rows,
        gaps: rows.slice(1).map((r, i) => r.top - rows[i].bottom),
        more: more?.textContent ?? null,
        head: [...box.querySelectorAll("th")].map((th) => th.textContent.trim()),
        fits: !!last && last.getBoundingClientRect().bottom <= bottom - 1,
      };
    };
    window.__tp = { registry, all, token, tile, preview };
  };

  const call = registryCall({ registry: "window.__tp.registry()" });

  async function create(page, parentId, type, extra = {}) {
    const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
    if (r.isError) throw new Error(`create ${type}: ${r.text}`);
    return r.data.id;
  }

  const get = async (page, id) => (await call(page, "workspace.card.get", { cardId: id })).data;

  async function focus(page, id) {
    await call(page, "workspace.nav.focus", { cardId: id });
    await until(async () => (await stageOf(page)) === id);
    await frames(page, 3);
  }

  const preview = (page, id) => page.evaluate((i) => window.__tp.preview(i), id);

  let pageN = 0;

  /** A fresh context on `kind` with empty storage. */
  async function openShell(kind) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(() => {
      if (window.name === "__tp_cleared__") return;
      localStorage.clear();
      window.name = "__tp_cleared__";
    });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${kind}${++pageN}] `);
    await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__tp?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await frames(page, 2);
    return { context, page };
  }

  /**
   * Picks `value` in card `id`'s Settings "Tile preview" picker; returns its label, the option
   * values and labels, and the value before.
   */
  async function pick(page, id, value) {
    await call(page, "ui.settings.open", { cardId: id });
    const picker = page.locator("[data-preview-picker]").first();
    await picker.waitFor({ timeout: 4000 });
    const select = picker.locator("select");
    const seen = {
      label: (await picker.innerText()).split("\n")[0].trim(),
      options: await select
        .locator("option")
        .evaluateAll((els) => els.map((o) => [o.value, o.textContent])),
      before: await select.inputValue(),
    };
    if (value !== null) await select.selectOption(value);
    await page.keyboard.press("Escape");
    await frames(page, 2);
    return seen;
  }

  /** Root's children: "Folder" (F, ten containers) and "Few" (S, three). */
  async function seed(page) {
    const F = await create(page, "root", "container", { title: "Folder" });
    const kids = [];
    for (let i = 1; i <= 10; i++)
      kids.push(await create(page, F, "container", { title: `Item ${i}` }));
    const S = await create(page, "root", "container", { title: "Few" });
    for (let i = 1; i <= 3; i++) await create(page, S, "container", { title: `Few ${i}` });
    return { F, S, kids };
  }

  const ALL_ROWS = (p, n, h) => p.rows.length === n && p.rows.every((r) => r.h === h);

  async function checks(tag, page) {
    const t = await seed(page);
    await focus(page, "root");
    await page.mouse.move(700, 885);
    const def = await until(async () => {
      const p = await preview(page, t.F);
      return p?.icons === 5 ? p : null;
    });
    const settings = await pick(page, t.F, null);
    const rootSettings = await pick(page, "root", null);
    R.record(
      `${tag} P1 default: the tile shows the icon grid (5 icons, "+5 more" of 10), no preview rows; Settings (the root's too) offers "Tile preview" Icons / List / Table with Icons chosen`,
      !!def &&
        def.kind === "icons" &&
        def.more === "+5 more" &&
        settings.label === "Tile preview" &&
        J(settings.options) ===
          J([
            ["icons", "Icons"],
            ["list", "List"],
            ["table", "Table"],
          ]) &&
        settings.before === "icons" &&
        rootSettings.before === "icons" &&
        rootSettings.options.length === 3,
      J({ def, settings, rootSettings }),
    );

    await pick(page, t.F, "list");
    const stored = await until(async () => (await get(page, t.F))?.data?.preview === "list");
    await call(page, "workspace.card.setData", { cardId: t.S, data: { preview: "list" } });
    await page.mouse.move(700, 885);
    const list = await until(async () => {
      const p = await preview(page, t.F);
      return p?.kind === "list" ? p : null;
    });
    const few = await until(async () => {
      const p = await preview(page, t.S);
      return p?.kind === "list" ? p : null;
    });
    const second = list?.rows[1]?.id;
    const rowSel = `article[data-chlorofil-card="${t.F}"] [data-child-preview] button[data-chlorofil-card="${second}"]`;
    await page.locator(rowSel).first().hover();
    await frames(page, 2);
    const hoverOf = () =>
      page.evaluate((sel) => {
        const b = window.__tp.all(sel)[0];
        return {
          bg: b ? getComputedStyle(b.parentElement).backgroundColor : null,
          want: window.__tp.token("accent"),
        };
      }, rowSel);
    const hover =
      (await until(async () => {
        const v = await hoverOf();
        return v.bg === v.want ? v : null;
      })) ?? (await hoverOf());
    R.record(
      `${tag} P2 List stores preview "list"; the tile shows 28px rows 2px apart (type icon 16, title) — 6 and "+4 more" of 10, inside the tile; 3 children show 3 rows and no "+N more"; the hovered row is accent`,
      !!stored &&
        !!list &&
        list.icons === 0 &&
        ALL_ROWS(list, 6, 28) &&
        list.gaps.every((g) => g === 2) &&
        list.rows.every((r) => r.icon === 16) &&
        list.more === "+4 more" &&
        list.fits &&
        /^Open .*Item 2/.test(list.rows[1]?.label ?? "") &&
        !!few &&
        ALL_ROWS(few, 3, 28) &&
        few.more === null &&
        hover.bg === hover.want,
      J({ stored, list, few, hover }),
    );

    await page.locator(rowSel).first().click();
    const opened = await until(async () => (await stageOf(page)) === second);
    R.record(
      `${tag} P3 a list row opens its child`,
      !!opened && second === t.kids[1],
      J({ second }),
    );

    await focus(page, "root");
    await pick(page, t.F, "table");
    await page.mouse.move(700, 885);
    await settleAnimations(page);
    const table = await until(async () => {
      const p = await preview(page, t.F);
      return p?.kind === "table" ? p : null;
    });
    const third = table?.rows[2]?.id;
    const typeCell = page
      .locator(`article[data-chlorofil-card="${t.F}"] [data-child-preview] tbody tr`)
      .nth(2)
      .locator("td")
      .nth(1);
    await typeCell.click({ force: true });
    const byCell = await until(async () => (await stageOf(page)) === third);
    await focus(page, "root");
    await page
      .locator(
        `article[data-chlorofil-card="${t.F}"] [data-child-preview] button[data-chlorofil-card="${t.kids[0]}"]`,
      )
      .first()
      .focus();
    await page.keyboard.press("Enter");
    const byKey = await until(async () => (await stageOf(page)) === t.kids[0]);
    R.record(
      `${tag} P4a Table: header Title / Type / Changed, 5 rows of 28px 2px apart and "+5 more" of 10 inside the tile, each with the type label and a change stamp; a click on a row's Type cell opens that child, Enter on a row opens it`,
      !!table &&
        J(table.head) === J(["Title", "Type", "Changed"]) &&
        ALL_ROWS(table, 5, 28) &&
        table.gaps.every((g) => g === 2) &&
        table.more === "+5 more" &&
        table.fits &&
        table.rows.every((r) => r.cells[1] === "Card" && r.cells[2].length > 0) &&
        table.rows[0]?.cells[0] === "Item 1" &&
        !!byCell &&
        !!byKey,
      J({ table, third, byCell, byKey }),
    );

    await focus(page, "root");
    await call(page, "ui.theme.set", { mode: "dark" });
    await frames(page, 2);
    const darkSel = `article[data-chlorofil-card="${t.F}"] [data-child-preview] button[data-chlorofil-card="${t.kids[1]}"]`;
    await page.locator(darkSel).first().hover();
    await frames(page, 2);
    const darkOf = () =>
      page.evaluate((sel) => {
        const td = window.__tp.all(sel)[0]?.closest("td");
        return {
          dark: document.documentElement.classList.contains("dark"),
          bg: td ? getComputedStyle(td).backgroundColor : null,
          want: window.__tp.token("accent"),
        };
      }, darkSel);
    const dark =
      (await until(async () => {
        const v = await darkOf();
        return v.dark && v.bg === v.want ? v : null;
      })) ?? (await darkOf());
    await call(page, "ui.theme.set", { mode: "light" });
    R.record(
      `${tag} P4b in dark the table preview's hovered row is accent`,
      dark.dark && dark.bg === dark.want,
      J(dark),
    );

    await pick(page, t.F, "icons");
    await page.mouse.move(700, 885);
    const data = await until(async () => {
      const d = (await get(page, t.F))?.data;
      return d && !("preview" in d) ? d : null;
    });
    const back = await until(async () => {
      const p = await preview(page, t.F);
      return p?.kind === "icons" && p.icons === 5 ? p : null;
    });
    R.record(
      `${tag} P5 picking Icons removes preview from the data and brings the icon grid back`,
      !!data && !!back && back.more === "+5 more",
      J({ data, back }),
    );
  }
  for (const { id: kind } of SHELLS) {
    if (!wantFlow(kind, "preview", ["P1", "P2", "P3", "P4", "P5"])) continue;
    let c;
    try {
      c = await openShell(kind);
      await checks(kind, c.page);
    } catch (e) {
      R.record(
        `preview ${kind} setup/flow`,
        false,
        `threw: ${String(e?.message ?? e).split("\n")[0]}`,
      );
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

await previewFlows();

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
