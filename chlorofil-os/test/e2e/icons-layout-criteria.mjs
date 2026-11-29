/**
 * The `icons` stage layout (plan decision 209), in both shells: the React host page (`/`) and
 * the Web Components host page (test/e2e/fixtures/host/elements.html). Runs on the dev server
 * (BASE_URL).
 *
 * The `icons` stage layout (decision 209), one flow per shell: I1 the root's Settings layout
 * picker offers Icons; picking it stores `layout: "icons"` and the stage shows every child of the
 * root as an icon cell (icon box, clamped title) in auto-fill columns, no "+N more"; I2 a click on
 * a cell opens its card as a zoom view transition from that cell, and zooming out puts keyboard
 * focus back on the cell; I3 a drag of a cell onto the right edge of another reorders the root's
 * children; I4 Ctrl-click on two cells selects both (`data-selected`) and shows the bulk bar with
 * "2 selected".
 *
 * Tool calls go through the page's registry (`window.__chlorofil.registry`, or the element's
 * `commands`). Each block opens its own fresh context with empty storage and its own seed.
 * Usage: npm run test:e2e -- icons-layout-criteria   (env: ONLY=react|wc|icons|I1..I4 runs a whole flow;
 * E2E_SHELL=<host name of test/e2e/hosts.mjs>, DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  until,
  registryCall,
  stageOf,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("icons-layout-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const SHELLS = shellHosts();

/**
 * Whether a whole preview or icons flow on shell `kind` runs: no ONLY, or ONLY names the shell,
 * the flow (`source`) or one of its check ids.
 */
const wantFlow = (kind, source, ids) =>
  !ONLY || ONLY.has(kind) || ONLY.has(source) || ids.some((id) => ONLY.has(id));

const log = [];
const browser = await launch();

/** The `icons` stage layout (decision 209): one seeded flow per shell. */
async function iconsFlows() {
  /**
   * In-page helpers (`window.__il`): either shell's registry, queries through shadow roots, the
   * deep active element, the stage's icon layout (`icons()`: cell ids in order, the layout count,
   * the grid's column template, whether a "+N more" shows), and the source element of each view
   * transition started (`vt`: the card id of the element named `chlorofil-zoom` or of the button
   * inside it; the chrome marked `data-zoom-swap` carries its own names, decision 226).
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
    const layout = () => all('[data-layout="icons"]')[0] ?? null;
    const icons = () => {
      const root = layout();
      if (!root) return null;
      const grid = root.querySelector("[data-layout-icons]");
      const buttons = [...root.querySelectorAll("[data-layout-icons] button[data-chlorofil-card]")];
      return {
        ids: buttons.map((b) => b.getAttribute("data-chlorofil-card")),
        count: Number(root.getAttribute("data-layout-count")),
        boxes: buttons.filter((b) => b.querySelector('[data-size="icon"]')).length,
        columns: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").length : 0,
        more: [...root.querySelectorAll("p")].some((p) => /^\+\d+ more$/.test(p.textContent)),
      };
    };
    const cell = (id) =>
      layout()?.querySelector(`[data-layout-icons] button[data-chlorofil-card="${id}"]`)
        ?.parentElement ?? null;
    const vt = [];
    for (const proto of [Document.prototype, Element.prototype]) {
      const start = proto.startViewTransition;
      if (typeof start !== "function") continue;
      proto.startViewTransition = function (...args) {
        const named = all("*").find((el) => el.style?.viewTransitionName === "chlorofil-zoom");
        vt.push(
          named
            ? (named.getAttribute("data-chlorofil-card") ??
                named
                  .querySelector("button[data-chlorofil-card]")
                  ?.getAttribute("data-chlorofil-card") ??
                named.tagName)
            : null,
        );
        return start.apply(this, args);
      };
    }
    window.__il = { registry, all, active, icons, cell, vt };
  };

  const call = registryCall({ registry: "window.__il.registry()" });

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

  const icons = (page) => page.evaluate(() => window.__il.icons());

  /**
   * A drag of icon cell `src` onto icon cell `dst` at `xFrac` of its width (the right edge
   * reorders after it), by synthetic DragEvents through the shadow roots.
   */
  async function drag(page, src, dst, xFrac) {
    const r = await page.evaluate(
      ([src, dst, xFrac]) => {
        const s = window.__il.cell(src);
        const d = window.__il.cell(dst);
        if (!s || !d) return { error: `missing ${!s ? src : dst}` };
        const dt = new DataTransfer();
        const rect = d.getBoundingClientRect();
        const opts = {
          bubbles: true,
          cancelable: true,
          composed: true,
          dataTransfer: dt,
          clientX: rect.left + rect.width * xFrac,
          clientY: rect.top + rect.height / 2,
        };
        s.dispatchEvent(new DragEvent("dragstart", { ...opts, clientX: 0, clientY: 0 }));
        d.dispatchEvent(new DragEvent("dragenter", opts));
        const over = new DragEvent("dragover", opts);
        d.dispatchEvent(over);
        if (over.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
        s.dispatchEvent(new DragEvent("dragend", opts));
        return { accepted: over.defaultPrevented };
      },
      [src, dst, xFrac],
    );
    await frames(page, 3);
    return r;
  }

  let pageN = 0;

  /** A fresh context on `kind` with empty storage. */
  async function openShell(kind) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(() => {
      if (window.name === "__il_cleared__") return;
      localStorage.clear();
      window.name = "__il_cleared__";
    });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${kind}${++pageN}] `);
    await page.goto(`${BASE_URL}${hostPage(kind)}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__il?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await frames(page, 2);
    return { context, page };
  }

  /** Root's children: twelve containers "Icon 1" … "Icon 12" (K) and a note. */
  async function seed(page) {
    const kids = [];
    for (let i = 1; i <= 12; i++)
      kids.push(await create(page, "root", "container", { title: `Icon ${i}` }));
    const note = await create(page, "root", "note", { title: "A note" });
    return { kids, note };
  }

  async function checks(tag, page) {
    const t = await seed(page);
    await focus(page, "root");

    await call(page, "ui.settings.open", { cardId: "root" });
    const select = page.locator("[data-layout-picker] select").first();
    await select.waitFor({ timeout: 4000 });
    const options = await select
      .locator("option")
      .evaluateAll((els) => els.map((o) => [o.value, o.textContent]));
    await select.selectOption("icons");
    await page.keyboard.press("Escape");
    await frames(page, 3);
    const root = await get(page, "root");
    const shown = await until(async () => {
      const s = await icons(page);
      return s && [...t.kids, t.note].every((id) => s.ids.includes(id)) ? s : null;
    });
    R.record(
      `${tag} I1 the layout picker offers Icons; picking it stores layout "icons" and the stage shows every child of the root as an icon cell in several columns, no "+N more"`,
      options.some(([v, l]) => v === "icons" && l === "Icons") &&
        root?.data?.layout === "icons" &&
        !!shown &&
        shown.ids.length === shown.count &&
        shown.boxes === shown.ids.length &&
        shown.columns > 3 &&
        !shown.more,
      J({ options, layout: root?.data?.layout, shown }),
    );

    const target = t.kids[1];
    await page.evaluate(() => {
      window.__il.vt.length = 0;
    });
    await page.evaluate((id) => window.__il.cell(id)?.querySelector("button")?.click(), target);
    const opened = await until(async () => (await stageOf(page)) === target);
    const vt = await page.evaluate(() => [...window.__il.vt]);
    await frames(page, 6);
    await call(page, "workspace.nav.zoomOut", {});
    const back = await until(async () => {
      if ((await stageOf(page)) !== "root") return null;
      const a = await page.evaluate(() =>
        window.__il.active()?.getAttribute("data-chlorofil-card"),
      );
      return a === target ? a : null;
    });
    R.record(
      `${tag} I2 a click on an icon cell opens its card as a zoom from that cell; zooming out focuses the cell again`,
      !!opened && vt[0] === target && !!back,
      J({ opened: !!opened, vt, back }),
    );

    const [k1, , k3] = t.kids;
    const dragged = await drag(page, k1, k3, 0.95);
    const order = await until(async () => {
      const s = await icons(page);
      return s && s.ids.indexOf(k1) > s.ids.indexOf(k3) ? s.ids : null;
    });
    R.record(
      `${tag} I3 dragging an icon cell onto another's right edge reorders the root's children`,
      !!dragged?.accepted && !!order,
      J({ dragged, order: order?.slice(0, 4), k1, k3 }),
    );

    const [a, b] = [t.kids[4], t.kids[5]];
    for (const id of [a, b]) {
      await page.evaluate((i) => {
        const button = window.__il.cell(i)?.querySelector("button");
        button?.dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            composed: true,
            cancelable: true,
            ctrlKey: true,
          }),
        );
      }, id);
      await frames(page, 2);
    }
    const selected = await until(async () => {
      const s = await page.evaluate(
        ([a, b]) => ({
          cells: [a, b].map((id) => window.__il.cell(id)?.getAttribute("data-selected")),
          bar: window.__il.all("[data-bulk-bar]")[0]?.textContent ?? "",
          stage: window.__il
            .all("main[data-chlorofil-card]")[0]
            ?.getAttribute("data-chlorofil-card"),
        }),
        [a, b],
      );
      return s.cells.every((c) => c === "true") && s.bar.includes("2 selected") ? s : null;
    });
    R.record(
      `${tag} I4 Ctrl-click on two icon cells selects both and shows the bulk bar "2 selected"; the stage stays`,
      !!selected && selected.stage === "root",
      J({ selected }),
    );
  }
  for (const { id: kind } of SHELLS) {
    if (!wantFlow(kind, "icons", ["I1", "I2", "I3", "I4"])) continue;
    let c;
    try {
      c = await openShell(kind);
      await checks(kind, c.page);
    } catch (e) {
      R.record(
        `icons ${kind} setup/flow`,
        false,
        `threw: ${String(e?.message ?? e).split("\n")[0]}`,
      );
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

await iconsFlows();

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
