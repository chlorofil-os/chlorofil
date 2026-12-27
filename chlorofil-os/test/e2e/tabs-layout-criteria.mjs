/**
 * The `tabs` layout on the stage (decisions 245, 261, 263; spec 03-views
 * §3.1, 10-shell-conformance §3.6). A stage container P in the `tabs` layout, children made and
 * changed through the command registry, read through the DOM contract only (`data-layout-tabs`,
 * `role="tablist"` + `data-tab-strip`, `role="tab"` + `data-card-id` / `data-layout-item`,
 * `data-tab-close`, `data-tab-more`, `role="tabpanel"` + `data-tab-panel`), so the suite runs on
 * any shell host (`suiteShell`, E2E_SHELL).
 *
 * L1 the strip: one tab per child in order, the first active (`layoutOptions.active` unset), ARIA
 * wiring between tab and panel, a close button per tab; L2 only the active child's full view is
 * mounted, in the panel; L3 a click activates and writes `layoutOptions.active`; L4 keys: ←/→ and
 * Home/End move the roving focus without activating, Enter and Space activate; L5 Delete on a
 * focused tab trashes that child (decision 261 default), the active tab stays; L6 × on the active
 * tab trashes it and activates its right neighbour, else its left; L7 `layoutOptions.close:
 * "delete"` deletes the closed child instead; L8 reorder: `workspace.card.move` and a tab dropped
 * on another tab's left edge reorder the strip, the active tab kept; L9 "+N": tabs past the strip's
 * width go to a menu button whose count is the hidden tabs, its menu lists them and activates one,
 * which then shows in the strip; L10 the new card button (decision 263): Plus in the strip adds a
 * child that becomes the active tab, `layoutOptions.newTab: false` hides it; L11 the active tab
 * survives a reload; L12 without a trash × asks as the shell's Delete does (05-shell §4.6), then
 * deletes, and `close: "delete"` deletes at once; L13 Plus activates only the card it added, also
 * through the link picker, and a cancelled picker activates nothing later.
 *
 * Runs on the dev server (BASE_URL, the one setup.mjs starts).
 * Usage: npm run test:e2e -- tabs-layout-criteria   (env: ONLY=L1,L2,..., DEBUG=1, E2E_SHELL=<host>)
 */
import {
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  J,
  untilWith,
  registryCall,
  appUrl,
  plusAdd,
  suiteShell,
} from "./lib.mjs";

await suiteShell(["react", "wc"]);
const R = createReporter("tabs-layout-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const STRIP = 'main [role="tablist"][data-tab-strip]';
const TAB = `${STRIP} [role="tab"]`;
const PANEL = 'main [role="tabpanel"][data-tab-panel]';

const log = [];
const browser = await launch();
const until = untilWith({ timeout: 4000 });
const REGISTRY =
  "window.__chlorofil?.registry ?? document.querySelector('chlorofil-workspace')?.commands";
const call = registryCall({ registry: REGISTRY, key: "s" });

/** A fresh context and page (empty storage) at `width`, the dev API ready. */
async function fresh(width = 1280) {
  const context = await browser.newContext({ viewport: { width, height: 800 } });
  const page = await context.newPage();
  captureConsole(page, log);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(appUrl(), { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 15000 },
  );
  return { context, page };
}

/** Creates a card through `workspace.card.create`; returns its id. */
async function create(page, parentId, title, type = "container", data) {
  const r = await call(page, "workspace.card.create", {
    parentId,
    title,
    type,
    ...(data === undefined ? {} : { data }),
  });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.s.id;
}

/**
 * A fresh page with a trash (closing a tab trashes, 05-shell §4.6) and container P in the `tabs`
 * layout (`options` its `layoutOptions`) under the root holding `titles` as children, P on the
 * stage and its strip drawn. With `trash: false` the workspace has no trash.
 */
async function tabsStage({ titles = ["One", "Two", "Three"], options, width, trash = true } = {}) {
  const { context, page } = await fresh(width);
  const { s: root } = await call(page, "workspace.card.list", { parentId: "root" });
  const own = (root?.cards ?? []).find((c) => c.meta?.type === "trash");
  if (trash && !own) await create(page, "root", "Trash", "trash");
  if (!trash && own) await call(page, "workspace.card.delete", { cardId: own.meta.id });
  const data = { layout: "tabs", ...(options ? { layoutOptions: options } : {}) };
  const p = await create(page, "root", "Tabbed", "container", data);
  const ids = [];
  for (const t of titles) ids.push(await create(page, p, t));
  await call(page, "workspace.nav.focus", { cardId: p });
  await until(async () => (await tabIds(page)).length > 0);
  await frames(page, 2);
  return { context, page, p, ids };
}

/** The tabs in the strip, in order: shown card id, layout item, selected, tabindex, ids. */
const tabs = (page) =>
  page.locator(TAB).evaluateAll((els) =>
    els.map((e) => ({
      card: e.getAttribute("data-card-id"),
      item: e.getAttribute("data-layout-item"),
      selected: e.getAttribute("aria-selected"),
      tabindex: e.getAttribute("tabindex"),
      id: e.id,
      controls: e.getAttribute("aria-controls"),
      close: e.querySelectorAll("[data-tab-close]").length,
    })),
  );
const tabIds = async (page) => (await tabs(page)).map((t) => t.card);
/** The shown card id of the selected tab, or null. */
const selected = async (page) =>
  (await tabs(page)).find((t) => t.selected === "true")?.card ?? null;
/** The panel's card id, id and label. */
const panel = (page) =>
  page
    .locator(PANEL)
    .first()
    .evaluate((e) => ({
      card: e.getAttribute("data-tab-panel"),
      id: e.id,
      labelledBy: e.getAttribute("aria-labelledby"),
    }))
    .catch(() => null);
/** The `data-tab-panel` of the panel once it names `id` (polls), else the last read. */
const panelOn = async (page, id) =>
  (await until(async () => ((await panel(page))?.card === id ? id : null))) ??
  (await panel(page))?.card ??
  null;
/** The shown card id of the focused element (through shadow roots) when it is a tab. */
const focusedTab = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el?.getAttribute("role") === "tab" ? el.getAttribute("data-card-id") : null;
  });
/** P's stored `layoutOptions`, through `workspace.card.get`. */
const stored = async (page, p) =>
  (await call(page, "workspace.card.get", { cardId: p })).s?.data?.layoutOptions ?? {};
/** Whether `id` sits in a bin (`workspace.card.restore` is callable). */
const binned = (page, id) =>
  page.evaluate(
    ([id, expr]) => (0, eval)(expr).checkCall("workspace.card.restore", { cardId: id }, "ui"),
    [id, REGISTRY],
  );
const exists = async (page, id) =>
  !(await call(page, "workspace.card.get", { cardId: id })).isError;
const tab = (page, id) => page.locator(`${TAB}[data-card-id="${id}"]`);

async function criterion(id, body) {
  if (!want(id)) return;
  try {
    await body();
  } catch (e) {
    R.record(
      `${id} (threw)`,
      false,
      String(e?.stack ?? e)
        .split("\n")
        .slice(0, 3)
        .join(" | "),
    );
  }
}

await criterion("L1", async () => {
  const { context, page, p, ids } = await tabsStage();
  const root = await page
    .locator("main [data-layout-tabs]")
    .first()
    .evaluate((e) => ({
      layout: e.getAttribute("data-layout"),
      count: e.getAttribute("data-layout-count"),
    }))
    .catch(() => null);
  const strip = await page
    .locator(STRIP)
    .first()
    .getAttribute("aria-orientation")
    .catch(() => null);
  const list = await tabs(page);
  const pn = await panel(page);
  const first = list[0];
  R.record(
    "L1 strip: data-layout tabs + data-layout-tabs root, a horizontal tablist with one tab per child in order (data-card-id = data-layout-item = the child), the first selected while layoutOptions.active is unset, a close button in each tab; the tabpanel names the first child, labelled by its tab, which controls it",
    root?.layout === "tabs" &&
      root?.count === "3" &&
      strip === "horizontal" &&
      J(list.map((t) => t.card)) === J(ids) &&
      list.every((t) => t.item === t.card && t.close === 1) &&
      J(list.map((t) => t.selected)) === J(["true", "false", "false"]) &&
      pn?.card === ids[0] &&
      !!first?.id &&
      pn?.labelledBy === first.id &&
      list.every((t) => t.controls === pn?.id) &&
      (await stored(page, p)).active === undefined,
    J({ root, strip, list, pn }),
  );
  await context.close();
});

await criterion("L2", async () => {
  const { context, page, ids } = await tabsStage();
  const views = await page.evaluate((ids) => {
    const roots = [document];
    for (let i = 0; i < roots.length; i++)
      for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
    const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
    return ids.map((id) => ({
      full: all(`[data-chlorofil-card="${id}"][data-size="full"]`).length,
      inPanel: all(`[data-tab-panel="${id}"] [data-chlorofil-card="${id}"][data-size="full"]`)
        .length,
    }));
  }, ids);
  R.record(
    "L2 only the active child's full view is mounted, inside the tabpanel; the other children have none",
    views[0]?.full === 1 && views[0]?.inPanel === 1 && views.slice(1).every((v) => v.full === 0),
    J(views),
  );
  await context.close();
});

await criterion("L3", async () => {
  const { context, page, p, ids } = await tabsStage();
  await tab(page, ids[1]).click();
  const shown = await panelOn(page, ids[1]);
  const sel = await selected(page);
  const roving = (await tabs(page)).map((t) => t.tabindex);
  const opts = await until(async () => {
    const o = await stored(page, p);
    return o.active === ids[1] ? o : null;
  });
  R.record(
    "L3 a click on a tab activates it: aria-selected and the roving tabindex move to it, the panel shows that child, layoutOptions.active is written",
    sel === ids[1] && shown === ids[1] && J(roving) === J(["-1", "0", "-1"]) && !!opts,
    J({ sel, shown, roving, opts: opts ?? (await stored(page, p)) }),
  );
  await context.close();
});

await criterion("L4", async () => {
  const { context, page, ids } = await tabsStage({ titles: ["One", "Two", "Three", "Four"] });
  await tab(page, ids[0]).focus();
  const steps = [];
  const press = async (key) => {
    await page.keyboard.press(key);
    await frames(page, 2);
    steps.push({ key, focus: await focusedTab(page), sel: await selected(page) });
  };
  await press("ArrowRight");
  await press("ArrowRight");
  await press("ArrowLeft");
  await press("End");
  await press("Enter");
  await press("Home");
  await press(" ");
  await press("ArrowRight");
  await press("ArrowRight");
  await press("Enter");
  const shown = await panelOn(page, ids[2]);
  const expected = [
    [ids[1], ids[0]],
    [ids[2], ids[0]],
    [ids[1], ids[0]],
    [ids[3], ids[0]],
    [ids[3], ids[3]],
    [ids[0], ids[3]],
    [ids[0], ids[0]],
    [ids[1], ids[0]],
    [ids[2], ids[0]],
    [ids[2], ids[2]],
  ];
  R.record(
    "L4 keys in the strip: ←/→ move the focus to the previous / next tab and Home/End to the first / last without activating; Enter and Space activate the focused tab",
    expected.every(([focus, sel], i) => steps[i]?.focus === focus && steps[i]?.sel === sel) &&
      shown === ids[2],
    J({ steps, shown }),
  );
  await context.close();
});

await criterion("L5", async () => {
  const { context, page, ids } = await tabsStage();
  await tab(page, ids[0]).focus();
  await page.keyboard.press("ArrowRight");
  await frames(page, 2);
  const focus = await focusedTab(page);
  await page.keyboard.press("Delete");
  await until(async () => !(await tabIds(page)).includes(ids[1]));
  const left = await tabIds(page);
  const sel = await selected(page);
  const bin = await binned(page, ids[1]);
  R.record(
    "L5 Delete on a focused tab (not the active one) closes it: the child goes to the trash (decision 261), its tab leaves the strip, the active tab stays",
    focus === ids[1] && J(left) === J([ids[0], ids[2]]) && sel === ids[0] && bin === true,
    J({ focus, left, sel, bin }),
  );
  await context.close();
});

await criterion("L6", async () => {
  const { context, page, ids } = await tabsStage({ titles: ["One", "Two", "Three", "Four"] });
  await tab(page, ids[1]).click();
  await panelOn(page, ids[1]);
  await tab(page, ids[1]).locator("[data-tab-close]").click();
  await until(async () => !(await tabIds(page)).includes(ids[1]));
  const right = { left: await tabIds(page), sel: await selected(page) };
  right.shown = await panelOn(page, ids[2]);
  right.bin = await binned(page, ids[1]);
  await tab(page, ids[3]).click();
  await panelOn(page, ids[3]);
  await tab(page, ids[3]).locator("[data-tab-close]").click();
  await until(async () => !(await tabIds(page)).includes(ids[3]));
  const last = { left: await tabIds(page), sel: await selected(page) };
  last.shown = await panelOn(page, ids[2]);
  R.record(
    "L6 × on the active tab trashes the child and activates its right neighbour; on the last tab, its left neighbour",
    J(right.left) === J([ids[0], ids[2], ids[3]]) &&
      right.sel === ids[2] &&
      right.shown === ids[2] &&
      right.bin === true &&
      J(last.left) === J([ids[0], ids[2]]) &&
      last.sel === ids[2] &&
      last.shown === ids[2],
    J({ right, last }),
  );
  await context.close();
});

await criterion("L7", async () => {
  const { context, page, ids } = await tabsStage({ options: { close: "delete" } });
  await tab(page, ids[0]).locator("[data-tab-close]").click();
  await until(async () => !(await exists(page, ids[0])));
  const left = await tabIds(page);
  const gone = !(await exists(page, ids[0]));
  R.record(
    'L7 layoutOptions.close "delete": closing a tab deletes the child (not left in the trash)',
    J(left) === J([ids[1], ids[2]]) && gone && (await selected(page)) === ids[1],
    J({ left, gone }),
  );
  await context.close();
});

/**
 * A synthetic HTML5 drag of the tab `from` dropped at `xFrac` of the tab `to` (as
 * drag-drop-criteria).
 */
const dropTab = (page, from, to, xFrac) =>
  page.evaluate(
    async ([from, to, xFrac]) => {
      const raf = () => new Promise((f) => requestAnimationFrame(f));
      const roots = [document];
      for (let i = 0; i < roots.length; i++)
        for (const el of roots[i].querySelectorAll("*"))
          if (el.shadowRoot) roots.push(el.shadowRoot);
      const find = (id) =>
        roots
          .flatMap((r) => [...r.querySelectorAll(`[role="tab"][data-card-id="${id}"]`)])
          .find((e) => e.closest("main"));
      const s = find(from);
      const d = find(to);
      if (!s || !d) return { error: "missing tab" };
      const dt = new DataTransfer();
      const effects = { dropEffect: "none", effectAllowed: "none" };
      for (const key of Object.keys(effects)) {
        Object.defineProperty(dt, key, {
          get: () => effects[key],
          set: (v) => {
            effects[key] = v;
          },
        });
      }
      const base = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt };
      const draggable = s.draggable;
      const calls = [];
      const onCall = (e) => calls.push(e.detail);
      document.addEventListener("chlorofil-tool-called", onCall);
      s.dispatchEvent(new DragEvent("dragstart", { ...base, clientX: 0, clientY: 0 }));
      await raf();
      await raf();
      const rect = d.getBoundingClientRect();
      const opts = {
        ...base,
        clientX: rect.left + rect.width * xFrac,
        clientY: rect.top + rect.height / 2,
      };
      const over = new DragEvent("dragover", opts);
      d.dispatchEvent(over);
      await raf();
      if (over.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(new DragEvent("dragend", opts));
      await raf();
      await raf();
      document.removeEventListener("chlorofil-tool-called", onCall);
      return { draggable, accepted: over.defaultPrevented, calls };
    },
    [from, to, xFrac],
  );

await criterion("L8", async () => {
  const { context, page, p, ids } = await tabsStage();
  await tab(page, ids[1]).click();
  await panelOn(page, ids[1]);
  const moved = await call(page, "workspace.card.move", {
    cardId: ids[2],
    newParentId: p,
    index: 0,
  });
  await until(async () => (await tabIds(page))[0] === ids[2]);
  const byTool = { order: await tabIds(page), sel: await selected(page), err: moved.isError };
  R.record(
    "L8a workspace.card.move reorders the strip (orderKey order); the active tab stays active",
    !byTool.err && J(byTool.order) === J([ids[2], ids[0], ids[1]]) && byTool.sel === ids[1],
    J(byTool),
  );
  const drop = await dropTab(page, ids[1], ids[2], 0.08);
  await until(async () => (await tabIds(page))[0] === ids[1]);
  const byDrag = { drop, order: await tabIds(page), sel: await selected(page) };
  R.record(
    "L8b a tab dragged onto another tab's left edge is dropped before it (spec 03-views §3.1 reorder by drag and drop); the active tab stays active",
    drop?.draggable === true &&
      drop?.accepted === true &&
      J(byDrag.order) === J([ids[1], ids[2], ids[0]]) &&
      byDrag.sel === ids[1],
    J(byDrag),
  );
  await context.close();
});

await criterion("L9", async () => {
  const titles = Array.from({ length: 16 }, (_, i) => `Overflowing tab ${String(i + 1)}`);
  const { context, page, ids } = await tabsStage({ titles, width: 1024 });
  const more = page.locator(`${STRIP} [data-tab-more]`);
  await more.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
  const shown = await tabIds(page);
  const count = Number(await more.getAttribute("data-tab-more").catch(() => NaN));
  const text = ((await more.textContent().catch(() => "")) ?? "").trim();
  const hidden = ids.filter((id) => !shown.includes(id));
  await more.click();
  const menu = page.getByRole("menu");
  await menu.waitFor({ state: "visible", timeout: 3000 }).catch(() => {});
  const items = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  const pick = items.at(-1);
  if (pick) await menu.getByRole("menuitem", { name: pick, exact: true }).click();
  const target = ids[titles.indexOf(pick)];
  const sel = await until(async () => ((await selected(page)) === target ? target : null));
  const after = await tabIds(page);
  const inPanel = await panelOn(page, target);
  R.record(
    `L9 "+N": tabs past the strip's width go to a menu button (data-tab-more = N, text "+N") whose menu lists the N hidden tabs by title; choosing one activates it and its tab shows in the strip`,
    shown.length > 0 &&
      shown.length < ids.length &&
      count === ids.length - shown.length &&
      text === `+${String(count)}` &&
      items.length === count &&
      J(items.slice().sort()) === J(hidden.map((id) => titles[ids.indexOf(id)]).sort()) &&
      sel === target &&
      after.includes(target) &&
      inPanel === target,
    J({ shown: shown.length, count, text, items, pick, sel, after: after.length, inPanel }),
  );
  await context.close();
});

await criterion("L10", async () => {
  const { context, page, p, ids } = await tabsStage();
  const strip = page.locator(STRIP).first();
  await plusAdd(page, strip);
  await until(async () => (await tabIds(page)).length === 4);
  const list = await tabIds(page);
  const added = list.find((id) => !ids.includes(id));
  const sel = await until(async () => ((await selected(page)) === added ? added : null));
  R.record(
    "L10a the new card button (decision 263): Plus in the strip after the tabs adds a child, which becomes the active tab",
    list.length === 4 && list.at(-1) === added && !!added && sel === added,
    J({ list, added, sel }),
  );
  const before = await strip.getByRole("button", { name: /^Add\b/ }).count();
  await call(page, "workspace.card.setData", {
    cardId: p,
    data: { layout: "tabs", layoutOptions: { newTab: false } },
  });
  await until(async () => (await strip.getByRole("button", { name: /^Add\b/ }).count()) === 0);
  const after = await strip.getByRole("button", { name: /^Add\b/ }).count();
  R.record(
    "L10b layoutOptions.newTab: false hides the strip's new card button",
    before === 1 && after === 0,
    J({ before, after }),
  );
  await context.close();
});

await criterion("L11", async () => {
  const { context, page, p, ids } = await tabsStage();
  await tab(page, ids[2]).click();
  await until(async () => (await stored(page, p)).active === ids[2]);
  await frames(page, 4);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 15000 },
  );
  await until(async () => (await tabIds(page)).length === 3);
  const stage = await page.locator("main").first().getAttribute("data-chlorofil-card");
  const sel = await selected(page);
  const shown = await panelOn(page, ids[2]);
  R.record(
    "L11 after a reload the stored layoutOptions.active is the active tab and the panel shows it",
    stage === p && sel === ids[2] && shown === ids[2],
    J({ stage, sel, shown }),
  );
  await context.close();
});

await criterion("L12", async () => {
  const { context, page, ids } = await tabsStage({ trash: false });
  await create(page, ids[1], "Inside");
  await tab(page, ids[1]).click();
  await panelOn(page, ids[1]);
  await tab(page, ids[1]).locator("[data-tab-close]").click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog")).first();
  await dialog.waitFor({ state: "visible", timeout: 4000 }).catch(() => {});
  const asked = await dialog.isVisible();
  const kept = await tabIds(page);
  if (asked) await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await until(async () => !(await exists(page, ids[1])));
  const shown = await panelOn(page, ids[2]);
  const after = { left: await tabIds(page), shown, sel: await selected(page) };
  R.record(
    "L12a without a trash, × on a tab asks as the shell's Delete does (05-shell §4.6); confirmed, the child is deleted and its right neighbour is active",
    asked &&
      J(kept) === J(ids) &&
      J(after.left) === J([ids[0], ids[2]]) &&
      after.sel === ids[2] &&
      after.shown === ids[2],
    J({ asked, kept, after }),
  );
  await context.close();
  const other = await tabsStage({ trash: false, options: { close: "delete" } });
  await create(other.page, other.ids[0], "Inside");
  await tab(other.page, other.ids[0]).locator("[data-tab-close]").click();
  await until(async () => !(await exists(other.page, other.ids[0])));
  const left = await tabIds(other.page);
  R.record(
    'L12b without a trash, layoutOptions.close "delete" deletes the child at once',
    J(left) === J(other.ids.slice(1)),
    J({ left }),
  );
  await other.context.close();
});

await criterion("L13", async () => {
  const { context, page, p, ids } = await tabsStage();
  const target = await create(page, "root", "L13 target");
  const dialog = page.locator("dialog:not([data-exit-copy])[open]");
  const linkFromPlus = async () => {
    await plusAdd(page, page.locator(STRIP).first(), "Link to existing card…");
    await dialog.locator(`[data-picker-id="${target}"]`).waitFor({ timeout: 5000 });
  };
  await linkFromPlus();
  await page.keyboard.press("Escape");
  await until(async () => (await dialog.count()) === 0);
  const other = await create(page, p, "L13 from elsewhere");
  await until(async () => (await tabIds(page)).includes(other));
  await frames(page, 10);
  const afterCancel = await selected(page);
  await linkFromPlus();
  await dialog.locator(`[data-picker-id="${target}"]`).click();
  const linked = await until(async () => {
    const id = (await stored(page, p)).active;
    return id && ![...ids, other].includes(id) ? id : null;
  });
  const active = (await tabs(page)).find((t) => t.selected === "true")?.item ?? null;
  R.record(
    "L13 Plus activates only the card it added: a cancelled link picker leaves the active tab alone when a card arrives later; a chosen link becomes the active tab",
    afterCancel === ids[0] && !!linked && active === linked,
    J({ first: ids[0], other, afterCancel, linked, active }),
  );
  await context.close();
});

consoleCheck(R, log);
await browser.close();
R.finish();
