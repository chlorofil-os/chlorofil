/**
 * The `icons` stage layout (decision 209), one flow per shell; ONLY with a shell or a check id runs
 * that whole flow.
 */
import {
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  until,
  stageId,
  openStage,
  call,
  create,
  focus,
  getCard as get,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";
import { drag } from "./drag.mjs";

const R = createReporter("icons-layout-criteria");
const SHELLS = shellHosts();

const log = [];
const browser = await launch();

/**
 * In-page helpers (`window.__il`): the stage's icon layout (`icons()`: cell ids in order, the
 * layout count, the grid's column template, whether a "+N more" shows), and the source element of
 * each view transition started (`vt`: the card id of the element named `chlorofil-zoom` or of the
 * button inside it; the chrome marked `data-zoom-swap` carries its own names, decision 226).
 */
const PAGE_HELPERS = () => {
  const { all } = window.__e2e;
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
  window.__il = { icons, cell, vt };
};

const cell = (id) => `[data-layout-icons] button[data-chlorofil-card="${id}"]`;
const icons = (page) => page.evaluate(() => window.__il.icons());

const openShell = (kind) =>
  openStage(browser, {
    hash: hostPage(kind),
    viewport: { width: 1400, height: 900 },
    consoleLog: log,
    tag: kind,
    initScripts: [PAGE_HELPERS],
  });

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
  const opened = await until(async () => (await stageId(page)) === target);
  const vt = await page.evaluate(() => [...window.__il.vt]);
  await frames(page, 6);
  await call(page, "workspace.nav.zoomOut", {});
  const back = await until(async () => {
    if ((await stageId(page)) !== "root") return null;
    const a = await page.evaluate(() => window.__e2e.active()?.getAttribute("data-chlorofil-card"));
    return a === target ? a : null;
  });
  R.record(
    `${tag} I2 a click on an icon cell opens its card as a zoom from that cell; zooming out focuses the cell again`,
    !!opened && vt[0] === target && !!back,
    J({ opened: !!opened, vt, back }),
  );

  const [k1, , k3] = t.kids;
  const dragged = await drag(page, cell(k1), cell(k3), {
    xFrac: 0.95,
    srcIcon: true,
    dstIcon: true,
  });
  const order = await until(async () => {
    const s = await icons(page);
    return s && s.ids.indexOf(k1) > s.ids.indexOf(k3) ? s.ids : null;
  });
  R.record(
    `${tag} I3 dragging an icon cell onto another's right edge reorders the root's children`,
    !!dragged.prevented && !!order,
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
        bar: window.__e2e.all("[data-bulk-bar]")[0]?.textContent ?? "",
        stage: window.__e2e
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
for (const { id: kind } of SHELLS)
  await R.block(
    [kind, "icons", "I1", "I2", "I3", "I4"],
    () => openShell(kind),
    ({ page }) => checks(kind, page),
    `icons ${kind}`,
  );

consoleCheck(
  R,
  log.filter((l) => !/Failed to load resource/.test(l.text)),
);
await browser.close();
R.finish();
