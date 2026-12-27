/**
 * The checks of a native shell (decision 222, phases F3, F5) on its host page, the shell
 * `NATIVE_SHELL` names (`vue`: `hostPage("vue")`, test/e2e/fixtures/host/vue.html; `svelte`:
 * svelte.html; `solid`: solid.html; `lit`: lit.html), run by its suite (vue-shell-criteria.mjs,
 * svelte-shell-criteria.mjs, solid-shell-criteria.mjs, lit-shell-criteria.mjs, decision 240).
 * Frame, stage and tiles, against the DOM contract of spec 10-shell-conformance §3.1–3.3. The
 * shared suites stay the conformance gate (`E2E_SHELL=vue`, `E2E_SHELL=svelte`, `E2E_SHELL=solid`,
 * `E2E_SHELL=lit`); this suite checks each shell's own build. V1 the frame: one
 * `[data-chlorofil-workspace]` with `data-shell-layout="cards"`, `window.__chlorofil` (registry,
 * mount), one live region. V2 the stage: one `<main data-chlorofil-card="root">` named by
 * `#chlorofil-stage-title` (the root's title), its `[data-stage-body]` holding the root's full view
 * (`data-size="full"`). V3 tiles: two created containers show as `article[data-chlorofil-card]`
 * thumbnails in `[data-tile-grid]` at `data-tile-span="1x2"`, each with a thumbnail view container
 * and its `data-tile-title`. V4 `workspace.card.setTile {cols: 2, rows: 3}` redraws the tile at
 * "2x3"; the resize handle is a `slider` on the tile. V5 a grandchild's icon in its parent's tile
 * is an Open button ("Open …"); clicking it zooms in: the stage shows the grandchild and the H1 its
 * title. V6 `workspace.nav.zoomOut` returns the stage to the parent and focus to the tile of the
 * card left. V7 `ui.layout.set classic` switches `data-shell-layout`. V8 the theme: `ui.theme.set
 * light` removes `html.dark`. The panel and its trees (spec 10-shell-conformance §3.4): V9 the
 * `[data-panel-toggle]` in the stage title bar opens the closed panel, docked at 1440px, a `<nav>`
 * named "Workspace", focus on the stage card's row in Cards. V10 the Cards tree is
 * multi-selectable, the root row expanded at level 1; a container's chevron expands it, its child
 * row appears at level 3. V11 ↓ moves focus to the next row, Enter zooms the stage to it, the
 * docked panel stays. V12 the Cards heading collapses and expands its tree. V13 the `separator`
 * handle widens the panel by 16px on → (`aria-valuenow`, the frame's width). V14 `ui.pins.add`
 * shows the Pinned tree with the card's row; Recent lists the cards visited. V15 the panel's Hide
 * button hides it and the toggle reads closed. Toolbar, menus, Plus and the switcher (spec
 * 10-shell-conformance §3.5, §3.9): V16 the stage title bar's and a tile's Card toolbar. V17 Plus
 * adds a child (through its menu when several types fit), the new tile's title in edit mode. V18 a
 * tile's ⋮ opens
 * #chlorofil-card-menu, focus on its first item, ↓ moves, Escape returns to the ⋮. V19 a
 * right-click opens the card menu; Rename edits the tile's title, Enter commits. V20 the breadcrumb
 * and a crumb menu with the path's card current. V21 [⋯] opens the workspace menu; Classic shows
 * the top bar and focuses its [⋯]. V22 the switcher: combobox focused, a typed title active, Enter
 * zooms there and focuses the H1. V23 Escape closes it. The dialogs (spec 10-shell-conformance
 * §3.5, §3.9): V24 the card menu's Settings opens "Settings: {title}" with the card's
 * `data-settings-uuid`, Close focused; Escape closes it. V25 Delete on a card with a child asks
 * "Delete card?", Cancel focused and keeping the card; confirming deletes it. V26 History lists
 * `data-history-entry` rows in `data-sheet="history"` with the subtree switch. V27 an invalid
 * import file shows "This file cannot be imported"; a valid one asks "Replace the workspace?",
 * Cancel focused, and Cancel keeps the workspace. V28 with `?workspaces`, "Manage workspaces…"
 * lists the one workspace (Active, Delete disabled with its reason); New workspace… focuses the
 * title field and Add creates and opens the workspace, closing the dialog. Share and the
 * Notifications settings need a backend: the shared suites (`backend`) cover them on the Vue host
 * page. The dock and the layouts (spec 10-shell-conformance §3.3, §3.6): V29 `ui.card.dock` shows
 * the card in `[data-docked-card]` beside the stage, named by its H2, with Undock and the resize
 * `separator`; its stage tile is the `[data-docked-tile]` placeholder. V30 ← on the separator
 * widens the dock by 16px and saves `ui.dockWidth`. V31 Undock closes the dock and focuses the
 * card's tile. V32 the root's `data.layout` switches its layout through all seven (`data-layout`,
 * `data-layout-count` and each layout's parts). V33 a Ctrl/Cmd-click on a list row selects it and
 * shows the bulk bar; clearing the selection removes it. Drag and drop (spec 03-views §4,
 * 10-shell-conformance §3.3; resize is V4, V13, V30): synthetic HTML5 drags. V34 a tile dropped on
 * another tile's middle nests into it, the source `data-dragging`, the target ringed. V35 over a
 * tile's left quarter the `[data-reorder-line]` opens beside it; a cancelled drag clears it and
 * moves nothing. V36 a drop on the stage body outside any tile appends last. V37 a drop on the root
 * crumb moves the card into the root. Toasts, keys and a11y (spec 05-shell §5.1, §2.6, §6.2,
 * 10-shell-conformance §3.7): V38 `ui.notify` shows a toast in the open `[data-toast-stack]`
 * popover (polite live region, `data-level`); Dismiss removes it. V39 an error toast is
 * `role="alert"`; its action runs its tool and dismisses it. V40 with a modal dialog open the stack
 * sits inside it, and leaves it when the dialog closes. V41 the key controller: Ctrl/Cmd+K opens
 * the switcher, Escape closes it, Ctrl/Cmd+\ toggles the panel, Alt+↑ zooms out. V42 Escape on the
 * stage zooms out to the tile of the card left; `?` opens the shortcuts card. The inbox needs a
 * backend: the shared `backend` suite covers it on the Vue host page. Parity (10-shell-conformance
 * §2): V43 the mount's `hold(reason)` shows the `[data-page-hold]` status strip under the stage
 * title bar; releasing it removes it. V44 a save that throws (`Storage.setItem` quota, a proxy)
 * shows the "Not saved" alert banner under the stage title bar; the next good save removes it. V45
 * `ui.movePicker.open` opens the card picker: the filter combobox focused, the Move / Copy radio
 * group on Move, the current parent and the card itself disabled; clicking a row moves the card
 * there and closes it. V46 `ui.copyPicker.open` starts on Copy; choosing the root copies the card
 * there. V47 `ui.linkPicker.open` has no toggle; choosing a card creates a `link` to it under the
 * parent. V48 an assistant's `workspace.card.delete` asks the registry's confirmation (Allow,
 * Cancel focused, a "Details" disclosure); Cancel declines and keeps the card, Allow deletes it.
 * V49 card motion: the stage `<main>` and the dock are `data-motion-scope`; a tile trashed (into a
 * trash card the check adds: a fresh workspace has none) leaves a `[data-card-exit]` copy. V50 the
 * first render of a zoom into a card with 30 children mounts fewer tiles, all 30 after the paint.
 * V51 a container with `preview: "list"` shows its children as `[data-child-preview="list"]` Open
 * rows (draggable), `"table"` as table rows; a tile dropped on a row's middle nests into that
 * child. V52 late capabilities of a workspace opened after boot (spec 06-persistence-sync §8,
 * decision 129): with the contract fake (L0–L4) as backend and `?workspaces`, workspace B, cached
 * by an earlier visit, is opened while the fake is unreachable (its requests aborted), so its
 * client has no capabilities and the share tools are off; once the fake answers again, B's own
 * capabilities register `workspace.share.grant` without a remount. Hazard checks (decision 242; a
 * framework trap a native shell must not fall into, one check each, every native host): V53 a
 * menu's chosen item runs after the menu closes and clears its owner's state — card menu Duplicate
 * adds the copy, the Size submenu's Wide sets the tile to 2×2, focus is back on the ⋮ (not the
 * body); V54 a tile keeps its DOM node, and its view container its node, when a sibling is inserted
 * before it and when another tile moves past it; V55 after Alt+Shift+← on a focused tile the focus
 * is on that card's rendered tile, connected, in its new place; V56 a card moved into a sibling
 * container and back shows one tile with one view container (no doubled mount), its title intact.
 * Views and edits, each in a fresh page: V57 Reload card on a view whose lazy load failed loads it
 * again and shows the view (03-views §1.2 rule 5); V58 a tab strip's Plus activates only the card it
 * added, also through the link picker, and a cancelled picker activates nothing later (§3.1).
 * V59 a table cell keeps its draft and focus while cards change.
 * V60 a change of a card does not load its failed view again.
 * V61 a change of a card does not mount its icon view again.
 * V62 calendar items and timeline bars keep focus while cards change.
 * V63 a refused cell edit puts a checkbox back.
 * V64 a refused cell edit puts a select back; V65 a refused role change puts the Share dialog's role
 * select back (the contract fake as backend).
 * V66 Settings mounts no settings view of the type on invalid data.
 * V67 a canvas ignores `group`.
 * V68 `ctx.mountFields` draws the runtime fields form in a full view (03-views §3.4).
 * V69 a panel row's hover ⋮ and long-press open its card menu (05-shell §2.3); it hovers again when
 * a pointermove of Chromium's own (packaging-criteria.mjs `openSeeded`) ended the hover.
 * V70 a board drop acts on the card it carries, never on one dragged earlier.
 * V71 a runtime field's select follows a change from elsewhere after the user has chosen in it.
 * V72 the Add channel form's select is empty again after an add (the contract fake as backend).
 * Plus no console errors (V52's aborted requests aside). Usage: npm run test:e2e --
 * vue-shell-criteria | svelte-shell-criteria | solid-shell-criteria |
 *   lit-shell-criteria
 *   (env: ONLY=V1,V2,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  freePort,
  J,
  launch,
  registryCall,
  REPO,
  settleAnimations,
  untilWith,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const SHELL = process.env.NATIVE_SHELL ?? "vue";
const R = createReporter(`${SHELL}-shell-criteria`);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const until = untilWith({ timeout: 5000 });
const call = registryCall({ key: "data" });

const log = [];
const browser = await launch();

/** A fresh context (empty storage) on the shell's host page, the stage and registry up. */
async function fresh(query = "", into = log) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  captureConsole(page, into, `[${SHELL}] `);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(new URL(hostPage(SHELL) + query, BASE_URL).href, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
  await frames(page, 4);
  return { context, page };
}

/**
 * The contract fake (contract/fake/server.mjs) at levels L0–L4 on `port`, with `args` besides;
 * resolves to its process.
 */
function startFake(port, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      join(REPO, "contract", "fake", "server.mjs"),
      "--port",
      String(port),
      "--levels",
      "L0,L1,L2,L3,L4",
      ...args,
    ]);
    const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
    child.stdout.on("data", (chunk) => {
      for (const line of String(chunk).split("\n").filter(Boolean)) {
        if (process.env.DEBUG) console.log(`fake: ${line}`);
        if (line.startsWith("listening")) {
          clearTimeout(timer);
          resolve(child);
        }
      }
    });
  });
}

/** Creates a container titled `title` under `parentId`; returns its id. */
async function create(page, parentId, title) {
  const r = await call(page, "workspace.card.create", { parentId, title });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.data.id;
}

/** Runs `body(page)` in a fresh context of its own when check `id` is wanted. */
async function apart(id, body) {
  if (!want(id)) return;
  const { context, page } = await fresh();
  try {
    await body(page);
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * A container on the stage in `layout` (its `layoutOptions` = `options`) with two `v-cell` leaves,
 * whose `{ label, done, tone, due }` are facts with a `set*` action each; the type refuses `done`
 * and the tone "refused", has an icon view, and counts its icon mounts in `window.__iconMounts`.
 * Resolves to the ids `{ box, first, second }`.
 */
async function cellsStage(p, layout, options = {}) {
  await p.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const view = {
      mount: (el) => {
        el.textContent = "cell";
        return { update() {}, unmount() {} };
      },
    };
    const set = (key, schema) =>
      core.cardAction({
        title: `Set ${key}`,
        description: `Sets ${key}.`,
        inputSchema: {
          type: "object",
          properties: { value: schema },
          required: ["value"],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
        run: (data, { value }) => {
          if (value === true || value === "refused") throw new Error("Refused");
          return { data: { ...data, [key]: value }, result: null };
        },
      });
    window.__iconMounts = 0;
    core.registerCardType({
      type: "v-cell",
      label: "Cell",
      icon: { name: "file-text" },
      defaultData: () => ({ label: "", done: false, tone: "calm" }),
      isValid: (d) => typeof d === "object" && d !== null,
      acceptsChildren: false,
      summarize: (d) => ({ text: d.label, facts: { ...d } }),
      actions: {
        setLabel: set("label", { type: "string" }),
        setDone: set("done", { type: "boolean" }),
        setTone: set("tone", { type: "string", enum: ["calm", "refused"] }),
      },
      views: {
        thumbnail: view,
        full: view,
        icon: {
          mount: (el, ctx) => {
            window.__iconMounts += 1;
            return view.mount(el, ctx);
          },
        },
      },
    });
  });
  const box = await create(p, "root", "Cells");
  const due = await p.evaluate(() => {
    const now = new Date();
    const two = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  });
  const ids = [];
  for (const title of ["First", "Second"]) {
    const data = { label: "", done: false, tone: "calm", due };
    const args = { parentId: box, type: "v-cell", title, data };
    ids.push((await call(p, "workspace.card.create", args)).data.id);
  }
  await call(p, "workspace.card.setData", {
    cardId: box,
    data: { layout, layoutOptions: options },
  });
  await call(p, "workspace.nav.focus", { cardId: box });
  await p.locator(`main [data-layout-item="${ids[1]}"]`).waitFor({ timeout: 5000 });
  await frames(p, 6);
  return { box, first: ids[0], second: ids[1] };
}

/** The stage's card id, its heading text and whether focus is on the tile of `tileId`. */
const stage = (page, tileId = "") =>
  page.evaluate((id) => {
    const main = document.querySelectorAll("main[data-chlorofil-card]");
    const h1 = document.getElementById("chlorofil-stage-title");
    const active = document.activeElement;
    return {
      mains: main.length,
      id: main[0]?.getAttribute("data-chlorofil-card") ?? null,
      title: h1?.textContent?.trim() ?? null,
      labelled: main[0]?.getAttribute("aria-labelledby") ?? null,
      onTile:
        !!id && active?.getAttribute("data-chlorofil-card") === id && active.tagName === "ARTICLE",
    };
  }, tileId);

/**
 * Card `id`'s tile: its span, size, title (the input's draft while it is renamed in place) and view
 * container.
 */
const tileOf = (page, id) =>
  page.evaluate((cardId) => {
    const el = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
    if (!el) return null;
    const box = el.querySelector("[data-tile-title]");
    return {
      span: el.getAttribute("data-tile-span"),
      size: el.getAttribute("data-tile-size"),
      inGrid: !!el.closest("[data-tile-grid]"),
      title: (box?.querySelector("input")?.value ?? box?.textContent)?.trim() ?? null,
      view: !!el.querySelector(`[data-chlorofil-card="${cardId}"][data-size="thumbnail"]`),
      handle: el.querySelector("[data-tile-resize]")?.getAttribute("role") ?? null,
      width: Math.round(el.getBoundingClientRect().width),
      height: Math.round(el.getBoundingClientRect().height),
    };
  }, id);

let opened;
try {
  opened = await fresh();
  const { page } = opened;

  if (want("V1")) {
    const frame = await page.evaluate(() => {
      const roots = document.querySelectorAll("[data-chlorofil-workspace]");
      return {
        roots: roots.length,
        layout: roots[0]?.getAttribute("data-shell-layout") ?? null,
        live: document.querySelectorAll('[aria-live="polite"]').length,
        registry: typeof window.__chlorofil?.registry?.callTool === "function",
        mount: typeof window.__chlorofil?.mount?.unmount === "function",
      };
    });
    R.record(
      "V1 the frame: one workspace root (cards), window.__chlorofil registry and mount, a polite live region",
      frame.roots === 1 &&
        frame.layout === "cards" &&
        frame.live >= 1 &&
        frame.registry &&
        frame.mount,
      J(frame),
    );
  }

  if (want("V2")) {
    const s = await stage(page);
    const body = await page.evaluate(() => {
      const el = document.querySelector("main [data-stage-body]");
      return {
        body: !!el,
        full: !!el?.querySelector('[data-chlorofil-card="root"][data-size="full"]'),
      };
    });
    const rootTitle = await page.evaluate(
      () => window.__chlorofil.mount.store.getState().tree.title,
    );
    R.record(
      "V2 the stage: one <main data-chlorofil-card=root> named by #chlorofil-stage-title (the root's title), the root's full view in [data-stage-body]",
      s.mains === 1 &&
        s.id === "root" &&
        s.labelled === "chlorofil-stage-title" &&
        !!s.title &&
        s.title === rootTitle &&
        body.body &&
        body.full,
      J({ s, body, rootTitle }),
    );
  }

  const a = await create(page, "root", "Vue A");
  const b = await create(page, "root", "Vue B");
  const a1 = await create(page, a, "Vue A1");

  if (want("V3")) {
    const shown = await until(async () => {
      const ta = await tileOf(page, a);
      const tb = await tileOf(page, b);
      return ta?.view && tb?.view ? { ta, tb } : null;
    });
    R.record(
      'V3 tiles: the root\'s containers are thumbnails in [data-tile-grid] at "1x2", each with its title and a thumbnail view container',
      !!shown &&
        shown.ta.inGrid &&
        shown.ta.span === "1x2" &&
        shown.ta.title === "Vue A" &&
        shown.tb.span === "1x2" &&
        shown.tb.title === "Vue B",
      J(shown),
    );
  }

  if (want("V4")) {
    const before = await tileOf(page, a);
    const set = await call(page, "workspace.card.setTile", { cardId: a, cols: 2, rows: 3 });
    const after = await until(async () => {
      const t = await tileOf(page, a);
      return t?.span === "2x3" ? t : null;
    });
    R.record(
      'V4 setTile {2, 3} redraws the tile at "2x3", taller and wider; its resize handle is a slider',
      !set.isError &&
        !!after &&
        after.height > (before?.height ?? Infinity) &&
        after.width > (before?.width ?? Infinity) &&
        after.handle === "slider",
      J({ before, after, set: set.text }),
    );
    await call(page, "workspace.card.setTile", { cardId: a, cols: 1, rows: 2 });
  }

  if (want("V5")) {
    const icon = page.locator(
      `main article[data-chlorofil-card="${a}"] button[data-chlorofil-card="${a1}"]`,
    );
    await icon.waitFor({ state: "visible", timeout: 5000 });
    const label = await icon.getAttribute("aria-label");
    await icon.click();
    const landed = await until(async () => {
      const s = await stage(page);
      return s.id === a1 ? s : null;
    });
    R.record(
      'V5 a grandchild\'s icon is "Open … Vue A1"; clicking it zooms in: the stage shows it and the H1 its title',
      /^Open\b.*Vue A1/.test(label ?? "") && !!landed && landed.title === "Vue A1",
      J({ label, landed }),
    );
  }

  if (want("V6")) {
    await call(page, "workspace.nav.focus", { cardId: a1 });
    await until(async () => (await stage(page)).id === a1);
    await call(page, "workspace.nav.zoomOut", {});
    const back = await until(async () => {
      const s = await stage(page, a1);
      return s.id === a ? s : null;
    });
    const focused = await until(async () => {
      const s = await stage(page, a1);
      return s.onTile ? s : null;
    }, 2000);
    R.record(
      "V6 zoom out returns the stage to the parent and keyboard focus to the tile of the card left",
      !!back && !!focused,
      J({ back, focused: !!focused }),
    );
  }

  if (want("V7")) {
    const set = await call(page, "ui.layout.set", { layout: "classic" });
    const layout = await until(() =>
      page.evaluate(() => {
        const v = document
          .querySelector("[data-chlorofil-workspace]")
          ?.getAttribute("data-shell-layout");
        return v === "classic" ? v : null;
      }),
    );
    R.record(
      "V7 ui.layout.set classic switches data-shell-layout",
      !set.isError && !!layout,
      J({ set: set.text, layout }),
    );
    await call(page, "ui.layout.set", { layout: "cards" });
  }

  if (want("V8")) {
    const set = await call(page, "ui.theme.set", { mode: "light" });
    const light = await until(() =>
      page.evaluate(() => !document.documentElement.classList.contains("dark")),
    );
    R.record(
      "V8 ui.theme.set light removes html.dark",
      !set.isError && !!light,
      J({ set: set.text }),
    );
  }

  /** The panel frame, its toggle, focus and the rows of `treeId` (id, level, expanded, current). */
  const panelState = (treeId = "chlorofil-nav-cards") =>
    page.evaluate((id) => {
      const frame = document.getElementById("chlorofil-nav-panel");
      const toggle = document.querySelector("main [data-panel-toggle]");
      const tree = document.getElementById(id);
      const active = document.activeElement;
      return {
        hidden: frame?.hidden ?? null,
        mode: frame?.getAttribute("data-panel-mode") ?? null,
        width: frame ? Math.round(frame.getBoundingClientRect().width) : 0,
        nav: frame?.querySelector("nav")?.getAttribute("aria-label") ?? null,
        toggle: toggle?.getAttribute("aria-expanded") ?? null,
        controls: toggle?.getAttribute("aria-controls") ?? null,
        focusRow: active?.getAttribute("data-tree-id") ?? null,
        tree: tree
          ? {
              hidden: tree.hidden,
              role: tree.getAttribute("role"),
              multi: tree.getAttribute("aria-multiselectable"),
              rows: [...tree.querySelectorAll('[role="treeitem"]')].map((r) => ({
                id: r.getAttribute("data-tree-id"),
                level: r.getAttribute("aria-level"),
                expanded: r.getAttribute("aria-expanded"),
                current: r.getAttribute("aria-current"),
                tab: r.getAttribute("tabindex"),
              })),
            }
          : null,
      };
    }, treeId);
  const rowIn = (state, id) => state.tree?.rows.find((r) => r.id === id);

  if (want("V9")) {
    const before = await panelState();
    await page.locator("main [data-panel-toggle]").click();
    const after = await until(async () => {
      const s = await panelState();
      return s.hidden === false && s.focusRow ? s : null;
    });
    const stageId = (await stage(page)).id;
    R.record(
      "V9 the stage title bar's toggle opens the closed panel: docked at 1440px, nav \"Workspace\", focus on the stage card's Cards row",
      before.hidden === true &&
        before.toggle === "false" &&
        before.controls === "chlorofil-nav-panel" &&
        !!after &&
        after.mode === "docked" &&
        after.nav === "Workspace" &&
        after.toggle === "true" &&
        after.focusRow === stageId &&
        rowIn(after, stageId)?.current === "page",
      J({ before, after, stageId }),
    );
  }

  if (want("V10")) {
    await call(page, "ui.panel.toggle", { open: true });
    await call(page, "ui.tree.setExpanded", { cardId: a, expanded: false });
    const first = await until(async () => {
      const s = await panelState();
      return rowIn(s, a) ? s : null;
    });
    await page.locator(`#chlorofil-nav-cards [data-tree-id="${a}"] [data-tree-chevron]`).click();
    const expanded = await until(async () => {
      const s = await panelState();
      return rowIn(s, a1) ? s : null;
    });
    R.record(
      "V10 Cards is a multi-selectable tree, the root row expanded at level 1; a container's chevron expands it, its child row at level 3",
      !!first &&
        first.tree.role === "tree" &&
        first.tree.multi === "true" &&
        rowIn(first, "root")?.level === "1" &&
        rowIn(first, "root")?.expanded === "true" &&
        rowIn(first, a)?.level === "2" &&
        rowIn(first, a)?.expanded === "false" &&
        !!expanded &&
        rowIn(expanded, a)?.expanded === "true" &&
        rowIn(expanded, a1)?.level === "3",
      J({ first, expanded }),
    );
  }

  if (want("V11")) {
    await call(page, "ui.tree.setExpanded", { cardId: a, expanded: true });
    const row = page.locator(`#chlorofil-nav-cards [data-tree-id="${a}"]`);
    await row.waitFor({ state: "visible", timeout: 5000 });
    await row.focus();
    await page.keyboard.press("ArrowDown");
    const moved = await until(async () => {
      const s = await panelState();
      return s.focusRow === a1 ? s : null;
    });
    await page.keyboard.press("Enter");
    const landed = await until(async () => {
      const s = await stage(page);
      return s.id === a1 ? s : null;
    });
    await frames(page, 4);
    const after = await panelState();
    R.record(
      "V11 ↓ moves focus to the next row, Enter zooms the stage to it, the docked panel stays",
      !!moved && !!landed && after.hidden === false && after.mode === "docked",
      J({ moved: !!moved, landed, after: { hidden: after.hidden, mode: after.mode } }),
    );
  }

  if (want("V12")) {
    const heading = page.locator("#chlorofil-nav-cards-heading");
    await heading.click();
    const collapsed = await until(async () => {
      const s = await panelState();
      const open = await heading.getAttribute("aria-expanded");
      return s.tree?.hidden && s.tree.rows.length === 0 && open === "false" ? s : null;
    });
    await heading.click();
    const back = await until(async () => {
      const s = await panelState();
      const open = await heading.getAttribute("aria-expanded");
      return !s.tree?.hidden && s.tree?.rows.length && open === "true" ? s : null;
    });
    R.record(
      "V12 the Cards heading (a disclosure) collapses its tree and expands it again",
      !!collapsed && !!back,
      J({ collapsed: !!collapsed, back: !!back }),
    );
  }

  if (want("V13")) {
    const handle = page.locator("#chlorofil-nav-panel [data-panel-resize]");
    const before = {
      role: await handle.getAttribute("role"),
      now: await handle.getAttribute("aria-valuenow"),
      width: (await panelState()).width,
    };
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    const after = await until(async () => {
      const now = await handle.getAttribute("aria-valuenow");
      const { width } = await panelState();
      return Number(now) === Number(before.now) + 16 && width === Number(now)
        ? { now, width }
        : null;
    });
    R.record(
      "V13 the panel's separator widens it by 16px on → (aria-valuenow and the frame's width)",
      before.role === "separator" && before.width === Number(before.now) && !!after,
      J({ before, after }),
    );
  }

  if (want("V14")) {
    const pin = await call(page, "ui.pins.add", { cardId: b });
    const pinned = await until(async () => {
      const s = await panelState("chlorofil-nav-pinned");
      return rowIn(s, b) ? s : null;
    });
    const recent = await panelState("chlorofil-nav-recent");
    R.record(
      "V14 ui.pins.add shows the Pinned tree with the card's row; Recent lists the cards visited",
      !pin.isError &&
        !!pinned &&
        pinned.tree.role === "tree" &&
        (recent.tree?.rows.length ?? 0) > 0,
      J({ pin: pin.text, pinned: pinned?.tree, recent: recent.tree }),
    );
  }

  if (want("V15")) {
    await call(page, "ui.panel.toggle", { open: true });
    await page
      .locator('#chlorofil-nav-panel nav button[aria-label="Hide navigation panel"]')
      .click();
    const hidden = await until(async () => {
      const s = await panelState();
      return s.hidden && s.toggle === "false" ? s : null;
    });
    R.record(
      "V15 the panel's Hide button hides it; the toggle reads closed",
      !!hidden,
      J({ hidden }),
    );
  }

  /** The active element: its tag, role, label and card id, and the menu or dialog holding it. */
  const focusState = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return {
        tag: el?.tagName ?? null,
        role: el?.getAttribute("role") ?? null,
        label: el?.getAttribute("aria-label") ?? el?.getAttribute("data-label") ?? null,
        id: el?.id ?? null,
        card: el?.closest("[data-chlorofil-card]")?.getAttribute("data-chlorofil-card") ?? null,
        inMenu: el?.closest('[role="menu"]')?.getAttribute("aria-label") ?? null,
        inDialog: el?.closest("dialog")?.getAttribute("aria-label") ?? null,
      };
    });
  /** The open menus (not exit copies): name, id and items. */
  const menus = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[role="menu"][data-menu-popup]')]
        .filter((m) => !m.hasAttribute("data-exit-copy") && m.matches(":popover-open"))
        .map((m) => ({
          id: m.id,
          label: m.getAttribute("aria-label"),
          items: [...m.querySelectorAll("[data-menu-item]")].map((i) => ({
            label: i.getAttribute("data-label"),
            role: i.getAttribute("role"),
            checked: i.getAttribute("aria-checked"),
            current: i.getAttribute("aria-current"),
          })),
        })),
    );
  const toolbarOf = (scope) =>
    page.evaluate((sel) => {
      const group = document.querySelector(`${sel} [role="group"][aria-label="Card toolbar"]`);
      return group
        ? [...group.querySelectorAll("button")].map((b) => ({
            label: b.getAttribute("aria-label"),
            disabled: b.getAttribute("aria-disabled"),
            popup: b.getAttribute("aria-haspopup"),
          }))
        : null;
    }, scope);
  const childCount = (id) =>
    page.evaluate((cardId) => {
      const find = (n) =>
        n.id === cardId ? n : ((n.children ?? []).map(find).find(Boolean) ?? null);
      return find(window.__chlorofil.mount.store.getState().tree)?.children?.length ?? -1;
    }, id);
  const titleOf = (id) =>
    page.evaluate((cardId) => {
      const find = (n) =>
        n.id === cardId ? n : ((n.children ?? []).map(find).find(Boolean) ?? null);
      return find(window.__chlorofil.mount.store.getState().tree)?.title ?? null;
    }, id);

  if (want("V16")) {
    await call(page, "workspace.nav.focus", { cardId: a });
    await until(async () => (await stage(page)).id === a);
    const full = await until(async () => {
      const t = await toolbarOf("main > header");
      return t?.some((b) => b.label === "Zoom out") ? t : null;
    });
    const tile = await toolbarOf(`main article[data-chlorofil-card="${a1}"]`);
    const labels = (t) => (t ?? []).map((b) => b.label);
    R.record(
      "V16 the stage title bar's Card toolbar: Add, Share, Card actions, Zoom out; a tile's: Add, Card actions, Open",
      !!full &&
        labels(full).some((l) => /^Add\b/.test(l ?? "")) &&
        labels(full).includes("Share") &&
        labels(full).includes("Card actions") &&
        labels(tile).some((l) => /^Add\b/.test(l ?? "")) &&
        labels(tile).includes("Card actions") &&
        labels(tile).includes("Open"),
      J({ full, tile }),
    );
  }

  if (want("V17")) {
    await call(page, "workspace.nav.focus", { cardId: a });
    await until(async () => (await stage(page)).id === a);
    const before = await childCount(a);
    const plus = page
      .locator('main > header [role="group"][aria-label="Card toolbar"] button')
      .first();
    await plus.click();
    const opened = await until(async () => {
      const m = await menus();
      if (m.length > 0) return { menu: m[0] };
      return (await childCount(a)) > before ? { added: true } : null;
    });
    if (opened?.menu) {
      const item = opened.menu.items.find((i) => i.label === "Container") ?? opened.menu.items[0];
      await page
        .locator(`[role="menu"][data-menu-popup] [data-menu-item][data-label="${item.label}"]`)
        .click();
    }
    const added = await until(async () => {
      const n = await childCount(a);
      const f = await focusState();
      return n === before + 1 && f.tag === "INPUT" ? { n, f } : null;
    });
    R.record(
      "V17 Plus adds a child (through the Add menu when several types fit): one more child, its tile's title in edit mode",
      !!opened && !!added,
      J({ before, opened, added }),
    );
    await page.keyboard.press("Escape");
  }

  if (want("V18")) {
    const button = page.locator(
      `main article[data-chlorofil-card="${a1}"] [data-card-menu-button="${a1}"]`,
    );
    await button.click();
    const open = await until(async () => {
      const m = await menus();
      const f = await focusState();
      return m[0]?.id === "chlorofil-card-menu" && f.role === "menuitem" ? { m: m[0], f } : null;
    });
    const expanded = await button.getAttribute("aria-expanded");
    const controls = await button.getAttribute("aria-controls");
    await page.keyboard.press("ArrowDown");
    const moved = await focusState();
    await page.keyboard.press("Escape");
    const closed = await until(async () => {
      const m = await menus();
      const f = await focusState();
      return m.length === 0 && f.label === "Card actions" ? f : null;
    });
    R.record(
      'V18 a tile\'s ⋮ opens #chlorofil-card-menu "Actions for Vue A1" (aria-expanded, aria-controls), focus on its first item; ↓ moves, Escape closes back to the ⋮',
      !!open &&
        open.m.label === "Actions for Vue A1" &&
        open.m.items.some((i) => i.label === "Rename") &&
        expanded === "true" &&
        controls === "chlorofil-card-menu" &&
        moved.role === "menuitem" &&
        moved.label !== open.f.label &&
        !!closed,
      J({ open, expanded, controls, moved, closed }),
    );
  }

  if (want("V19")) {
    const tileEl = page.locator(`main article[data-chlorofil-card="${a1}"]`);
    const box = await tileEl.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 12, { button: "right" });
    const open = await until(async () => {
      const m = await menus();
      return m[0]?.label === "Actions for Vue A1" ? m[0] : null;
    });
    await page.locator('#chlorofil-card-menu [data-menu-item][data-label="Rename"]').click();
    const editing = await until(async () => {
      const f = await focusState();
      return f.tag === "INPUT" && f.card === a1 ? f : null;
    });
    await page.keyboard.type("Vue A1 renamed");
    await page.keyboard.press("Enter");
    const renamed = await until(async () =>
      (await titleOf(a1)) === "Vue A1 renamed" ? true : null,
    );
    R.record(
      "V19 a right-click on a tile opens its card menu; Rename puts the tile's title in edit mode, Enter commits the new title",
      !!open && !!editing && !!renamed,
      J({ open: open?.label, editing, renamed }),
    );
  }

  if (want("V20")) {
    await call(page, "workspace.nav.focus", { cardId: a1 });
    await until(async () => (await stage(page)).id === a1);
    const crumbs = await until(() =>
      page.evaluate(() => {
        const nav = document.querySelector('main > header nav[aria-label="Card path"]');
        if (!nav) return null;
        return {
          crumbs: [...nav.querySelectorAll("[data-crumb]")].map((c) => c.textContent?.trim()),
          current: nav.querySelector('[aria-current="page"]')?.textContent?.trim() ?? null,
        };
      }),
    );
    const separator = page.locator(
      'main > header nav[aria-label="Card path"] button[aria-label="Cards in Vue A"]',
    );
    await separator.click();
    const menu = await until(async () => {
      const m = await menus();
      const f = await focusState();
      return m[0]?.label === "Cards in Vue A" ? { m: m[0], f } : null;
    });
    await page.keyboard.press("Escape");
    R.record(
      'V20 the breadcrumb "Card path": ancestors as crumbs, the current card aria-current; a separator opens "Cards in Vue A" with the card on the path current, focus in the menu',
      !!crumbs &&
        crumbs.crumbs.includes("Vue A") &&
        crumbs.current === "Vue A1 renamed" &&
        !!menu &&
        menu.m.items.some((i) => i.current === "true" && i.label === "Vue A1 renamed") &&
        menu.f.inMenu === "Cards in Vue A",
      J({ crumbs, menu }),
    );
  }

  if (want("V21")) {
    const button = page.locator('main > header button[aria-label="Workspace menu"]');
    await button.click();
    const menu = await until(async () => {
      const m = await menus();
      return m[0]?.label === "Workspace menu" ? m[0] : null;
    });
    await page
      .locator('[role="menu"][data-menu-popup] [role="menuitemradio"][data-label="Classic"]')
      .click();
    const classic = await until(() =>
      page.evaluate(() => {
        const root = document.querySelector("[data-chlorofil-workspace]");
        const bar = root?.querySelector(":scope > header");
        return root?.getAttribute("data-shell-layout") === "classic" && bar
          ? {
              jump: !!bar.querySelector('button[aria-label^="Jump to card"]'),
              menu: !!bar.querySelector('button[aria-label="Workspace menu"]'),
              path: !!bar.querySelector('nav[aria-label="Card path"]'),
            }
          : null;
      }),
    );
    const focus = await until(async () => {
      const f = await focusState();
      return f.label === "Workspace menu" ? f : null;
    }, 2000);
    R.record(
      'V21 [⋯] opens the "Workspace menu" (radios Cards / Classic); choosing Classic shows the top bar with the path, Jump to card and [⋯], which takes focus',
      !!menu &&
        menu.items.some(
          (i) => i.role === "menuitemradio" && i.label === "Cards" && i.checked === "true",
        ) &&
        !!classic &&
        classic.jump &&
        classic.menu &&
        classic.path &&
        !!focus,
      J({ menu: menu?.items.map((i) => i.label), classic, focus }),
    );
    await call(page, "ui.layout.set", { layout: "cards" });
  }

  if (want("V22")) {
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => (await stage(page)).id === "root");
    await call(page, "ui.switcher.open", {});
    const open = await until(async () => {
      const f = await focusState();
      return f.role === "combobox" && f.inDialog?.startsWith("Jump to card") ? f : null;
    });
    await page.keyboard.type("Vue B");
    const option = await until(() =>
      page.evaluate(() => {
        const input = document.querySelector('dialog [role="combobox"]');
        const active = input?.getAttribute("aria-activedescendant");
        const el = active ? document.getElementById(active) : null;
        return el?.getAttribute("role") === "option" ? el.getAttribute("aria-label") : null;
      }),
    );
    await page.keyboard.press("Enter");
    const landed = await until(async () => {
      const s = await stage(page);
      const f = await focusState();
      const dialogs = await page.evaluate(
        () => [...document.querySelectorAll("dialog")].filter((d) => d.open).length,
      );
      return s.id === b && f.id === "chlorofil-stage-title" && dialogs === 0 ? s : null;
    });
    R.record(
      'V22 ui.switcher.open: the "Jump to card" dialog\'s combobox takes focus; typing makes the match the active option; Enter zooms there, closes and focuses the H1',
      !!open && /^Vue B\b/.test(option ?? "") && !!landed,
      J({ open, option, landed }),
    );
  }

  if (want("V23")) {
    await call(page, "ui.switcher.open", {});
    await until(async () => (await focusState()).role === "combobox");
    await page.keyboard.press("Escape");
    const back = await until(async () => {
      const f = await focusState();
      const dialogs = await page.evaluate(
        () => [...document.querySelectorAll("dialog")].filter((d) => d.open).length,
      );
      return dialogs === 0 && f.inDialog === null && f.tag !== "BODY" ? f : null;
    });
    R.record("V23 Escape closes the switcher and focus returns to the page", !!back, J({ back }));
  }

  /** The open dialogs (not exit copies): their name and the text of the element focused in them. */
  const dialogsOpen = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("dialog")]
        .filter((d) => d.open && !d.hasAttribute("data-exit-copy"))
        .map((d) => {
          const by = d.getAttribute("aria-labelledby");
          const active = document.activeElement;
          return {
            name:
              d.getAttribute("aria-label") ??
              (by && document.getElementById(by)?.textContent?.trim()) ??
              null,
            focus: d.contains(active) ? active?.textContent?.trim() || active?.tagName : null,
          };
        }),
    );
  /** Opens card `id`'s menu from its tile's ⋮ on the root stage and clicks `label`. */
  const menuItem = async (id, label) => {
    await page
      .locator(`main article[data-chlorofil-card="${id}"] [data-card-menu-button="${id}"]`)
      .click();
    await until(async () => ((await menus())[0]?.id === "chlorofil-card-menu" ? true : null));
    await page.locator(`#chlorofil-card-menu [data-menu-item][data-label="${label}"]`).click();
  };
  const noDialog = () => until(async () => ((await dialogsOpen()).length === 0 ? true : null));

  if (want("V24")) {
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => (await stage(page)).id === "root");
    await menuItem(b, "Settings");
    const open = await until(async () => {
      const d = await dialogsOpen();
      return d[0]?.name === "Settings: Vue B" ? d[0] : null;
    });
    const uuid = await page.locator("dialog [data-settings-uuid]").textContent();
    await page.keyboard.press("Escape");
    const closed = await noDialog();
    R.record(
      "V24 the card menu's Settings opens \"Settings: Vue B\" with the card's UUID row, Close focused; Escape closes it",
      !!open && open.focus === "Close" && uuid?.trim() === b && !!closed,
      J({ open, uuid, closed }),
    );
  }

  if (want("V25")) {
    await menuItem(a, "Delete");
    const asked = await until(async () => {
      const d = await dialogsOpen();
      return d[0]?.name === "Delete card?" ? d[0] : null;
    });
    await page
      .getByRole("dialog", { name: "Delete card?" })
      .getByRole("button", { name: "Cancel" })
      .click();
    await noDialog();
    const kept = (await titleOf(a)) !== null;
    await menuItem(a, "Delete");
    const dialog = page.getByRole("dialog", { name: "Delete card?" });
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    const gone = await until(async () =>
      (await page.locator(`main article[data-chlorofil-card="${a}"]`).count()) === 0 ? true : null,
    );
    R.record(
      'V25 Delete on a card with a child asks "Delete card?" with Cancel focused; Cancel keeps it, Delete removes its tile',
      !!asked && asked.focus === "Cancel" && kept && !!gone && (await dialogsOpen()).length === 0,
      J({ asked, kept, gone }),
    );
  }

  if (want("V26")) {
    await menuItem(b, "History");
    const listed = await until(() =>
      page.evaluate(() => {
        const sheet = document.querySelector('dialog [data-sheet="history"]');
        const rows = sheet?.querySelectorAll("[data-history-entry]").length ?? 0;
        return rows > 0
          ? { rows, subtree: !!document.querySelector("dialog [data-history-subtree]") }
          : null;
      }),
    );
    await page.keyboard.press("Escape");
    const closed = await noDialog();
    R.record(
      'V26 History lists the card\'s entries (data-history-entry) in data-sheet="history" with the subtree switch; Escape closes it',
      !!listed && listed.subtree && !!closed,
      J({ listed, closed }),
    );
  }

  if (want("V27")) {
    const pick = async (name, text) => {
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser", { timeout: 5000 }),
        page.evaluate(() => {
          void window.__chlorofil.registry.callTool("workspace.import", {}, "ui");
        }),
      ]);
      await chooser.setFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
    };
    await pick("broken.json", "{ not json");
    const refused = await until(async () => {
      const d = await dialogsOpen();
      return d[0]?.name === "This file cannot be imported" ? d[0] : null;
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await noDialog();
    const exported = await call(page, "workspace.export", {});
    await pick("workspace.json", exported.data?.file?.text ?? "");
    const asked = await until(async () => {
      const d = await dialogsOpen();
      return d[0]?.name === "Replace the workspace?" ? d[0] : null;
    });
    await page.keyboard.press("Escape");
    const closed = await noDialog();
    const kept = (await titleOf(b)) === "Vue B";
    R.record(
      'V27 an invalid import file shows "This file cannot be imported" (Close); a valid one asks "Replace the workspace?" with Cancel focused; Escape keeps the workspace',
      !!refused && !!asked && asked.focus === "Cancel" && !!closed && kept,
      J({ refused, asked, closed, kept }),
    );
  }

  if (want("V28")) {
    const multi = await fresh("?workspaces");
    try {
      const p = multi.page;
      const rowsOf = () =>
        p.evaluate(() =>
          [...document.querySelectorAll("dialog [data-workspace-row]")].map((r) => ({
            id: r.getAttribute("data-workspace-row"),
            text: r.textContent?.replace(/\s+/g, " ").trim(),
            deleteDisabled:
              r.querySelector('button[aria-label="Delete workspace"]')?.disabled ?? null,
            reason:
              r
                .querySelector('button[aria-label="Delete workspace"]')
                ?.getAttribute("aria-description") ?? null,
          })),
        );
      await p.locator('main > header button[aria-label="Workspace menu"]').click();
      await p.getByRole("menuitem", { name: "Manage workspaces…" }).click();
      const dialog = p.getByRole("dialog", { name: "Manage workspaces" });
      await dialog.waitFor({ timeout: 3000 });
      const rows = await until(async () => {
        const r = await rowsOf();
        return r.length === 1 ? r : null;
      });
      await dialog.getByRole("button", { name: "New workspace…" }).click();
      const field = await until(() =>
        p.evaluate(() => {
          const el = document.activeElement;
          return el?.tagName === "INPUT" && el.closest("dialog")
            ? el.getAttribute("aria-label")
            : null;
        }),
      );
      await p.keyboard.type("Vue W2");
      await p.keyboard.press("Enter");
      const created = await until(() =>
        p.evaluate(() => {
          const s = window.__chlorofil.workspaces.getState();
          const open = [...document.querySelectorAll("dialog")].filter((d) => d.open).length;
          const added = s.directory.find((e) => e.title === "Vue W2");
          return added && s.active === added.id && open === 0 ? s.directory.length : null;
        }),
      );
      R.record(
        'V28 "Manage workspaces…" lists the one workspace (Active, Delete disabled with its reason); New workspace… focuses the title field, Enter creates and opens "Vue W2" and closes the dialog',
        !!rows &&
          (rows[0].text ?? "").includes("Active") &&
          rows[0].deleteDisabled === true &&
          !!rows[0].reason &&
          !!field &&
          created === 2,
        J({ rows, field, created }),
      );
    } finally {
      await multi.context.close().catch(() => {});
    }
  }

  /** The dock and card `id`'s tile on the stage. */
  const dockState = (id) =>
    page.evaluate((cardId) => {
      const dock = document.querySelector("[data-docked-card]");
      const heading = dock?.querySelector("h2");
      const handle = dock?.querySelector("[data-dock-resize]");
      const tile = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
      return {
        id: dock?.getAttribute("data-docked-card") ?? null,
        named: !!heading && dock?.getAttribute("aria-labelledby") === heading.id,
        heading: heading?.textContent?.trim() ?? null,
        inMain: !!dock?.closest("main"),
        view: !!dock?.querySelector(`[data-chlorofil-card="${cardId}"][data-size="full"]`),
        handle: handle
          ? {
              role: handle.getAttribute("role"),
              now: Number(handle.getAttribute("aria-valuenow")),
              min: handle.getAttribute("aria-valuemin"),
              max: handle.getAttribute("aria-valuemax"),
            }
          : null,
        width: dock ? Math.round(dock.getBoundingClientRect().width) : 0,
        undock: !!dock?.querySelector('button[aria-label="Undock"]'),
        placeholder: tile?.hasAttribute("data-docked-tile") ?? null,
        showInDock: !!tile?.querySelector('button[aria-label="Show in dock"]'),
        focusOnTile:
          document.activeElement?.tagName === "ARTICLE" &&
          document.activeElement.getAttribute("data-chlorofil-card") === cardId,
      };
    }, id);

  if (want("V29")) {
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => (await stage(page)).id === "root");
    const r = await call(page, "ui.card.dock", { cardId: b });
    const docked = await until(async () => {
      const d = await dockState(b);
      return d.id === b && d.view && d.placeholder ? d : null;
    });
    R.record(
      'V29 ui.card.dock shows the card in [data-docked-card] beside the stage at 1440px, named by its H2 "Vue B", its full view, Undock, the resize separator; its stage tile is the [data-docked-tile] placeholder with "Show in dock"',
      !r.isError &&
        !!docked &&
        docked.named &&
        docked.heading === "Vue B" &&
        !docked.inMain &&
        docked.undock &&
        docked.showInDock &&
        docked.handle?.role === "separator" &&
        docked.handle.min === "280" &&
        docked.handle.max === "640",
      J({ r: r.text, docked }),
    );
  }

  if (want("V30")) {
    const before = await dockState(b);
    await page.locator("[data-docked-card] [data-dock-resize]").focus();
    await page.keyboard.press("ArrowLeft");
    const after = await until(async () => {
      const d = await dockState(b);
      return d.handle && d.handle.now === (before.handle?.now ?? 0) + 16 ? d : null;
    });
    const saved = await page.evaluate(() => window.__chlorofil.mount.store.getState().ui.dockWidth);
    R.record(
      "V30 ← on the dock's separator widens it by 16px (aria-valuenow, the frame's width) and saves ui.dockWidth",
      !!after && after.width === before.width + 16 && saved === after.handle.now,
      J({ before, after, saved }),
    );
  }

  if (want("V31")) {
    await page.locator('[data-docked-card] button[aria-label="Undock"]').click();
    const undocked = await until(async () => {
      const d = await dockState(b);
      return d.id === null && d.placeholder === false && d.focusOnTile ? d : null;
    });
    R.record(
      "V31 Undock closes the dock; the card's tile is a thumbnail again and has keyboard focus",
      !!undocked,
      J({ undocked, now: await dockState(b) }),
    );
  }

  const LAYOUTS = ["grid", "icons", "list", "table", "board", "calendar", "timeline"];
  /** The root's layout: its name, item count and the ids of its `data-layout-item`s. */
  const layoutOf = () =>
    page.evaluate(() => {
      const el = document.querySelector('main [data-layout][data-layout-owner="root"]');
      return el
        ? {
            layout: el.getAttribute("data-layout"),
            count: Number(el.getAttribute("data-layout-count")),
            items: [...el.querySelectorAll("[data-layout-item]")].map((i) =>
              i.getAttribute("data-layout-item"),
            ),
            tiles: el.querySelectorAll("[data-tile-grid] > article").length,
            leaves: el.querySelectorAll("[data-leaf]").length,
            icons: !!el.querySelector("[data-layout-icons]"),
            listbox: !!el.querySelector('[role="listbox"][aria-multiselectable="true"]'),
            table: !!el.querySelector("table[data-layout-table]"),
            lanes: el.querySelectorAll("[data-lane]").length,
            calendar: el
              .querySelector("[data-layout-calendar]")
              ?.getAttribute("data-layout-calendar"),
            today: el.querySelectorAll('[data-today="true"]').length,
            timeline: !!el.querySelector("[data-layout-timeline]"),
          }
        : null;
    });
  const setRootLayout = (layout) =>
    call(page, "workspace.card.setData", { cardId: "root", data: { layout } });

  if (want("V32")) {
    const children = await page.evaluate(
      () => window.__chlorofil.mount.store.getState().tree.children.length,
    );
    const seen = {};
    for (const layout of LAYOUTS) {
      await setRootLayout(layout);
      seen[layout] = await until(async () => {
        const l = await layoutOf();
        return l?.layout === layout ? l : null;
      });
    }
    const ok = (l) => !!l && l.count === children;
    R.record(
      "V32 the root's layout follows data.layout through grid, icons, list, table, board, calendar and timeline (data-layout, data-layout-count); tiles, icon cells, a listbox, a table grid, lanes, a month with today, a timeline",
      LAYOUTS.every((l) => ok(seen[l])) &&
        seen.grid.tiles + seen.grid.leaves === children &&
        seen.icons.icons &&
        seen.icons.items.length === children &&
        seen.list.listbox &&
        seen.list.items.length === children &&
        seen.table.table &&
        seen.table.items.length === children &&
        seen.board.lanes >= 1 &&
        !!seen.calendar.calendar &&
        seen.calendar.today === 1 &&
        seen.timeline.timeline,
      J({ children, seen }),
    );
  }

  if (want("V33")) {
    await setRootLayout("list");
    await until(async () => ((await layoutOf())?.layout === "list" ? true : null));
    const row = page.locator(`main [data-layout="list"] [role="option"][data-layout-item="${b}"]`);
    await row.click({ modifiers: ["ControlOrMeta"] });
    const bulk = await until(() =>
      page.evaluate((id) => {
        const bar = document.querySelector('main [data-bulk-bar][role="toolbar"]');
        const option = document.querySelector(`main [role="option"][data-layout-item="${id}"]`);
        return bar && option?.getAttribute("aria-selected") === "true"
          ? {
              name: bar.getAttribute("aria-label"),
              count: bar.querySelector('[role="status"]')?.textContent?.trim(),
              items: bar.querySelectorAll("[data-bulk]").length,
              selection: window.__chlorofil.mount.store.getState().ui.selection ?? [],
            }
          : null;
      }, b),
    );
    await call(page, "ui.selection.clear", {});
    const cleared = await until(async () =>
      (await page.locator("main [data-bulk-bar]").count()) === 0 ? true : null,
    );
    await setRootLayout("grid");
    R.record(
      'V33 a Ctrl/Cmd-click on a list row selects it (aria-selected) and shows the bulk bar "Selected cards" with the count and its items; clearing the selection removes it',
      !!bulk &&
        bulk.name === "Selected cards" &&
        bulk.items > 0 &&
        bulk.selection.length === 1 &&
        bulk.selection[0] === b &&
        !!cleared,
      J({ bulk, cleared }),
    );
  }

  /**
   * A synthetic drag (as drag-drop-criteria) of the element `src` over `dst` (CSS selectors) at
   * `xFrac` / `yFrac` of its box: dragstart, two frames, dragover, a frame; reads whether the over
   * was accepted, the open reorder lines, the target's ring classes and the source's
   * `data-dragging`. `drop` drops when accepted; otherwise the drag is cancelled.
   */
  const drag = async (src, dst, { xFrac = 0.5, yFrac = 0.5, drop = true } = {}) => {
    await settleAnimations(page);
    const r = await page.evaluate(
      async ([src, dst, xFrac, yFrac, drop]) => {
        const raf = () => new Promise((f) => requestAnimationFrame(f));
        const s = document.querySelector(src);
        const d = document.querySelector(dst);
        if (!s || !d) return { error: `missing ${!s ? src : dst}` };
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
        s.dispatchEvent(new DragEvent("dragstart", { ...base, clientX: 0, clientY: 0 }));
        await raf();
        await raf();
        effects.dropEffect = "none";
        const rect = d.getBoundingClientRect();
        const opts = {
          ...base,
          clientX: rect.left + rect.width * xFrac,
          clientY: rect.top + rect.height * yFrac,
        };
        const over = new DragEvent("dragover", opts);
        d.dispatchEvent(over);
        await raf();
        const lines = () =>
          [...document.querySelectorAll("[data-reorder-line]")]
            .filter((e) => e.matches(":popover-open"))
            .map((e) => ({ card: e.getAttribute("data-card"), side: e.getAttribute("data-side") }));
        const out = {
          accepted: over.defaultPrevented,
          dragging: s.getAttribute("data-dragging"),
          lines: lines(),
          ring: d.className.split(/\s+/).filter((c) => c.startsWith("ring-")),
        };
        if (drop && over.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
        s.dispatchEvent(new DragEvent("dragend", { ...opts, clientX: 0, clientY: 0 }));
        await raf();
        out.after = lines();
        return out;
      },
      [src, dst, xFrac, yFrac, drop],
    );
    await frames(page, 3);
    return r;
  };
  /** The ids of card `id`'s children, in order. */
  const childIds = (id) =>
    page.evaluate((cardId) => {
      const find = (n) => (n.id === cardId ? n : n.children.map(find).find(Boolean));
      return find(window.__chlorofil.mount.store.getState().tree)?.children.map((c) => c.id) ?? [];
    }, id);
  const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;

  const s1 = await create(page, "root", "Vue S1");
  const s2 = await create(page, "root", "Vue S2");
  await until(async () => ((await tileOf(page, s2)) ? true : null));

  if (want("V34")) {
    const r = await drag(tileSel(s1), tileSel(s2), { xFrac: 0.5 });
    const moved = await until(async () => ((await childIds(s2)).includes(s1) ? true : null));
    R.record(
      "V34 a tile dragged onto another tile's middle: the source is data-dragging, the target ringed (ring-2 ring-primary), the drop nests the card into it",
      !r.error &&
        r.accepted &&
        r.dragging === "true" &&
        r.ring.includes("ring-2") &&
        r.ring.includes("ring-primary") &&
        r.lines.length === 0 &&
        !!moved,
      J({ r, kids: await childIds(s2) }),
    );
  }

  if (want("V35")) {
    if (!(await childIds("root")).includes(s1)) {
      await call(page, "workspace.card.move", { cardId: s1, newParentId: "root" });
      await until(async () => ((await tileOf(page, s1)) ? true : null));
    }
    const before = await childIds("root");
    const r = await drag(tileSel(s1), tileSel(s2), { xFrac: 0.1, drop: false });
    const after = await childIds("root");
    R.record(
      'V35 over a tile\'s left quarter the reorder line opens beside it (data-card, data-side="before"); a cancelled drag clears it and moves nothing',
      !r.error &&
        r.accepted &&
        r.lines.length === 1 &&
        r.lines[0].card === s2 &&
        r.lines[0].side === "before" &&
        r.after.length === 0 &&
        J(before) === J(after),
      J({ r, before, after }),
    );
  }

  if (want("V36")) {
    const first = (await childIds("root")).filter((id) => id === s1 || id === s2)[0];
    const r = await drag(tileSel(first), "main [data-stage-body]", { xFrac: 0.5, yFrac: 0.97 });
    const last = await until(async () => {
      const kids = await childIds("root");
      return kids[kids.length - 1] === first ? kids : null;
    });
    R.record(
      "V36 a tile dropped on the stage body outside any tile goes last into the focused card",
      !r.error && r.accepted && !!last,
      J({ r, last }),
    );
  }

  if (want("V37")) {
    const kid = await create(page, s2, "Vue S2a");
    await call(page, "workspace.nav.focus", { cardId: s2 });
    await until(async () =>
      (await stage(page)).id === s2 && (await tileOf(page, kid)) ? true : null,
    );
    const r = await drag(tileSel(kid), 'main nav[aria-label="Card path"] [data-crumb]');
    const moved = await until(async () => ((await childIds("root")).includes(kid) ? true : null));
    await call(page, "workspace.nav.focus", { cardId: "root" });
    R.record(
      "V37 a tile dropped on the root crumb moves the card into the root",
      !r.error && r.accepted && !!moved,
      J({ r, moved, kids: await childIds("root") }),
    );
  }

  /** The toast stack: whether it shows, where it sits, and its toasts. */
  const toasts = () =>
    page.evaluate(() => {
      const stack = document.querySelector("[data-toast-stack]");
      return {
        stack: !!stack,
        open: !!stack?.matches(":popover-open"),
        live: stack?.getAttribute("aria-live") ?? null,
        inDialog: stack?.parentElement?.tagName === "DIALOG",
        items: [...(stack?.querySelectorAll("[data-chlorofil-toast]") ?? [])].map((t) => ({
          id: t.getAttribute("data-chlorofil-toast"),
          level: t.getAttribute("data-level"),
          role: t.getAttribute("role"),
          text: t.querySelector("p")?.textContent?.trim() ?? null,
          action: t.querySelector("[data-toast-action]")?.textContent?.trim() ?? null,
        })),
      };
    });
  const toastWith = async (text) =>
    until(async () => {
      const t = await toasts();
      const item = t.items.find((i) => i.text === text);
      return item ? { ...t, item } : null;
    });
  const toastGone = (text) =>
    until(async () => ((await toasts()).items.some((i) => i.text === text) ? null : true));

  if (want("V38")) {
    await call(page, "ui.notify", { level: "info", text: "Vue info toast" });
    const shown = await toastWith("Vue info toast");
    if (shown) {
      await page
        .locator(`[data-chlorofil-toast="${shown.item.id}"] button[aria-label]`)
        .last()
        .click();
    }
    const gone = shown ? await toastGone("Vue info toast") : null;
    R.record(
      'V38 ui.notify: the toast shows in the open [data-toast-stack] popover (aria-live="polite"), data-level="info", no role; its Dismiss removes it',
      !!shown &&
        shown.open &&
        shown.live === "polite" &&
        shown.item.level === "info" &&
        shown.item.role === null &&
        !!gone,
      J({ shown, gone }),
    );
  }

  if (want("V39")) {
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => (await stage(page)).id === "root");
    await call(page, "ui.notify", {
      level: "error",
      text: "Vue error toast",
      action: { label: "Show B", tool: "workspace.nav.focus", args: { cardId: b } },
    });
    const shown = await toastWith("Vue error toast");
    if (shown) {
      await page.locator(`[data-chlorofil-toast="${shown.item.id}"] [data-toast-action]`).click();
    }
    const landed = shown
      ? await until(async () => ((await stage(page)).id === b ? true : null))
      : null;
    const gone = shown ? await toastGone("Vue error toast") : null;
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => (await stage(page)).id === "root");
    R.record(
      'V39 an error toast is role="alert" with its action button; the action runs its tool (the stage zooms to the card) and dismisses the toast',
      !!shown &&
        shown.item.level === "error" &&
        shown.item.role === "alert" &&
        shown.item.action === "Show B" &&
        !!landed &&
        !!gone,
      J({ shown, landed, gone }),
    );
  }

  if (want("V40")) {
    await call(page, "ui.settings.open", { cardId: b });
    const dialog = await until(() =>
      page.evaluate(() => [...document.querySelectorAll("dialog")].some((d) => d.open) || null),
    );
    await call(page, "ui.notify", {
      level: "warning",
      text: "Vue toast over a dialog",
      sticky: true,
    });
    const over = await toastWith("Vue toast over a dialog");
    await page.keyboard.press("Escape");
    const back = await until(async () => {
      const t = await toasts();
      const open = await page.evaluate(() =>
        [...document.querySelectorAll("dialog")].some((d) => d.open),
      );
      return !open && !t.inDialog && t.open ? t : null;
    });
    if (over) await call(page, "ui.notify.dismiss", { id: over.item.id });
    R.record(
      "V40 with a modal dialog open, the toast stack joins it (inside the open <dialog>, still a popover); once the dialog closes it leaves it",
      !!dialog && !!over && over.inDialog && over.open && !!back,
      J({ dialog, over, back }),
    );
  }

  /** Keyboard focus on the stage heading (outside any editable target). */
  const focusHeading = () =>
    page.evaluate(() => document.getElementById("chlorofil-stage-title")?.focus());
  const panelExpanded = () =>
    page.evaluate(
      () =>
        document.querySelector("main [data-panel-toggle]")?.getAttribute("aria-expanded") ?? null,
    );

  if (want("V41")) {
    await call(page, "workspace.nav.focus", { cardId: b });
    await until(async () => (await stage(page)).id === b);
    await focusHeading();
    await page.keyboard.press("ControlOrMeta+k");
    const switcher = await until(async () => {
      const f = await focusState();
      return f.role === "combobox" && f.inDialog?.startsWith("Jump to card") ? f : null;
    });
    await page.keyboard.press("Escape");
    const closed = await until(() =>
      page.evaluate(() => ![...document.querySelectorAll("dialog")].some((d) => d.open) || null),
    );
    await focusHeading();
    const before = await panelExpanded();
    await page.keyboard.press("ControlOrMeta+Backslash");
    const toggled = await until(async () => {
      const now = await panelExpanded();
      return now !== null && now !== before ? now : null;
    });
    await page.keyboard.press("ControlOrMeta+Backslash");
    const restored = await until(async () => ((await panelExpanded()) === before ? true : null));
    await focusHeading();
    await page.keyboard.press("Alt+ArrowUp");
    const up = await until(async () => ((await stage(page)).id === "root" ? true : null));
    R.record(
      "V41 the key controller: Ctrl/Cmd+K opens the switcher (combobox focused), Escape closes it; Ctrl/Cmd+\\ toggles the panel both ways; Alt+↑ zooms out to the parent",
      !!switcher && !!closed && !!toggled && !!restored && !!up,
      J({ switcher, closed, before, toggled, restored, up }),
    );
  }

  if (want("V42")) {
    await call(page, "workspace.nav.focus", { cardId: b });
    await until(async () => (await stage(page)).id === b);
    await focusHeading();
    await page.keyboard.press("Escape");
    const out = await until(async () => {
      const s = await stage(page, b);
      return s.id === "root" && s.onTile ? s : null;
    });
    await focusHeading();
    await page.keyboard.press("Shift+Slash");
    const shortcuts = await until(() =>
      page.evaluate(() => {
        const main = document.querySelector("main[data-chlorofil-card]");
        const id = main?.getAttribute("data-chlorofil-card");
        const { tree } = window.__chlorofil.mount.store.getState();
        const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
        const node = id ? find(tree) : null;
        return node?.type === "shortcuts" && main?.querySelector("[data-shortcuts-list]")
          ? node.type
          : null;
      }),
    );
    R.record(
      "V42 Escape on the stage zooms out one level, focus on the tile of the card left; ? opens the shortcuts card on the stage ([data-shortcuts-list])",
      !!out && shortcuts === "shortcuts",
      J({ out, shortcuts }),
    );
  }

  /** The open modal dialog: its name, title, radios, rows and the focused element's role. */
  const dialogState = () =>
    page.evaluate(() => {
      const d = [...document.querySelectorAll("dialog")].find(
        (e) => e.open && !e.hasAttribute("data-exit-copy"),
      );
      if (!d) return null;
      const labelId = d.getAttribute("aria-labelledby");
      return {
        title: (labelId ? document.getElementById(labelId)?.textContent : "")?.trim() ?? "",
        radios: [...d.querySelectorAll('[role="radio"]')].map((r) => ({
          text: r.textContent?.trim(),
          checked: r.getAttribute("aria-checked"),
        })),
        rows: [...d.querySelectorAll('[role="option"][data-picker-id]')].map((r) => ({
          id: r.getAttribute("data-picker-id"),
          disabled: r.getAttribute("aria-disabled") === "true",
        })),
        focus: document.activeElement?.getAttribute("role") ?? null,
        focusText: document.activeElement?.textContent?.trim() ?? null,
        details: !!d.querySelector("details > summary"),
      };
    });
  /** Card `id`'s node in the store (type, data, parent's children) or null. */
  const nodeOf = (id) =>
    page.evaluate((cardId) => {
      const find = (n) => (n.id === cardId ? n : n.children.map(find).find(Boolean));
      const n = find(window.__chlorofil.mount.store.getState().tree);
      return n ? { type: n.type, data: n.data, title: n.title, binned: !!n.binned } : null;
    }, id);

  await call(page, "workspace.nav.focus", { cardId: "root" });
  await until(async () => ((await stage(page)).id === "root" ? true : null));

  if (want("V43")) {
    await page.evaluate(() => {
      window.__vueHold = window.__chlorofil.mount.hold("Vue upload running");
    });
    const shown = await until(() =>
      page.evaluate(() => {
        const el = document.querySelector("[data-page-hold]");
        return el
          ? {
              role: el.getAttribute("role"),
              text: el.textContent?.trim(),
              underBar:
                !!el.closest("main") && !!el.previousElementSibling?.matches("main > header"),
            }
          : null;
      }),
    );
    await page.evaluate(() => window.__vueHold?.release());
    const gone = await until(() =>
      page.evaluate(() => (document.querySelector("[data-page-hold]") ? null : true)),
    );
    R.record(
      'V43 hold(reason) shows the [data-page-hold] role="status" strip with the reason under the stage title bar; release removes it',
      !!shown &&
        shown.role === "status" &&
        shown.text === "Vue upload running" &&
        shown.underBar &&
        !!gone,
      J({ shown, gone }),
    );
  }

  if (want("V44")) {
    await page.evaluate(() => {
      const orig = Storage.prototype.setItem;
      window.__vueFull = true;
      Storage.prototype.setItem = function (k, v) {
        if (window.__vueFull && this === window.localStorage && k.startsWith("chlorofil")) {
          throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
        }
        return orig.call(this, k, v);
      };
    });
    const q = await create(page, "root", "Vue quota probe");
    const failed = await until(() =>
      page.evaluate(() => {
        const el = document.querySelector('main [role="alert"]');
        return el && /Not saved/.test(el.textContent ?? "")
          ? {
              text: el.textContent?.trim(),
              underBar: !!el.previousElementSibling?.matches("main > header"),
              attr: document.documentElement.hasAttribute("data-save-failed"),
            }
          : null;
      }),
    );
    await page.evaluate(() => (window.__vueFull = false));
    await call(page, "workspace.card.rename", { cardId: q, title: "Vue quota recovered" });
    const cleared = await until(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('main [role="alert"]')].some((e) =>
          /Not saved/.test(e.textContent ?? ""),
        )
          ? null
          : true,
      ),
    );
    R.record(
      '[PROXY: Storage.setItem throws QuotaExceededError] V44 a failed save shows the "Not saved" role="alert" banner under the stage title bar (html[data-save-failed]); the next good save removes it',
      !!failed && failed.underBar && failed.attr && !!cleared,
      J({ failed, cleared }),
    );
  }

  const pp = await create(page, "root", "Vue Pick P");
  const pq = await create(page, "root", "Vue Pick Q");
  await until(async () => ((await tileOf(page, pq)) ? true : null));

  if (want("V45")) {
    await call(page, "ui.movePicker.open", { cardId: pp });
    const open = await until(async () => {
      const d = await dialogState();
      return d?.rows.length ? d : null;
    });
    const rowOf = (id) => open?.rows.find((r) => r.id === id);
    await page
      .locator(`dialog:not([data-exit-copy]) [role="option"][data-picker-id="${pq}"]`)
      .click();
    const moved = await until(async () => ((await childIds(pq)).includes(pp) ? true : null));
    const closed = await noDialog();
    R.record(
      "V45 ui.movePicker.open: the card picker with the filter combobox focused, Move / Copy radios on Move, the root (current parent) and the card itself disabled; a click on another card moves it there and closes the picker",
      !!open &&
        open.title.startsWith("Move") &&
        open.focus === "combobox" &&
        open.radios.length === 2 &&
        open.radios[0].checked === "true" &&
        rowOf("root")?.disabled === true &&
        rowOf(pp)?.disabled === true &&
        rowOf(pq)?.disabled === false &&
        !!moved &&
        !!closed,
      J({ open, moved, closed }),
    );
  }

  if (want("V46")) {
    const before = (await childIds("root")).length;
    await call(page, "ui.copyPicker.open", { cardId: pq });
    const open = await until(async () => {
      const d = await dialogState();
      return d?.rows.length ? d : null;
    });
    await page
      .locator('dialog:not([data-exit-copy]) [role="option"][data-picker-id="root"]')
      .click();
    const copied = await until(async () =>
      (await childIds("root")).length === before + 1 ? true : null,
    );
    const closed = await noDialog();
    R.record(
      "V46 ui.copyPicker.open starts on Copy (its radio checked, the title Copy …); choosing the root copies the card there",
      !!open &&
        open.title.startsWith("Copy") &&
        open.radios[1]?.checked === "true" &&
        !!copied &&
        !!closed,
      J({ open, copied, closed }),
    );
  }

  if (want("V47")) {
    const before = await childIds("root");
    await call(page, "ui.linkPicker.open", { parentId: "root" });
    const open = await until(async () => {
      const d = await dialogState();
      return d?.rows.length ? d : null;
    });
    await page
      .locator(`dialog:not([data-exit-copy]) [role="option"][data-picker-id="${pq}"]`)
      .click();
    const made = await until(async () => {
      const added = (await childIds("root")).filter((id) => !before.includes(id));
      return added.length === 1 ? added[0] : null;
    });
    const link = made ? await nodeOf(made) : null;
    const closed = await noDialog();
    R.record(
      'V47 ui.linkPicker.open: "Link to an existing card" without the Move / Copy toggle; choosing a card creates a link card to it under the parent',
      !!open &&
        open.title === "Link to an existing card" &&
        open.radios.length === 0 &&
        link?.type === "link" &&
        link?.data?.target?.ref === pq &&
        !!closed,
      J({ open, link, closed }),
    );
  }

  if (want("V48")) {
    const victim = await create(page, "root", "Vue confirm victim");
    await call(page, "workspace.card.trash", { cardId: victim });
    const ask = () =>
      page.evaluate((id) => {
        window.__vueAsked = window.__chlorofil.registry
          .callTool("workspace.card.delete", { cardId: id }, "assistant")
          .then((r) => ({ isError: !!r.isError }));
      }, victim);
    await ask();
    const first = await until(async () => {
      const d = await dialogState();
      return d &&
        (await page
          .locator('dialog:not([data-exit-copy]) button[data-confirm-answer="once"]')
          .count())
        ? d
        : null;
    });
    await page.locator("dialog:not([data-exit-copy]) button", { hasText: "Cancel" }).click();
    const declined = await page.evaluate(() => window.__vueAsked);
    const kept = await nodeOf(victim);
    await noDialog();
    await ask();
    await until(async () =>
      (await page
        .locator('dialog:not([data-exit-copy]) button[data-confirm-answer="once"]')
        .count())
        ? true
        : null,
    );
    await page.locator('dialog:not([data-exit-copy]) button[data-confirm-answer="once"]').click();
    const allowed = await page.evaluate(() => window.__vueAsked);
    const gone = await until(async () => ((await nodeOf(victim)) ? null : true));
    R.record(
      "V48 an assistant's workspace.card.delete asks the registry's confirmation (Allow, Cancel focused, a Details disclosure); Cancel declines and keeps the card, Allow deletes it",
      !!first &&
        first.focusText === "Cancel" &&
        first.details &&
        declined?.isError === true &&
        !!kept &&
        allowed?.isError === false &&
        !!gone,
      J({ first, declined, kept, allowed, gone }),
    );
  }

  if (want("V49")) {
    const hasTrash = await page.evaluate(() =>
      JSON.stringify(window.__chlorofil.mount.store.getState().tree).includes('"type":"trash"'),
    );
    if (!hasTrash) await call(page, "workspace.card.create", { parentId: "root", type: "trash" });
    const leaving = await create(page, "root", "Vue leaving");
    await until(async () => ((await tileOf(page, leaving)) ? true : null));
    await settleAnimations(page);
    await page.evaluate(() => {
      window.__vueExits = [];
      new MutationObserver((records) => {
        for (const r of records) {
          for (const n of r.addedNodes) {
            if (n instanceof Element && n.hasAttribute("data-card-exit")) {
              window.__vueExits.push(n.getAttribute("data-card-exit"));
            }
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    const trashed = await call(page, "workspace.card.trash", { cardId: leaving });
    const exited = await until(() =>
      page.evaluate((id) => (window.__vueExits.includes(id) ? true : null), leaving),
    );
    await call(page, "ui.card.dock", { cardId: pq });
    const scopes = await until(() =>
      page.evaluate(() => {
        const main = document.querySelector("main[data-chlorofil-card]");
        const dock = document.querySelector("[data-docked-card]");
        return dock
          ? {
              main: main?.hasAttribute("data-motion-scope") ?? false,
              dock: dock.hasAttribute("data-motion-scope"),
            }
          : null;
      }),
    );
    await call(page, "ui.card.undock", {});
    R.record(
      "V49 card motion: the stage <main> and the dock are data-motion-scope; a trashed tile on the stage leaves a [data-card-exit] copy",
      !trashed.isError && !!exited && !!scopes && scopes.main && scopes.dock,
      J({ trashed: trashed.isError ? trashed.text : "ok", exited, scopes }),
    );
  }

  if (want("V50")) {
    const many = await create(page, "root", "Vue many");
    for (let i = 0; i < 30; i++) await create(page, many, `Vue many ${String(i + 1)}`);
    await page.evaluate((id) => {
      window.__vueCounts = [];
      const sample = () => {
        const main = document.querySelector("main[data-chlorofil-card]");
        if (main?.getAttribute("data-chlorofil-card") === id) {
          window.__vueCounts.push(main.querySelectorAll("[data-tile-grid] > article").length);
        }
        if (window.__vueCounts.length < 20) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }, many);
    await call(page, "workspace.nav.focus", { cardId: many });
    const counts = await until(() =>
      page.evaluate(() => (window.__vueCounts.length >= 20 ? window.__vueCounts : null)),
    );
    const first = counts?.find((n) => n > 0);
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await until(async () => ((await stage(page)).id === "root" ? true : null));
    R.record(
      "V50 the first render of a zoom into a card with 30 children mounts fewer tiles (the ones that paint), all 30 after the paint",
      first !== undefined && first < 30 && counts.at(-1) === 30,
      J({ counts }),
    );
  }

  if (want("V51")) {
    const list = await create(page, "root", "Vue preview");
    const l1 = await create(page, list, "Vue preview 1");
    await create(page, list, "Vue preview 2");
    const mover = await create(page, "root", "Vue preview mover");
    await call(page, "workspace.card.setData", { cardId: list, data: { preview: "list" } });
    const rowSel = `main article[data-chlorofil-card="${list}"] [data-child-preview="list"] button[data-chlorofil-card="${l1}"]`;
    const asList = await until(() =>
      page.evaluate((sel) => {
        const b = document.querySelector(sel);
        return b
          ? {
              label: b.getAttribute("aria-label"),
              draggable: b.parentElement?.getAttribute("draggable"),
            }
          : null;
      }, rowSel),
    );
    await call(page, "workspace.card.setData", { cardId: list, data: { preview: "table" } });
    const asTable = await until(() =>
      page.evaluate((id) => {
        const t = document.querySelector(
          `main article[data-chlorofil-card="${id}"] [data-child-preview="table"]`,
        );
        const rows = t?.querySelectorAll("tbody tr").length ?? 0;
        return rows === 2 ? { rows, heads: t.querySelectorAll("thead th").length } : null;
      }, list),
    );
    await call(page, "workspace.card.setData", { cardId: list, data: { preview: "list" } });
    await until(() => page.evaluate((sel) => !!document.querySelector(sel) || null, rowSel));
    const r = await drag(
      `main article[data-chlorofil-card="${mover}"]`,
      `main article[data-chlorofil-card="${list}"] [data-child-preview="list"] > div:has(> button[data-chlorofil-card="${l1}"])`,
      { yFrac: 0.5 },
    );
    const nested = await until(async () => ((await childIds(l1)).includes(mover) ? true : null));
    R.record(
      'V51 preview "list": the children as [data-child-preview="list"] Open rows (draggable); "table": two tbody rows under three heads; a tile dropped on a row\'s middle nests into that child',
      !!asList &&
        asList.label?.startsWith("Open") &&
        asList.draggable === "true" &&
        !!asTable &&
        asTable.heads === 3 &&
        !r.error &&
        r.accepted &&
        !!nested,
      J({ asList, asTable, r, nested }),
    );
  }
  if (want("V52")) {
    const port = await freePort();
    const FAKE_URL = `http://127.0.0.1:${port}`;
    const fake = await startFake(port);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const lateLog = [];
    try {
      const api = (method, path, body) =>
        fetch(`${FAKE_URL}${path}`, {
          method,
          headers: { Authorization: "Bearer user:a", "Content-Type": "application/json" },
          body: J(body),
        });
      const A = "a0000000-0000-4000-8000-0000000000a5";
      const B = "b0000000-0000-4000-8000-0000000000b5";
      await api("POST", "/workspaces", { id: A, title: "Alpha" });
      await api("POST", "/workspaces", { id: B, title: "Beta" });
      const page = await context.newPage();
      captureConsole(page, lateLog, "[vue backend] ");
      if (process.env.DEBUG)
        page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
      await page.addInitScript(
        (id) => localStorage.setItem("chlorofil:tenant:local:workspaces:active", id),
        A,
      );
      const query = `?backend=${encodeURIComponent(FAKE_URL)}&ws=${A}&token=user:a&poll=1`;
      const ready = async () => {
        await page
          .locator("main[data-chlorofil-card]")
          .waitFor({ state: "visible", timeout: 15000 });
        await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
      };
      const shareTool = () =>
        page.evaluate(() =>
          window.__chlorofil.registry
            .listTools("ui")
            .some((t) => t.name === "workspace.share.grant"),
        );
      const open = (id) => call(page, "workspace.directory.open", { workspaceId: id });
      await page.goto(new URL(hostPage(SHELL) + query, BASE_URL).href, { waitUntil: "load" });
      await ready();
      const visitB = await open(B);
      const onB = await until(shareTool);
      const backToA = await open(A);
      await page.reload({ waitUntil: "load" });
      await ready();
      const onA = await until(shareTool);
      await page.route(`${FAKE_URL}/**`, (route) => route.abort());
      const offline = await open(B);
      const before = await shareTool();
      await page.unroute(`${FAKE_URL}/**`);
      const after = await untilWith({ timeout: 15000 })(shareTool);
      R.record(
        "V52 a workspace opened after boot while the backend is unreachable gets its share tools once its capabilities arrive, without a remount",
        !visitB.isError &&
          !!onB &&
          !backToA.isError &&
          !!onA &&
          !offline.isError &&
          before === false &&
          !!after,
        J({
          visitB: visitB.isError ?? false,
          onB,
          onA,
          offline: offline.isError ? offline.text : false,
          before,
          after,
        }),
      );
    } finally {
      await context.close().catch(() => {});
      fake.kill("SIGTERM");
      log.push(
        ...lateLog.filter(
          (l) =>
            !/Failed to load resource|ERR_FAILED|ERR_CONNECTION_REFUSED|EventSource/.test(l.text),
        ),
      );
    }
  }
  if (want("V53")) {
    const { context, page: p } = await fresh();
    try {
      const a = await call(p, "workspace.card.create", { parentId: "root", title: "Hazard A" });
      const id = a.data.id;
      await frames(p, 4);
      const kids = async () =>
        p.evaluate(() => document.querySelectorAll("main article[data-chlorofil-card]").length);
      const before = await kids();
      const button = p.locator(
        `main article[data-chlorofil-card="${id}"] [data-card-menu-button="${id}"]`,
      );
      await button.click();
      await p.locator('#chlorofil-card-menu [data-menu-item][data-label="Duplicate"]').click();
      const duplicated = await until(async () => ((await kids()) === before + 1 ? true : null));
      await button.click();
      await p.locator('#chlorofil-card-menu [data-menu-item][data-label="Size"]').click();
      await p.locator('[data-menu-popup] [data-menu-item][data-label="Wide"]').click();
      const sized = await until(async () => ((await tileOf(p, id))?.span === "2x2" ? true : null));
      const focus = await until(async () => {
        const f = await p.evaluate(() => {
          const el = document.activeElement;
          return {
            tag: el?.tagName ?? null,
            menuButton: el?.getAttribute("data-card-menu-button") ?? null,
          };
        });
        return f.tag !== "BODY" ? f : null;
      });
      R.record(
        "V53 a menu's chosen item runs after the menu closes (Duplicate adds the copy; Size ▸ Wide makes the tile 2x2); focus is back on the ⋮, not the body",
        !!duplicated && !!sized && focus?.menuButton === id,
        J({ before, duplicated, sized, focus }),
      );
    } finally {
      await context.close().catch(() => {});
    }
  }

  if (want("V54")) {
    const { context, page: p } = await fresh();
    try {
      const ids = [];
      for (const t of ["H2 A", "H2 B", "H2 C"]) ids.push(await create(p, "root", t));
      const [a, b, c] = ids;
      await frames(p, 4);
      const mark = () =>
        p.evaluate((cardId) => {
          const tile = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
          const view = tile?.querySelector(`[data-chlorofil-card="${cardId}"][data-size]`);
          if (tile) tile.__hazard = 1;
          if (view) view.__hazard = 1;
          return !!tile && !!view;
        }, b);
      const kept = () =>
        p.evaluate((cardId) => {
          const tile = document.querySelector(`main article[data-chlorofil-card="${cardId}"]`);
          const view = tile?.querySelector(`[data-chlorofil-card="${cardId}"][data-size]`);
          return { tile: tile?.__hazard === 1, view: view?.__hazard === 1 };
        }, b);
      const marked = await mark();
      await call(p, "workspace.card.create", { parentId: "root", title: "H2 first", index: 0 });
      await frames(p, 6);
      await settleAnimations(p);
      const afterInsert = await kept();
      await call(p, "workspace.card.move", { cardId: c, newParentId: "root", index: 1 });
      await frames(p, 6);
      await settleAnimations(p);
      const afterMove = await kept();
      R.record(
        "V54 a tile and its view container keep their DOM nodes when a sibling is inserted before them and when another tile moves past them",
        marked && afterInsert.tile && afterInsert.view && afterMove.tile && afterMove.view,
        J({ a, marked, afterInsert, afterMove }),
      );
    } finally {
      await context.close().catch(() => {});
    }
  }

  if (want("V55")) {
    const { context, page: p } = await fresh();
    try {
      const ids = [];
      for (const t of ["H3 A", "H3 B", "H3 C"]) ids.push(await create(p, "root", t));
      const c = ids[2];
      await frames(p, 4);
      await p.locator(`main article[data-chlorofil-card="${c}"]`).focus();
      await p.keyboard.press("Alt+Shift+ArrowLeft");
      const result = await until(async () => {
        const r = await p.evaluate((cardId) => {
          const tiles = [...document.querySelectorAll("main article[data-chlorofil-card]")].map(
            (el) => el.getAttribute("data-chlorofil-card"),
          );
          const el = document.activeElement;
          return {
            order: tiles,
            focusCard: el?.getAttribute("data-chlorofil-card") ?? null,
            focusTag: el?.tagName ?? null,
            connected: !!el?.isConnected,
          };
        }, c);
        return r.order.indexOf(c) === 1 ? r : null;
      });
      R.record(
        "V55 after Alt+Shift+← on a focused tile, focus is on that card's rendered tile (connected) in its new place",
        !!result && result.focusCard === c && result.focusTag === "ARTICLE" && result.connected,
        J({ result }),
      );
    } finally {
      await context.close().catch(() => {});
    }
  }

  if (want("V56")) {
    const { context, page: p } = await fresh();
    try {
      const box = await create(p, "root", "H11 box");
      const moving = await create(p, "root", "H11 moving");
      await frames(p, 4);
      await call(p, "workspace.card.move", { cardId: moving, newParentId: box });
      await frames(p, 6);
      await call(p, "workspace.card.move", { cardId: moving, newParentId: "root" });
      await frames(p, 6);
      await settleAnimations(p);
      const seen = await p.evaluate((cardId) => {
        const tiles = document.querySelectorAll(`main article[data-chlorofil-card="${cardId}"]`);
        const views =
          tiles[0]?.querySelectorAll(`[data-chlorofil-card="${cardId}"][data-size]`) ?? [];
        return { tiles: tiles.length, views: views.length };
      }, moving);
      const tile = await tileOf(p, moving);
      R.record(
        "V56 a card moved into a sibling container and back shows one tile with one view container, its title intact",
        seen.tiles === 1 && seen.views === 1 && tile?.title === "H11 moving" && !!tile?.view,
        J({ seen, tile }),
      );
    } finally {
      await context.close().catch(() => {});
    }
  }

  await apart("V57", async (p) => {
    await p.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      const view = (text) => ({
        mount: (el) => {
          el.textContent = text;
          return { update() {}, unmount() {} };
        },
      });
      window.__loads = 0;
      core.registerCardType({
        type: "v57-lazy",
        label: "Lazy",
        icon: { name: "file-text" },
        defaultData: () => ({}),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: false,
        summarize: () => ({ text: "lazy" }),
        views: {
          thumbnail: view("thumb"),
          full: async () => {
            window.__loads += 1;
            if (window.__loads === 1) throw new Error("chunk gone");
            return { default: view("loaded at last") };
          },
        },
      });
    });
    const made = await call(p, "workspace.card.create", { parentId: "root", type: "v57-lazy" });
    await call(p, "workspace.nav.focus", { cardId: made.data.id });
    const alert = p.locator("main [role=alert]");
    await alert.waitFor({ state: "visible", timeout: 5000 });
    const failed = await alert.innerText();
    await alert.getByRole("button", { name: "Reload card" }).click();
    const shown = await until(() =>
      p.evaluate(() =>
        document.querySelector("main [data-stage-body]")?.textContent.includes("loaded at last"),
      ),
    );
    const loads = await p.evaluate(() => window.__loads);
    R.record(
      "V57 Reload card on a view whose lazy load failed loads it again and shows the view",
      /chunk gone/.test(failed) && !!shown && loads === 2,
      J({ failed, shown, loads }),
    );
  });

  await apart("V58", async (p) => {
    const target = await create(p, "root", "V58 target");
    const box = await create(p, "root", "V58 box");
    const first = await create(p, box, "V58 first");
    await call(p, "workspace.card.setData", { cardId: box, data: { layout: "tabs" } });
    await call(p, "workspace.nav.focus", { cardId: box });
    const strip = p.locator("main [data-tab-strip]");
    await strip.waitFor({ timeout: 5000 });
    const selected = () =>
      strip.locator('[role="tab"][aria-selected="true"]').getAttribute("data-layout-item");
    const linkFromPlus = async () => {
      await strip.getByRole("button", { name: "Add card", exact: true }).click();
      await p.getByRole("menuitem", { name: "Link to existing card…" }).click();
      const dialog = p.locator("dialog:not([data-exit-copy])[open]");
      await dialog.locator(`[data-picker-id="${target}"]`).waitFor({ timeout: 5000 });
      return dialog;
    };
    await linkFromPlus();
    await p.keyboard.press("Escape");
    await until(async () => (await p.locator("dialog:not([data-exit-copy])[open]").count()) === 0);
    const other = await create(p, box, "V58 from elsewhere");
    await strip.locator(`[data-layout-item="${other}"]`).waitFor({ timeout: 5000 });
    await frames(p, 10);
    const afterCancel = await selected();
    const dialog = await linkFromPlus();
    await dialog.locator(`[data-picker-id="${target}"]`).click();
    const linked = await until(async () => {
      const id = await selected();
      return id !== first && id !== other ? id : null;
    });
    R.record(
      "V58 a tab strip's Plus activates the card it added: a cancelled link picker leaves the active tab alone when a card arrives later; a chosen link becomes the active tab",
      afterCancel === first && !!linked,
      J({ first, other, afterCancel, linked }),
    );
  });

  await apart("V59", async (p) => {
    const { first, second } = await cellsStage(p, "table", {
      columns: [{ ref: { fact: "label" }, label: "Label", edit: "setLabel" }],
    });
    const input = p.locator(`main [data-layout-item="${first}"] [data-cell] input`);
    await input.click();
    await input.pressSequentially("typed");
    await call(p, "workspace.card.rename", { cardId: second, title: "Renamed elsewhere" });
    await call(p, "workspace.card.rename", { cardId: first, title: "Its own row too" });
    await frames(p, 6);
    const draft = await input.inputValue();
    const focused = await input.evaluate((el) => el === document.activeElement);
    R.record(
      "V59 a value being typed into a table cell keeps its draft and focus when another card and its own row change",
      draft === "typed" && focused,
      J({ draft, focused }),
    );
  });

  await apart("V60", async (p) => {
    await p.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      window.__loads = 0;
      core.registerCardType({
        type: "v60-broken",
        label: "Broken",
        icon: { name: "file-text" },
        defaultData: () => ({}),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: false,
        summarize: () => ({ text: "broken" }),
        views: {
          thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
          full: () => {
            window.__loads += 1;
            return Promise.reject(new Error("chunk gone"));
          },
        },
      });
    });
    const made = await call(p, "workspace.card.create", { parentId: "root", type: "v60-broken" });
    await call(p, "workspace.nav.focus", { cardId: made.data.id });
    await p.locator("main [role=alert]").waitFor({ state: "visible", timeout: 5000 });
    for (const title of ["Once", "Twice"]) {
      await call(p, "workspace.card.rename", { cardId: made.data.id, title });
      await frames(p, 6);
    }
    const loads = await p.evaluate(() => window.__loads);
    const alerts = await p.locator("main [role=alert]").count();
    R.record(
      "V60 a view whose lazy load failed is not loaded again by a change of the card, only by Reload card",
      loads === 1 && alerts === 1,
      J({ loads, alerts }),
    );
  });

  await apart("V61", async (p) => {
    const { first } = await cellsStage(p, "icons");
    await settleAnimations(p);
    const view = p.locator(`main [data-layout-item="${first}"] [data-size="icon"]`);
    const mark = await view.evaluate((el) => {
      el.__mark = true;
      return window.__iconMounts;
    });
    await call(p, "workspace.card.rename", { cardId: first, title: "Renamed" });
    await frames(p, 6);
    const kept = await view.evaluate((el) => el.__mark === true && el.textContent === "cell");
    const mounts = await p.evaluate(() => window.__iconMounts);
    R.record(
      "V61 a type's icon view stays mounted when its card changes (03-views §1.2 rules 2-3)",
      kept && mounts === mark,
      J({ kept, mark, mounts }),
    );
  });

  await apart("V62", async (p) => {
    const due = { fact: "due" };
    const { box, first, second } = await cellsStage(p, "calendar", { date: due });
    const kept = {};
    for (const layout of ["calendar", "timeline"]) {
      await call(p, "workspace.card.setData", {
        cardId: box,
        data: { layout, layoutOptions: { date: due, start: due } },
      });
      const item = p.locator(`main [data-layout="${layout}"] [data-layout-item="${second}"]`);
      await item.waitFor({ timeout: 5000 });
      await item.focus();
      await call(p, "workspace.card.rename", { cardId: first, title: `Renamed in ${layout}` });
      await call(p, "workspace.card.rename", { cardId: second, title: `Mine in ${layout}` });
      await frames(p, 6);
      kept[layout] = await p.evaluate(() => {
        const el = document.activeElement;
        return { id: el?.getAttribute("data-layout-item"), text: el?.textContent };
      });
    }
    R.record(
      "V62 a focused calendar item and a focused timeline bar keep focus when cards change, and show their own new title",
      Object.entries(kept).every(
        ([layout, el]) => el.id === second && !!el.text?.includes(`Mine in ${layout}`),
      ),
      J({ second, kept }),
    );
  });

  await apart("V63", async (p) => {
    const { first } = await cellsStage(p, "table", {
      columns: [{ ref: { fact: "done" }, label: "Done", edit: "setDone" }],
    });
    const box = p.locator(`main [data-layout-item="${first}"] [data-cell] input[type=checkbox]`);
    await box.click();
    await p.locator("[data-toast-stack] [data-level=error]").waitFor({ timeout: 5000 });
    await frames(p, 6);
    const checked = await box.isChecked();
    R.record(
      "V63 a table cell's checkbox shows the stored value again when the type refuses the edit",
      !checked,
      J({ checked }),
    );
  });

  await apart("V64", async (p) => {
    const { first } = await cellsStage(p, "table", {
      columns: [{ ref: { fact: "tone" }, label: "Tone", edit: "setTone" }],
    });
    const select = p.locator(`main [data-layout-item="${first}"] [data-cell] select`);
    await select.selectOption("refused");
    await p.locator("[data-toast-stack] [data-level=error]").waitFor({ timeout: 5000 });
    await frames(p, 6);
    const shown = await select.inputValue();
    R.record(
      "V64 a table cell's select shows the stored value again when the type refuses the edit",
      shown === "calm",
      J({ shown }),
    );
  });

  if (want("V65")) {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const fake = await startFake(port);
    const ws = "a0000000-0000-4000-8000-0000000000c5";
    const lateLog = [];
    let context;
    try {
      await fetch(`${url}/workspaces`, {
        method: "POST",
        headers: { Authorization: "Bearer user:a", "Content-Type": "application/json" },
        body: J({ id: ws, title: "Shared" }),
      });
      const query = `?backend=${encodeURIComponent(url)}&ws=${ws}&token=user:a&poll=1`;
      const opened = await fresh(query, lateLog);
      context = opened.context;
      const p = opened.page;
      await until(async () => !(await call(p, "ui.share.open", { cardId: "root" })).isError);
      const role = p.getByLabel("Role of a", { exact: true });
      await role.waitFor({ timeout: 5000 });
      await role.selectOption("editor");
      const alert = await p.locator("dialog [role=alert]").innerText({ timeout: 5000 });
      await frames(p, 20);
      const shown = await role.inputValue();
      R.record(
        "V65 the Share dialog's role select shows the stored role again when a role change is refused",
        /owner/.test(alert) && shown === "owner",
        J({ alert, shown }),
      );
    } finally {
      await context?.close().catch(() => {});
      fake.kill("SIGTERM");
      log.push(...lateLog.filter((l) => !/Failed to load resource|EventSource/.test(l.text)));
    }
  }

  await apart("V66", async (p) => {
    await p.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      const view = (text) => ({
        mount: (el) => {
          el.textContent = text;
          return { update() {}, unmount() {} };
        },
      });
      const def = {
        type: "v66-strict",
        label: "Strict",
        icon: { name: "file-text" },
        defaultData: () => ({ ok: true }),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: false,
        summarize: () => ({ text: "strict" }),
        views: { thumbnail: view("thumb"), full: view("full"), settings: view("own settings") },
      };
      const remove = core.registerCardType(def);
      window.__stricter = () => {
        remove();
        core.registerCardType({ ...def, isValid: (d) => d?.ok === true });
      };
    });
    const shown = {};
    const ids = {};
    for (const ok of [true, false]) {
      const args = { parentId: "root", type: "v66-strict", title: `V66 ${ok}`, data: { ok } };
      ids[ok] = (await call(p, "workspace.card.create", args)).data.id;
    }
    await p.evaluate(() => window.__stricter());
    for (const ok of [true, false]) {
      await call(p, "ui.settings.open", { cardId: ids[ok] });
      const dialog = p.locator("dialog:not([data-exit-copy])[open]");
      await dialog.locator("[data-settings-uuid]").waitFor({ timeout: 5000 });
      await frames(p, 6);
      shown[ok] = (await dialog.innerText()).includes("own settings");
      await p.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached", timeout: 5000 });
    }
    R.record(
      "V66 Settings mounts the type's settings view on data the type accepts, not on invalid data",
      shown.true && !shown.false,
      J(shown),
    );
  });

  await apart("V67", async (p) => {
    const box = await create(p, "root", "V67 box");
    for (const title of ["V67 a", "V67 b"]) await create(p, box, title);
    await call(p, "workspace.card.setData", {
      cardId: box,
      data: { layout: "canvas", layoutOptions: { group: { meta: "type" } } },
    });
    await call(p, "workspace.nav.focus", { cardId: box });
    await p.locator("main [data-canvas-item]").nth(1).waitFor({ timeout: 5000 });
    const groups = await p.locator("main [data-layout-group]").count();
    R.record(
      "V67 a canvas ignores `group`: no group section or heading",
      groups === 0,
      J({ groups }),
    );
  });

  await apart("V68", async (p) => {
    await p.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      const plain = { mount: () => ({ update() {}, unmount() {} }) };
      core.registerCardType({
        type: "v68-item",
        label: "Item",
        icon: { name: "file-text" },
        defaultData: () => ({}),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: false,
        fields: true,
        summarize: () => ({ text: "item" }),
        views: {
          thumbnail: plain,
          full: {
            mount: (el, ctx) => {
              const place = document.createElement("div");
              place.dataset.formPlace = "";
              el.append(place);
              const form = ctx.mountFields?.(place);
              window.__dropForm = () => form?.unmount();
              return { update() {}, unmount: () => form?.unmount() };
            },
          },
        },
      });
    });
    const parent = await create(p, "root", "V68 parent");
    const schema = { type: "object", properties: { note: { type: "string", title: "Note" } } };
    await call(p, "workspace.card.setData", {
      cardId: parent,
      data: { fieldsFor: { "v68-item": schema } },
    });
    const made = await call(p, "workspace.card.create", { parentId: parent, type: "v68-item" });
    const item = made.data.id;
    await call(p, "workspace.nav.focus", { cardId: item });
    await p.locator("main [data-form-place]").waitFor({ state: "attached", timeout: 5000 });
    const input = p.locator(
      `main [data-form-place] [data-fields-form="${item}"] input[data-field="note"]`,
    );
    const drawn = await input
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    let saved = null;
    if (drawn) {
      await input.fill("written");
      await input.press("Enter");
      saved = await until(async () => {
        const got = await call(p, "workspace.card.get", { cardId: item });
        return got.data?.data?.fields?.note === "written" ? true : null;
      });
      await p.evaluate(() => window.__dropForm());
      await frames(p, 4);
    }
    const left = await p.locator("main [data-fields-form]").count();
    R.record(
      "V68 ctx.mountFields draws the runtime fields form in the element a full view hands over, saves to data.fields, and goes when the view lets it go",
      drawn && !!saved && left === 0,
      J({ drawn, saved, left }),
    );
  });

  await apart("V69", async (p) => {
    const one = await create(p, "root", "V69 one");
    await call(p, "ui.pins.add", { cardId: one });
    await call(p, "ui.panel.toggle", { open: true });
    const menu = p.locator("#chlorofil-card-menu");
    const seen = {};
    for (const tree of ["pinned", "cards"]) {
      const row = p.locator(`#chlorofil-nav-${tree} [data-tree-id="${one}"]`);
      await row.waitFor({ timeout: 5000 });
      await p.mouse.move(1200, 700);
      const dots = row.locator("[data-row-menu]");
      const there = (await dots.count()) === 1;
      const atRest = there && (await dots.isVisible());
      let onHover = false;
      let clicked = false;
      for (let tries = 0; there && !clicked && tries < 5; tries += 1) {
        await row.hover();
        if (!(await dots.isVisible())) continue;
        onHover = true;
        clicked = await dots
          .click({ timeout: 1000 })
          .then(() => true)
          .catch(() => false);
      }
      let opened = false;
      let back = false;
      if (clicked) {
        opened = await menu
          .waitFor({ timeout: 5000 })
          .then(() => true)
          .catch(() => false);
        await p.keyboard.press("Escape");
        await menu.waitFor({ state: "detached", timeout: 5000 });
        back = await row.evaluate((el) => el === document.activeElement);
      }
      const press = (type, extra = {}) =>
        row.evaluate(
          (el, [name, init]) => {
            const { left, top } = el.getBoundingClientRect();
            const Kind = name.startsWith("pointer") ? PointerEvent : MouseEvent;
            const event = new Kind(name, {
              bubbles: true,
              cancelable: true,
              composed: true,
              clientX: left + 40,
              clientY: top + 8,
              ...init,
            });
            el.lastElementChild.dispatchEvent(event);
          },
          [type, extra],
        );
      const touch = { pointerId: 7, pointerType: "touch" };
      await press("pointerdown", touch);
      const held = await menu
        .waitFor({ timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      await press("pointerup", touch);
      await press("click");
      await frames(p, 6);
      const stayed = (await stage(p)).id === "root";
      if (held) {
        await p.keyboard.press("Escape");
        await menu.waitFor({ state: "detached", timeout: 5000 });
      }
      await call(p, "workspace.nav.focus", { cardId: "root" });
      seen[tree] = { there, atRest, onHover, opened, back, held, stayed };
    }
    R.record(
      "V69 a panel row's ⋮ shows on hover and opens the card menu (focus returns to the row); a touch long-press opens it too, its click swallowed",
      Object.values(seen).every(
        (s) => s.there && !s.atRest && s.onHover && s.opened && s.back && s.held && s.stayed,
      ),
      J(seen),
    );
  });

  await apart("V70", async (p) => {
    const { first, second } = await cellsStage(p, "board", {
      by: { fact: "label" },
      lanes: ["", "wanted"],
      dropAction: "setLabel",
    });
    await settleAnimations(p);
    const labels = async () => {
      const out = [];
      for (const cardId of [first, second]) {
        out.push((await call(p, "workspace.card.get", { cardId })).data?.data?.label);
      }
      return out;
    };
    await p.evaluate((id) => {
      const el = document.querySelector(`main [data-lane] article[data-chlorofil-card="${id}"]`);
      const dataTransfer = new DataTransfer();
      const init = { bubbles: true, cancelable: true, composed: true, dataTransfer };
      el.dispatchEvent(new DragEvent("dragstart", init));
      window.__endDrag = () => el.dispatchEvent(new DragEvent("dragend", init));
    }, first);
    await frames(p, 4);
    await call(p, "workspace.card.move", { cardId: first, newParentId: "root" });
    await p.locator(`main [data-layout-item="${first}"]`).waitFor({ state: "detached" });
    await p.evaluate(() => window.__endDrag());
    /** A drag from outside the board over the "wanted" lane, carrying `type`: `text`. */
    const dropFromOutside = (type, text) =>
      p.evaluate(
        async ([type, text]) => {
          const lane = document.querySelector(`main [data-lane='"wanted"']`);
          const dataTransfer = new DataTransfer();
          dataTransfer.setData(type, text);
          const init = { bubbles: true, cancelable: true, composed: true, dataTransfer };
          for (const name of ["dragover", "drop"]) {
            lane.dispatchEvent(new DragEvent(name, init));
            await new Promise((done) => requestAnimationFrame(done));
          }
        },
        [type, text],
      );
    await dropFromOutside("text/plain", "not a card");
    await frames(p, 6);
    const afterText = await labels();
    await dropFromOutside("application/x-chlorofil-card", second);
    await until(async () => ((await labels()).includes("wanted") ? true : null));
    const afterCard = await labels();
    R.record(
      "V70 a drop on a board lane acts on the card it carries, not on one dragged earlier whose tile left the board mid-drag; a drop without a card does nothing",
      J(afterText) === J(["", ""]) && J(afterCard) === J(["", "wanted"]),
      J({ afterText, afterCard }),
    );
  });

  await apart("V71", async (p) => {
    await p.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      const plain = { mount: () => ({ update() {}, unmount() {} }) };
      core.registerCardType({
        type: "v71-item",
        label: "Item",
        icon: { name: "file-text" },
        defaultData: () => ({}),
        isValid: (d) => typeof d === "object" && d !== null,
        acceptsChildren: false,
        fields: true,
        summarize: () => ({ text: "item" }),
        views: { thumbnail: plain, full: plain },
      });
    });
    const parent = await create(p, "root", "V71 parent");
    const level = { type: "string", title: "Level", enum: ["low", "mid", "high"] };
    await call(p, "workspace.card.setData", {
      cardId: parent,
      data: { fieldsFor: { "v71-item": { type: "object", properties: { level } } } },
    });
    const made = await call(p, "workspace.card.create", {
      parentId: parent,
      type: "v71-item",
      data: { fields: { level: "low" } },
    });
    const item = made.data.id;
    await call(p, "ui.settings.open", { cardId: item });
    const select = p.locator(`[data-fields-form="${item}"] select[data-field="level"]`);
    await select.waitFor({ timeout: 5000 });
    const shown = () => select.evaluate((el) => el.selectedOptions[0]?.textContent?.trim() ?? null);
    const storedLevel = async () =>
      (await call(p, "workspace.card.get", { cardId: item })).data?.data?.fields?.level;
    const first = await shown();
    await select.selectOption({ label: "high" });
    await until(async () => (await storedLevel()) === "high");
    await frames(p, 4);
    const chosen = await shown();
    const seen = [];
    for (const next of ["low", "high"]) {
      await call(p, "workspace.card.setData", { cardId: item, data: { fields: { level: next } } });
      await frames(p, 6);
      seen.push(await shown());
    }
    R.record(
      "V71 a runtime field's select shows the stored value when it changes elsewhere after the user has chosen in it",
      first === "low" && chosen === "high" && J(seen) === J(["low", "high"]),
      J({ first, chosen, seen }),
    );
  });

  if (want("V72")) {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const fake = await startFake(port, ["--features", "notifications"]);
    const ws = "a0000000-0000-4000-8000-0000000000c6";
    const lateLog = [];
    let context;
    try {
      await fetch(`${url}/workspaces`, {
        method: "POST",
        headers: { Authorization: "Bearer user:a", "Content-Type": "application/json" },
        body: J({ id: ws, title: "Channels" }),
      });
      const query = `?backend=${encodeURIComponent(url)}&ws=${ws}&token=user:a&poll=1`;
      const opened = await fresh(query, lateLog);
      context = opened.context;
      const p = opened.page;
      await until(async () => !(await call(p, "ui.notifications.open")).isError);
      const section = p.locator('[data-sheet="notifications"] [data-section="channels"]');
      const add = section.locator("[data-add-channel]");
      await add.locator("select").first().selectOption("ticket-desk");
      await add.locator('[data-field="queue"] input').fill("OPS");
      const priority = add.locator('[data-field="priority"] select');
      for (const value of ["high", "", "high"]) {
        await priority.selectOption(value);
        await frames(p, 4);
      }
      const chosen = await priority.inputValue();
      await add.getByRole("button", { name: "Add channel" }).click();
      await section.locator('[data-channel-kind="ticket-desk"]').waitFor({ timeout: 5000 });
      await frames(p, 6);
      const after = {
        queue: await add.locator('[data-field="queue"] input').inputValue(),
        priority: await priority.inputValue(),
      };
      R.record(
        "V72 the Add channel form is empty again after an add, its select too when the user had chosen the empty option in it before",
        chosen === "high" && after.queue === "" && after.priority === "",
        J({ chosen, after }),
      );
    } finally {
      await context?.close().catch(() => {});
      fake.kill("SIGTERM");
      log.push(...lateLog.filter((l) => !/Failed to load resource|EventSource/.test(l.text)));
    }
  }
} catch (e) {
  R.record(
    `${SHELL}-shell (threw)`,
    false,
    String(e?.stack ?? e)
      .split("\n")
      .slice(0, 3)
      .join(" | "),
  );
} finally {
  await opened?.context.close().catch(() => {});
}

consoleCheck(R, log);
await browser.close();
R.finish();
