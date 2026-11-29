/**
 * Dock tabs (decisions 246, 247, 261–263; spec 05-shell §1.4, 03-views
 * §3.1, 07-commands §5.3, 10-shell-conformance §3.3, §3.6). Each dock slot holds a dock card in
 * the `tabs` layout; docking X adds a tab (a link to X) and activates it. Driven through the
 * command registry (`ui.card.dock`, `ui.card.undock`, `ui.dock.activate`, `ui.assistant.open`,
 * `workspace.card.trash`) and user input, read through the DOM contract only
 * (`aside[data-docked-card]` + `data-dock-position`, the tab strip hooks of §3.6), so the suite
 * runs on any shell host with a dock (`suiteShell`, E2E_SHELL). The bottom slot is the host's
 * `?dock=bottom` (mount option `dock: { bottom: true }`).
 *
 * D1 one docked card: no strip, the dock's title bar is that card's (title, number, card menu;
 * decision 262), then a second and third dock add tabs (links: `data-layout-item` is not the card),
 * the last one active, the title bar "Dock", no new card button (decision 263), placeholder tiles
 * on the stage; D3 switching: a click, ←/→ + Enter, `ui.dock.activate`, docking a docked card again
 * and opening it (`workspace.nav.focus`) activate its tab without adding one; D4 reorder: a tab
 * dropped on another tab's left edge goes before it, the shown card kept; D5 closing: × on the
 * active tab undocks it and activates the right neighbour (the left at the end), Delete undocks the
 * focused tab, the title bar's Undock undocks the active tab only (07-commands §5.3); D6 the last
 * tab closed closes the slot; D7 moving between slots: docking a side tab to the bottom moves its
 * link, the side's last tab moved closes the side slot; D8 tabs, order, active tab and slot survive
 * a reload; D9 trashing X drops its tab: the active one → the right neighbour (else the left),
 * another one leaves the active tab, the last one closes the slot; D10 `ui.assistant.open` docks
 * the assistant as an ordinary tab, active, beside the others.
 *
 * Runs on the dev server (BASE_URL, the one setup.mjs starts).
 * Usage: npm run test:e2e -- dock-tabs-criteria   (env: ONLY=D1,D3,..., DEBUG=1, E2E_SHELL=<host>)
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
  suiteShell,
} from "./lib.mjs";

await suiteShell(["react", "wc"]);
const R = createReporter("dock-tabs-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const DOCK = "aside[data-docked-card]";
const sideDock = `${DOCK}[data-dock-position="side"]`;
const bottomDock = `${DOCK}[data-dock-position="bottom"]`;

const log = [];
const browser = await launch();
const until = untilWith({ timeout: 4000 });
const REGISTRY =
  "window.__chlorofil?.registry ?? document.querySelector('chlorofil-workspace')?.commands";
const call = registryCall({ registry: REGISTRY, key: "s" });

/** A fresh context and page (empty storage; `bottom`: the bottom slot too), the dev API ready. */
async function fresh({ bottom = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  captureConsole(page, log);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(appUrl(bottom ? "?dock=bottom" : ""), { waitUntil: "load" });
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
async function create(page, parentId, title, type = "container") {
  const r = await call(page, "workspace.card.create", { parentId, title, type });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.s.id;
}

/**
 * A fresh page with a trash and folder P under the root holding the containers `titles`, P on
 * the stage, the side dock at its widest (640px, so four short tabs fit without "+N").
 */
async function workspace({ titles = ["Ann", "Bo", "Cy", "Di"], bottom } = {}) {
  const { context, page } = await fresh({ bottom });
  await ensureTrash(page);
  await call(page, "ui.dock.setWidth", { width: 640 });
  const p = await create(page, "root", "Folder P");
  const ids = [];
  for (const t of titles) ids.push(await create(page, p, t));
  await call(page, "workspace.nav.focus", { cardId: p });
  await frames(page, 2);
  return { context, page, p, ids };
}

/** Adds a trash under the root unless the workspace has one (Delete needs it, 05-shell §4.6). */
async function ensureTrash(page) {
  const { s } = await call(page, "workspace.card.list", { parentId: "root" });
  if (!(s?.cards ?? []).some((c) => c.meta?.type === "trash")) {
    await create(page, "root", "Trash", "trash");
  }
}

/** Docks `ids` in order into `position` (default slot when unset); throws on a refusal. */
async function dock(page, ids, position) {
  for (const cardId of ids) {
    const r = await call(page, "ui.card.dock", { cardId, ...(position ? { position } : {}) });
    if (r.isError) throw new Error(`dock ${cardId}: ${r.text}`);
  }
  await frames(page, 2);
}

/**
 * Every dock frame: its position, the card it shows, its tabs (shown card, layout item,
 * selected, close buttons), the panel, the first H2, number and card menu button, the strip's Add
 * buttons.
 */
const docks = (page) =>
  page.locator(DOCK).evaluateAll((asides) =>
    asides.map((a) => {
      const deep = (sel) => {
        const roots = [a];
        for (let i = 0; i < roots.length; i++)
          for (const el of roots[i].querySelectorAll("*"))
            if (el.shadowRoot) roots.push(el.shadowRoot);
        return roots.flatMap((r) => [...r.querySelectorAll(sel)]);
      };
      const strip = deep('[role="tablist"][data-tab-strip]')[0] ?? null;
      const tabs = deep('[role="tablist"][data-tab-strip] [role="tab"]');
      const panel = deep("[data-tab-panel]")[0] ?? null;
      const attr = (e, name) => e?.getAttribute(name) ?? null;
      return {
        position: attr(a, "data-dock-position"),
        docked: attr(a, "data-docked-card"),
        strip: !!strip,
        tabs: tabs.map((t) => attr(t, "data-card-id")),
        items: tabs.map((t) => attr(t, "data-layout-item")),
        selected: tabs
          .filter((t) => attr(t, "aria-selected") === "true")
          .map((t) => attr(t, "data-card-id")),
        closes: tabs.filter((t) => t.querySelector("[data-tab-close]")).length,
        panel: attr(panel, "data-tab-panel"),
        panelRole: attr(panel, "role"),
        heading: deep("h2")[0]?.textContent?.trim() ?? null,
        number: deep("[data-card-number]")[0]?.textContent?.trim() ?? null,
        menu: attr(deep("[data-card-menu-button]")[0], "data-card-menu-button"),
        adds: strip
          ? [...strip.querySelectorAll("button")].filter((b) =>
              /^Add\b/.test(b.getAttribute("aria-label") ?? b.textContent ?? ""),
            ).length
          : 0,
      };
    }),
  );
/** The dock frame of `position` (default `side`), or null. */
const slot = async (page, position = "side") =>
  (await docks(page)).find((d) => d.position === position) ?? null;
/** Polls until `pred(slot)` holds for the `position` slot (null when the slot is gone). */
const slotUntil = async (page, pred, position = "side") =>
  (await until(async () => {
    const s = await slot(page, position);
    return pred(s) ? { s } : null;
  })) ?? { s: await slot(page, position) };
const tab = (page, id, frame = DOCK) => page.locator(`${frame} [role="tab"][data-card-id="${id}"]`);
/** The stage tiles of `ids` that are dock placeholders (`data-docked-tile`). */
const placeholders = (page, ids) =>
  page.evaluate((ids) => {
    const roots = [document];
    for (let i = 0; i < roots.length; i++)
      for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
    const all = (sel) => roots.flatMap((r) => [...r.querySelectorAll(sel)]);
    const inMain = (e) => {
      for (let cur = e; cur; cur = cur.getRootNode()?.host) if (cur.closest?.("main")) return true;
      return false;
    };
    return ids.filter((id) =>
      all(`[data-chlorofil-card="${id}"]`).some(
        (e) => inMain(e) && (e.matches("[data-docked-tile]") || e.closest("[data-docked-tile]")),
      ),
    );
  }, ids);
const stageCard = (page) => page.locator("main").first().getAttribute("data-chlorofil-card");
/** The shown card id of the focused element (through shadow roots) when it is a tab. */
const focusedTab = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el?.getAttribute("role") === "tab" ? el.getAttribute("data-card-id") : null;
  });
const refusal = (page, name, args) =>
  page.evaluate(
    ([n, a, expr]) => {
      const r = (0, eval)(expr).checkCall(n, a, "ui");
      return r === true ? true : r.code;
    },
    [name, args, REGISTRY],
  );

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

await criterion("D1", async () => {
  const { context, page, ids } = await workspace();
  const [a, b, c] = ids;
  await dock(page, [a]);
  const { s: one } = await slotUntil(page, (s) => s?.docked === a);
  const number = (await call(page, "workspace.card.get", { cardId: a })).s?.meta?.number;
  R.record(
    "D1a one docked card: no tab strip, the card's view only; the dock's title bar is that card's (H2 title, number, card menu; decision 262)",
    one?.docked === a &&
      !one.strip &&
      one.panelRole !== "tabpanel" &&
      one.heading === "Ann" &&
      !!number &&
      one.number === String(number) &&
      one.menu === a,
    J({ one, number }),
  );
  await dock(page, [b, c]);
  const { s: three } = await slotUntil(page, (s) => s?.tabs.length === 3);
  const marked = await placeholders(page, [a, b, c, ids[3]]);
  R.record(
    "D1b docking two more adds a tab each (data-card-id the docked card, data-layout-item its link), the last docked active and shown; the title bar reads \"Dock\"; no new card button in a dock's strip (decision 263); each docked card's stage tile is a placeholder",
    three?.docked === c &&
      J(three.tabs) === J([a, b, c]) &&
      three.items.every((it, i) => !!it && it !== three.tabs[i]) &&
      new Set(three.items).size === 3 &&
      J(three.selected) === J([c]) &&
      three.panel === c &&
      three.panelRole === "tabpanel" &&
      three.closes === 3 &&
      three.heading === "Dock" &&
      three.adds === 0 &&
      J(marked) === J([a, b, c]),
    J({ three, marked }),
  );
  await context.close();
});

await criterion("D3", async () => {
  const { context, page, p, ids } = await workspace();
  const [a, b, c] = ids;
  await dock(page, [a, b, c]);
  await tab(page, a).click();
  const { s: click } = await slotUntil(page, (s) => s?.docked === a);
  await call(page, "ui.dock.activate", { cardId: b });
  const { s: tool } = await slotUntil(page, (s) => s?.docked === b);
  await tab(page, b).focus();
  await page.keyboard.press("ArrowRight");
  await frames(page, 2);
  const focus = await focusedTab(page);
  await page.keyboard.press("Enter");
  const { s: keys } = await slotUntil(page, (s) => s?.docked === c);
  R.record(
    "D3a switching tabs: a click, ui.dock.activate and ←/→ + Enter each make that tab active (aria-selected) and the dock shows its card (data-docked-card, panel)",
    click?.docked === a &&
      J(click.selected) === J([a]) &&
      click.panel === a &&
      tool?.docked === b &&
      tool.panel === b &&
      focus === c &&
      keys?.docked === c &&
      J(keys.selected) === J([c]),
    J({ click, tool, focus, keys }),
  );
  await dock(page, [a]);
  const { s: again } = await slotUntil(page, (s) => s?.docked === a);
  await call(page, "workspace.nav.focus", { cardId: b });
  const { s: opened } = await slotUntil(page, (s) => s?.docked === b);
  const stage = await stageCard(page);
  R.record(
    "D3b docking a docked card again activates its tab (no second tab); opening a docked card (workspace.nav.focus) activates its tab and keeps the stage",
    again?.docked === a &&
      J(again.tabs) === J([a, b, c]) &&
      opened?.docked === b &&
      J(opened.tabs) === J([a, b, c]) &&
      stage === p,
    J({ again, opened, stage }),
  );
  await context.close();
});

/** A synthetic HTML5 drag of the dock tab `from` dropped at `xFrac` of the dock tab `to`. */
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
          .find((e) => e.closest("aside[data-docked-card]"));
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

await criterion("D4", async () => {
  const { context, page, p, ids } = await workspace();
  const [a, b, c] = ids;
  await dock(page, [a, b, c]);
  await slotUntil(page, (s) => s?.tabs.length === 3);
  const drop = await dropTab(page, c, a, 0.08);
  const { s } = await slotUntil(page, (s) => s?.tabs[0] === c);
  const stage = await stageCard(page);
  const parents = await Promise.all(
    [a, b, c].map(async (id) => {
      const path = (await call(page, "workspace.card.get", { cardId: id })).s?.path ?? [];
      return path.at(-1)?.id ?? null;
    }),
  );
  R.record(
    "D4 reorder: a dock tab dropped on another tab's left edge goes before it; the shown card, the stage and the docked cards' places stay",
    drop?.draggable === true &&
      drop?.accepted === true &&
      J(s?.tabs) === J([c, a, b]) &&
      s?.docked === c &&
      stage === p &&
      parents.every((id) => id === p),
    J({ drop, s, stage, parents }),
  );
  await context.close();
});

await criterion("D5", async () => {
  const { context, page, ids } = await workspace();
  const [a, b, c, d] = ids;
  await dock(page, [a, b, c, d]);
  await call(page, "ui.dock.activate", { cardId: b });
  await slotUntil(page, (s) => s?.docked === b);
  await tab(page, b).locator("[data-tab-close]").click();
  const { s: right } = await slotUntil(page, (s) => s?.tabs.length === 3);
  const tile = await placeholders(page, [b]);
  R.record(
    "D5a × on the active tab undocks that card (its stage tile is no placeholder) and activates its right neighbour",
    J(right?.tabs) === J([a, c, d]) && right?.docked === c && tile.length === 0,
    J({ right, tile }),
  );
  await call(page, "ui.dock.activate", { cardId: d });
  await slotUntil(page, (s) => s?.docked === d);
  await tab(page, d).locator("[data-tab-close]").click();
  const { s: left } = await slotUntil(page, (s) => s?.tabs.length === 2);
  R.record(
    "D5b × on the active last tab activates its left neighbour",
    J(left?.tabs) === J([a, c]) && left?.docked === c,
    J(left),
  );
  await dock(page, [b]);
  await slotUntil(page, (s) => s?.tabs.length === 3);
  await tab(page, b).focus();
  await page.keyboard.press("Home");
  await frames(page, 2);
  await page.keyboard.press("Delete");
  const { s: del } = await slotUntil(page, (s) => s?.tabs.length === 2);
  R.record(
    "D5c Delete on a focused tab undocks that card; the active tab stays",
    J(del?.tabs) === J([c, b]) && del?.docked === b,
    J(del),
  );
  await page.locator(DOCK).getByRole("button", { name: "Undock", exact: true }).first().click();
  const { s: undock } = await slotUntil(page, (s) => s?.tabs.length !== 2);
  R.record(
    "D5d the title bar's Undock undocks the active tab only (07-commands §5.3, 05-shell §1.4); one card left shows without a strip",
    undock?.docked === c && !undock.strip && undock.heading === "Cy",
    J(undock),
  );
  await context.close();
});

await criterion("D6", async () => {
  const { context, page, p, ids } = await workspace();
  const [a, b] = ids;
  await dock(page, [a, b]);
  await slotUntil(page, (s) => s?.tabs.length === 2);
  await tab(page, b).locator("[data-tab-close]").click();
  await slotUntil(page, (s) => s?.docked === a && !s.strip);
  await page.locator(DOCK).getByRole("button", { name: "Undock", exact: true }).first().click();
  const gone = await until(async () => (await page.locator(DOCK).count()) === 0);
  const refused = await refusal(page, "ui.card.undock", {});
  const marked = await placeholders(page, [a, b]);
  const stage = await stageCard(page);
  R.record(
    "D6 closing the last tab closes the slot: no dock frame, ui.card.undock refused, no placeholder tiles, the stage on the cards' parent",
    gone === true && refused !== true && marked.length === 0 && stage === p,
    J({ gone, refused, marked, stage }),
  );
  await context.close();
});

await criterion("D7", async () => {
  const { context, page, ids } = await workspace({ bottom: true });
  const [a, b, c] = ids;
  await dock(page, [a, b]);
  await dock(page, [c], "bottom");
  await slotUntil(page, (s) => s?.docked === c, "bottom");
  await dock(page, [b], "bottom");
  const { s: bottom } = await slotUntil(page, (s) => s?.tabs.length === 2, "bottom");
  const side = await slot(page, "side");
  R.record(
    "D7a docking a side tab to the bottom slot moves its link: the side keeps the other card (no strip), the bottom gets the tab, active",
    side?.docked === a &&
      !side.strip &&
      J(bottom?.tabs) === J([c, b]) &&
      bottom?.docked === b &&
      J(bottom.selected) === J([b]),
    J({ side, bottom }),
  );
  await dock(page, [a], "bottom");
  const { s: all } = await slotUntil(page, (s) => s?.tabs.length === 3, "bottom");
  const sideGone = await until(async () => (await page.locator(sideDock).count()) === 0);
  R.record(
    "D7b moving the side slot's last card to the bottom closes the side slot; the bottom holds all three, the moved one active",
    sideGone === true && J(all?.tabs) === J([c, b, a]) && all?.docked === a,
    J({ sideGone, all }),
  );
  await dock(page, [b], "side");
  const { s: back } = await slotUntil(page, (s) => s?.docked === b, "side");
  const { s: rest } = await slotUntil(page, (s) => s?.tabs.length === 2, "bottom");
  R.record(
    "D7c docking a bottom tab to the side moves it back: the side slot reopens with it, the bottom keeps the rest and its active tab",
    back?.docked === b && J(rest?.tabs) === J([c, a]) && rest?.docked === a,
    J({ back, rest }),
  );
  await context.close();
});

await criterion("D8", async () => {
  const { context, page, p, ids } = await workspace({ bottom: true });
  const [a, b, c, d] = ids;
  await dock(page, [a, b, c]);
  await dock(page, [d], "bottom");
  await call(page, "ui.dock.activate", { cardId: b });
  const before = {
    side: (await slotUntil(page, (s) => s?.docked === b)).s,
    bottom: await slot(page, "bottom"),
  };
  await frames(page, 6);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 15000 },
  );
  const { s: side } = await slotUntil(page, (s) => s?.tabs.length === 3);
  const bottom = await slot(page, "bottom");
  const stage = await stageCard(page);
  R.record(
    "D8 after a reload both slots are back: the side's tabs in order with the same active tab, the bottom's single card, the stage unchanged",
    J(side?.tabs) === J([a, b, c]) &&
      side?.docked === b &&
      J(side.selected) === J([b]) &&
      J(side.items) === J(before.side?.items) &&
      bottom?.docked === d &&
      !bottom.strip &&
      stage === p,
    J({ before, side, bottom, stage }),
  );
  await context.close();
});

await criterion("D9", async () => {
  const { context, page, ids } = await workspace();
  const [a, b, c, d] = ids;
  await dock(page, [a, b, c, d]);
  await call(page, "ui.dock.activate", { cardId: b });
  await slotUntil(page, (s) => s?.docked === b);
  await call(page, "workspace.card.trash", { cardId: d });
  const { s: other } = await slotUntil(page, (s) => s?.tabs.length === 3);
  await call(page, "workspace.card.trash", { cardId: b });
  const { s: right } = await slotUntil(page, (s) => s?.tabs.length === 2);
  R.record(
    "D9a trashing a docked card drops its tab: another tab's card leaves the active tab; the active tab's card activates its right neighbour",
    J(other?.tabs) === J([a, b, c]) &&
      other?.docked === b &&
      J(right?.tabs) === J([a, c]) &&
      right?.docked === c &&
      J(right.selected) === J([c]),
    J({ other, right }),
  );
  await call(page, "workspace.card.trash", { cardId: c });
  const { s: left } = await slotUntil(page, (s) => s?.docked !== c);
  await call(page, "workspace.card.trash", { cardId: a });
  const gone = await until(async () => (await page.locator(DOCK).count()) === 0);
  R.record(
    "D9b trashing the active last tab's card activates its left neighbour (one left: no strip); trashing the last docked card closes the slot",
    left?.docked === a && !left.strip && gone === true,
    J({ left, gone }),
  );
  await context.close();
});

await criterion("D10", async () => {
  const { context, page, ids } = await workspace();
  const [a, b] = ids;
  await dock(page, [a, b]);
  await slotUntil(page, (s) => s?.tabs.length === 2);
  await page.evaluate(() => window.__chlorofil.assistant?.useStub([]));
  const open = await call(page, "ui.assistant.open");
  const id = open.s?.id;
  const { s } = await slotUntil(page, (s) => s?.tabs.length === 3);
  R.record(
    "D10 ui.assistant.open docks the assistant card as an ordinary tab: added after the others, active, shown; the other tabs stay",
    !open.isError &&
      !!id &&
      J(s?.tabs) === J([a, b, id]) &&
      s?.docked === id &&
      J(s.selected) === J([id]) &&
      s.panel === id,
    J({ open, s }),
  );
  await context.close();
});

consoleCheck(R, log);
await browser.close();
R.finish();
