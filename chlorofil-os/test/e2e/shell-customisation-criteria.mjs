/**
 * Shell customisation through the public API (plan phase 4b): each scenario runs a module in place of
 * src/main.tsx (`replaceMain`) that registers app card types and calls `mountChlorofil(element,
 * options)`. D the default app, A every option set, E a mount that fails. An ONLY id runs the block it
 * starts with.
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  untilWith,
  nearPx,
  tileTrack,
  openStage,
  replaceMain,
  call,
  focus,
  getCard,
} from "./lib.mjs";
import { cards, rootNode, seedOf, workspaceOf } from "./seed.mjs";

/**
 * Waits until no animation runs (the stage's zoom scales the tiles while it plays, spec
 * 02-card-types §1).
 */
const settled = (pg) =>
  pg.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));

const R = createReporter("shell-customisation-criteria", {
  match: (asked, id) => asked.startsWith(id),
});
const log = [];
const browser = await launch();
const CARD_RE = /\bcards?\b/i;
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

/* ------------------------------------------------------------------ app module */

/**
 * The app scenario's module body: types + options; `{{CORE}}`, `{{MOUNT}}`, `{{CSS}}` = dev URLs.
 */
const APP_MODULE = (variant) => `
import { createFixedWorkspaceDirectory, mountChlorofil } from "{{MOUNT}}";
import { registerCardType } from "{{CORE}}";
import "{{CSS}}";

const el = (tag, props = {}, ...kids) => { const n = document.createElement(tag); Object.assign(n, props); n.append(...kids); return n; };
const ACTION_SCHEMA = { type: "object", properties: {}, additionalProperties: false };
const ANN = { readOnlyHint: false, destructiveHint: false, idempotentHint: false };
const isObj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);

/** Text view (thumbnail or full) that re-renders on update. */
const textView = (fn) => ({ mount(c, ctx) { let cur = ctx; const draw = () => c.replaceChildren(el("p", { textContent: fn(cur) })); draw(); return { update(n) { cur = n; draw(); }, unmount() { c.replaceChildren(); } }; } });
/** Full view: buttons on top, the shell's child grid under them. */
const gridView = (buttons = () => []) => ({ mount(c, ctx) {
  let cur = ctx; const top = el("div"); const grid = el("div"); c.append(top, grid);
  top.append(el("p", { textContent: "view of " + ctx.meta.type }), ...buttons(() => cur));
  const g = ctx.mountChildGrid(grid);
  return { update(n) { cur = n; }, unmount() { g.unmount(); c.replaceChildren(); } };
} });
const summary = (ctx) => ctx.summary.text ?? "";

registerCardType({
  type: "studio", label: "Studio", icon: { name: "layout-grid" },
  defaultData: () => ({}), isValid: isObj, acceptsChildren: ["client"], defaultChildType: "client",
  summarize: (_d, ch) => ({ text: ch.length + " clients" }),
  messages: { cannotHold: (child) => "The studio holds clients, not " + child.label.toLowerCase() + "s" },
  recommendedActions: () => [
    { label: "New client", icon: { name: "folder" }, onClick: (ctx) => { const r = ctx.addChild("client", undefined, { title: "Globex" }); return typeof r === "string" ? undefined : r; } },
    { label: "Try a task", icon: { name: "folder" }, onClick: (ctx) => { const r = ctx.addChild("task"); return typeof r === "string" ? undefined : r; } },
  ],
  settingsRows: [],
  views: { thumbnail: textView(summary), full: gridView(), settings: textView(() => "studio settings view") },
});
registerCardType({
  type: "client", label: "Client", icon: { name: "folder" },
  defaultData: () => ({}), isValid: isObj, acceptsChildren: ["project", "widget", "broken"], defaultChildType: "project",
  thumbnailSize: "wide",
  summarize: (_d, ch) => ({ text: ch.length + " projects" }),
  recommendedActions: () => [{ label: "Add mystery", icon: { name: "folder" }, onClick: (ctx) => { const r = ctx.addChild("nope"); return typeof r === "string" ? undefined : r; } }],
  messages: { cannotHold: (child) => "A client holds projects, not " + child.label.toLowerCase() + "s" },
  views: { thumbnail: textView(summary), full: gridView((get) => [
    el("button", { type: "button", textContent: "New titled project", onclick: () => get().addChild("project", undefined, { title: "Website" }) }),
    el("button", { type: "button", textContent: "Rename me", onclick: () => get().beginRename() }),
  ]) },
});
registerCardType({
  type: "project", label: "Project", icon: { name: "file-text" },
  defaultData: () => ({}), isValid: isObj, acceptsChildren: ["task"], defaultChildType: "task",
  locked: (d) => d.closed === true,
  summarize: (_d, ch) => ({ text: ch.length + " tasks" }),
  settingsRows: ["type", "homePath"],
  recommendedActions: () => [{ label: "Add a task", icon: { name: "file-text" }, onClick: (ctx) => { const r = ctx.addChild("task", undefined, { title: "From strip" }); return typeof r === "string" ? undefined : r; } }],
  views: { thumbnail: textView(summary), full: gridView() },
});
registerCardType({
  type: "task", label: "Task", icon: { name: "sticky-note" },
  defaultData: () => ({ done: false }), isValid: (d) => isObj(d) && typeof d.done === "boolean",
  acceptsChildren: false, thumbnailSize: "compact",
  controls: { share: "never", pin: "never", settings: "never", history: "never" },
  messages: { invalidData: "That is not a task" },
  summarize: (d) => ({ text: d.done ? "Done" : "Open" }),
  actions: { toggle: { title: "Toggle done", description: "Flips done.", inputSchema: ACTION_SCHEMA, annotations: ANN, run: (d) => ({ data: { done: !d.done }, result: { done: !d.done } }) } },
  views: {
    thumbnail: { mount(c, ctx) { let cur = ctx; const p = el("p"); const b = el("button", { type: "button", textContent: "Tick", onclick: () => cur.callAction("toggle", {}) }); c.append(p, b); const draw = () => { p.textContent = cur.summary.text; }; draw(); return { update(n) { cur = n; draw(); }, unmount() { c.replaceChildren(); } }; } },
    full: textView(summary),
  },
});
registerCardType({
  type: "widget", label: "Widget", icon: { name: "folder" },
  defaultData: () => ({}), isValid: isObj, acceptsChildren: false,
  summarize: () => ({ text: "widget" }), display: { recommendedActions: false },
  controls: { rename: "never" },
  recommendedActions: () => [{ label: "Should not show", icon: { name: "folder" }, onClick: () => {} }],
  views: { thumbnail: textView(summary), full: textView(() => "widget view") },
});
registerCardType({
  type: "broken", label: "Broken", icon: { name: "folder" },
  defaultData: () => ({}), isValid: isObj, acceptsChildren: false,
  summarize: () => ({ text: "broken" }),
  views: { thumbnail: textView(summary), full: { mount() { throw new Error("boom"); } } },
});

/** A plain localStorage adapter on the scenario's own keys. */
const WS_KEY = "fxsc:ws", AUDIT_KEY = "fxsc:audit";
const storage = {
  workspace: {
    load: async () => { const raw = localStorage.getItem(WS_KEY); return raw ? JSON.parse(raw) : null; },
    save: async (state) => { localStorage.setItem(WS_KEY, JSON.stringify(state)); },
  },
  audit: {
    load: () => JSON.parse(localStorage.getItem(AUDIT_KEY) ?? "[]"),
    save: (entries) => localStorage.setItem(AUDIT_KEY, JSON.stringify(entries)),
    clear: () => localStorage.removeItem(AUDIT_KEY),
  },
};

const create = async (registry, parentId, type, title) => (await registry.callTool("workspace.card.create", { parentId, type, title }, "ui")).structuredContent.id;
async function seed(registry) {
  await registry.callTool("workspace.card.rename", { cardId: "root", title: "Studio Workspace" }, "ui");
  const acme = await create(registry, "root", "client", "Acme");
  const site = await create(registry, acme, "project", "Site");
  await create(registry, site, "task", "T1");
  await create(registry, site, "task", "T2");
  await create(registry, acme, "project", "Empty project");
  await create(registry, acme, "widget", "Gadget");
  await create(registry, acme, "broken", "Fault");
}

const STRINGS = {
  addCard: "Add item", cardActions: "More actions", cardToolbar: "Toolbar", jumpPlaceholder: "Find…",
  searchHint: "Type to search names.", noTitleMatches: "Nothing matches.", cardsSection: "Clients",
  cardsIn: "Inside {title}", cardPath: "Location", deleteTitle: "Delete?",
  childCountOne: "1 item", childCount: "{n} items",
  deleteBody: "Delete '{title}' and {n} items inside it?", deleteBodyOne: "Delete '{title}' and 1 item inside it?",
  titleLabel: "Name", renderFailed: "This view failed to load", reload: "Reload", notFound: "Not found",
  copyId: "Copy ID", idCopied: "ID copied", linkLabel: "Link",
  linkNote: "This link works only in this browser profile.", settingsChildren: "Inside", settingsLinks: "Links",
  commandTitles: {
    "workspace.card.create": "Add here", "workspace.card.rename": "Rename", "workspace.card.delete": "Delete",
    "workspace.card.move": "Move", "workspace.card.setData": "Set data", "ui.settings.open": "Settings",
    "workspace.card.copy": "Duplicate",
  },
  unknownTypeTitle: "Unknown kind {type}", unknownTypeBody: "This app does not know “{type}”; its data is kept.",
  invalidDataTitle: "Damaged data", invalidDataBody: "This item's data does not fit {type}. Shown as stored.",
  resetDataTitle: "Reset this item?", dismissSuggestions: "Hide tips", layoutCards: "Board", layoutClassic: "List",
  refusals: {
    notDeletable: () => "The studio cannot be deleted", notMovable: () => "This cannot be moved",
    notRenamable: () => "This cannot be renamed", notFound: () => "Not found",
    unknownType: (p) => "No such kind: " + p.type, unknownParentType: () => "Unknown kinds hold nothing", notAccepted: () => "SHOULD NOT SHOW (type message wins)",
  },
};

const VARIANT = ${JSON.stringify(variant)};
const options = VARIANT === "unregistered-root"
  ? { builtInTypes: false, rootType: "nope" }
  : {
      directory: createFixedWorkspaceDirectory(storage), seed, rootType: "studio", builtInTypes: false,
      layout: { default: "cards", userCanChange: VARIANT === "app-layout" },
      chrome: { numbers: false, cardIds: false },
      strings: STRINGS,
    };
try {
  mountChlorofil(document.getElementById("root"), options);
} catch (error) {
  window.__mountError = String(error && error.message);
}
`;

/* ------------------------------------------------------------------ helpers */
/** The app, or scenario `variant` in its place, with `seed` or the keys of `stored` in storage. */
const open = ({ variant, stored, ...opts }) =>
  openStage(browser, {
    consoleLog: log,
    setup: variant && replaceMain(APP_MODULE(variant)),
    seeds: stored,
    tag: variant,
    ...opts,
  });
const block = (id, opts, body) => R.block(id, () => open(opts), body);
const canCall = (page, name, args) =>
  page.evaluate(
    ([n, a]) => {
      const r = window.__chlorofil.registry.checkCall(n, a, "ui");
      return r === true ? true : r.reason;
    },
    [name, args],
  );
const idOf = async (page, title) => {
  const r = await call(page, "workspace.search", { query: title, limit: 20 });
  return r.data.results.find((h) => h.title === title)?.id;
};
const tile = (page, id) => page.locator(`main article[data-chlorofil-card="${id}"]`);
const until = untilWith({ timeout: 3000, step: 25, swallow: false });

/**
 * Every visible text node and user-facing attribute (aria-label, aria-description, title,
 * placeholder, alt) in the document, as [where, text] pairs. data-* and class are not text.
 */
const surfaceTexts = (page) =>
  page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || p.closest("script, style")) continue;
      const t = n.textContent.trim();
      if (t) out.push([`text <${p.tagName.toLowerCase()}>`, t]);
    }
    for (const e of document.body.querySelectorAll("*")) {
      for (const a of [
        "aria-label",
        "aria-description",
        "title",
        "placeholder",
        "alt",
        "aria-roledescription",
      ]) {
        const v = e.getAttribute(a);
        if (v) out.push([`@${a} <${e.tagName.toLowerCase()}>`, v]);
      }
    }
    return out;
  });
/** Surface texts with "card"/"cards" or a UUID; `tag` names the surface. */
async function leaks(page, tag, found) {
  for (const [where, text] of await surfaceTexts(page)) {
    if (CARD_RE.test(text) || UUID_RE.test(text))
      found.push(`${tag}: ${where} "${text.slice(0, 80)}"`);
  }
}
/** Outline-number badges: number spans whose whole text is "1", "1.2", "1.2.3"… */
const numberBadges = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("[data-card-number]")]
      .map((e) => e.textContent.trim())
      .filter((t) => /^\d+(\.\d+)*$/.test(t)),
  );

/* ------------------------------------------------------------------ D: default app */
const { card, note, typed } = cards();
const noteCard = note("Memo", "invoice overdue");
const alpha = card("Alpha", [card("A1"), card("A2")]);
const DEFAULT_SEED = seedOf([alpha, noteCard]);

await block("D", { seed: DEFAULT_SEED }, async ({ page }) => {
  const header = page.locator("main > header");
  await R.check('D1a default: Plus on root is "Add card"', async () => {
    const n = await header.getByRole("button", { name: "Add card" }).count();
    return { ok: n === 1, detail: `count ${n}` };
  });
  await R.check("D1b default: tiles show their numbers (one bar, decision 181)", async () => {
    const badges = await numberBadges(page);
    return {
      ok: badges.includes("1") && badges.includes("2") && badges.length >= 2,
      detail: JSON.stringify(badges),
    };
  });
  await R.check(
    "D1c default: tiles are regular, one track (from 288px, decision 218) × 320",
    async () => {
      const box = await tile(page, alpha.id).boundingBox();
      const size = await tile(page, alpha.id).getAttribute("data-tile-size");
      const tr = await tileTrack(tile(page, alpha.id));
      return {
        ok:
          size === "regular" &&
          tr.col >= 288 &&
          nearPx(box.width, tr.col) &&
          Math.round(box.height) === 320,
        detail: `${size} ${box.width}×${box.height}, track ${tr.col}`,
      };
    },
  );
  await R.check(
    "D1d default: no UUID line on the stage (chrome.cardIdLine off, decision 182); Copy card ID in the card menu",
    async () => {
      await focus(page, alpha.id);
      const line = await page.locator("main [data-card-uuid]").count();
      await header.getByRole("button", { name: "Card actions" }).click();
      const copy = await page
        .getByRole("menu")
        .getByRole("menuitem", { name: "Copy card ID", exact: true })
        .count();
      await page.keyboard.press("Escape");
      return { ok: line === 0 && copy === 1, detail: `line=${line} copy=${copy}` };
    },
  );
  await R.check("D1e default: Settings lists every fixed row", async () => {
    await call(page, "ui.settings.open", { cardId: alpha.id });
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    const terms = await dialog.locator("dt").allInnerTexts();
    await page.keyboard.press("Escape");
    const want = ["UUID", "Type", "Number", "Home path", "Cards inside", "Links to this card"];
    return { ok: JSON.stringify(terms) === JSON.stringify(want), detail: JSON.stringify(terms) };
  });
  await R.check(
    "D3 default: empty container shows one recommended-action group (centred, no strip)",
    async () => {
      const id = await idOf(page, "A1");
      await focus(page, id);
      const groups = await page
        .locator('main [role="group"][aria-label="Suggested actions"]')
        .count();
      const strip = await page.locator('main [data-recommended-actions="strip"]').count();
      const labels = await page
        .locator('main [role="group"][aria-label="Suggested actions"] button')
        .allInnerTexts();
      return {
        ok: groups === 1 && strip === 0 && labels[0] === "Add card",
        detail: `groups=${groups} strip=${strip} ${JSON.stringify(labels)}`,
      };
    },
  );
  await R.check(
    "D5 default: refusals carry code + params beside the unchanged reason",
    async () => {
      const hold = await call(page, "workspace.card.create", { parentId: noteCard.id });
      const data = await page.evaluate(
        (id) =>
          window.__chlorofil.registry.checkCall(
            "workspace.card.setData",
            { cardId: id, data: { nope: 1 } },
            "ui",
          ),
        noteCard.id,
      );
      await focus(page, "root");
      const top = await page.evaluate(() =>
        window.__chlorofil.registry.checkCall("workspace.nav.zoomOut", {}, "ui"),
      );
      const s0 = hold.data;
      const ok =
        hold.text === "Note cards cannot hold cards" &&
        s0?.code === "acceptsNone" &&
        s0.params.parent === "Note" &&
        s0.params.child === "Card" &&
        !s0.byType &&
        data.code === "invalidData" &&
        data.reason === "Invalid data for a Note card" &&
        data.params.type === "Note" &&
        top.code === "atTop" &&
        top.reason === "Already at the top";
      return { ok, detail: JSON.stringify({ text: hold.text, s0, data, top }) };
    },
  );
  await R.check(
    'D6 content search does not match rollup text ("cards"); a note\'s content still matches',
    async () => {
      const cards = (await call(page, "workspace.search", { query: "cards", content: true })).data;
      const overdue = (await call(page, "workspace.search", { query: "overdue", content: true }))
        .data;
      const ok = cards.content.length === 0 && overdue.content.some((h) => h.title === "Memo");
      return {
        ok,
        detail: JSON.stringify({
          cards: cards.content.map((h) => h.title),
          overdue: overdue.content.map((h) => h.title),
        }),
      };
    },
  );
  await R.check(
    "D4 default: Layout item present in the workspace menu (userCanChange default)",
    async () => {
      await page.locator("main > header").getByRole("button", { name: "Workspace menu" }).click();
      const n = await page.getByRole("menu").getByRole("group", { name: "Layout" }).count();
      await page.keyboard.press("Escape");
      return { ok: n === 1, detail: `count ${n}` };
    },
  );
});

await block("A", { variant: "app" }, async ({ page }) => {
  const header = page.locator("main > header");
  const ids = {};
  for (const t of ["Acme", "Site", "T1", "T2", "Empty project", "Gadget", "Fault"])
    ids[t] = await idOf(page, t);

  await R.check("A0 seed ran; mount used custom storage keys only", async () => {
    const st = await page.evaluate(() => ({
      stored: !!localStorage.getItem("fxsc:ws"),
      app: localStorage.getItem("chlorofil:workspace"),
    }));
    const root = await getCard(page, "root");
    return {
      ok:
        Object.values(ids).every(Boolean) &&
        st.stored &&
        st.app === null &&
        root.meta.title === "Studio Workspace",
      detail: JSON.stringify({
        ids: Object.keys(ids).filter((k) => !ids[k]),
        ...st,
        title: root.meta.title,
      }),
    };
  });

  await R.check(
    "A1a rootType: root is a studio; builtInTypes:false registers no built-in type",
    async () => {
      const root = await getCard(page, "root");
      const types = await page.evaluate(async () => {
        const r = window.__chlorofil.registry;
        const out = {};
        for (const t of ["container", "note", "dev-probe"])
          out[t] = (
            await r.callTool("workspace.card.create", { parentId: "root", type: t }, "ui")
          ).content[0].text;
        return out;
      });
      const ok =
        root.meta.type === "studio" &&
        Object.values(types).every((t) => /^Unknown card type/.test(t));
      return { ok, detail: `${root.meta.type} ${JSON.stringify(types)}` };
    },
  );
  await R.check(
    'A1b root Plus reads "Add client", adds a client (no "New Card", no type menu)',
    async () => {
      const plus = header.getByRole("button", { name: "Add client" });
      const popup = await plus.getAttribute("aria-haspopup");
      await plus.click();
      await frames(page, 3);
      await page.keyboard.press("Escape");
      const kids = (await call(page, "workspace.card.list", { parentId: "root" })).data.cards.map(
        (c) => `${c.meta.type}:${c.meta.title}`,
      );
      const last = kids.at(-1);
      return {
        ok: popup === null && last?.startsWith("client:") && !kids.some((k) => /New Card/.test(k)),
        detail: JSON.stringify(kids),
      };
    },
  );
  await R.check(
    "A1c a task cannot be added to the root (rootType acceptsChildren, its cannotHold)",
    async () => {
      const r = await call(page, "workspace.card.create", { parentId: "root", type: "task" });
      return { ok: r.isError && r.text === "The studio holds clients, not tasks", detail: r.text };
    },
  );
  await R.check("A1d root recommended actions come from the root type (shell strip)", async () => {
    const labels = await page
      .locator('main [data-recommended-actions="strip"] [role="group"] button')
      .allInnerTexts();
    return {
      ok: JSON.stringify(labels) === '["New client","Try a task"]',
      detail: JSON.stringify(labels),
    };
  });

  await R.check(
    "A2a messages.cannotHold on create; messages.invalidData on setData and create",
    async () => {
      const hold = await call(page, "workspace.card.create", { parentId: ids.Acme, type: "task" });
      const data = await canCall(page, "workspace.card.setData", {
        cardId: ids.T1,
        data: { done: "no" },
      });
      const created = await call(page, "workspace.card.create", {
        parentId: ids.Site,
        type: "task",
        data: { done: 3 },
      });
      return {
        ok:
          hold.text === "A client holds projects, not tasks" &&
          data === "That is not a task" &&
          created.text === "That is not a task",
        detail: `${hold.text} | ${data} | ${created.text}`,
      };
    },
  );

  await R.check("A3a wide client tile: two tracks and a gap × 320", async () => {
    const t = tile(page, ids.Acme);
    const box = await t.boundingBox();
    const tr = await tileTrack(t);
    return {
      ok:
        (await t.getAttribute("data-tile-size")) === "wide" &&
        nearPx(box.width, tr.span(2)) &&
        Math.round(box.height) === 320,
      detail: `${box.width}×${box.height}, track ${tr.col}`,
    };
  });
  await R.check(
    "A3b regular project tiles one track × 320; compact task tiles one track × 148 (1×1, decision 213) without child icons",
    async () => {
      await focus(page, ids.Acme);
      await settled(page);
      const p = await tile(page, ids.Site).boundingBox();
      const pt = await tileTrack(tile(page, ids.Site));
      await focus(page, ids.Site);
      await settled(page);
      const tt = tile(page, ids.T1);
      const b = await tt.boundingBox();
      const bt = await tileTrack(tt);
      const size = await tt.getAttribute("data-tile-size");
      return {
        ok:
          nearPx(p.width, pt.col) &&
          Math.round(p.height) === 320 &&
          size === "compact" &&
          nearPx(b.width, bt.col) &&
          Math.round(b.height) === 148,
        detail: `project ${p.width}×${p.height}; task ${size} ${b.width}×${b.height}`,
      };
    },
  );
  await R.check("A3c compact tile: body not clipped to zero (summary line visible)", async () => {
    const vis = await tile(page, ids.T1)
      .locator('[data-size="thumbnail"] p')
      .evaluate((p) => {
        const r = p.getBoundingClientRect();
        const box = p.closest("article").getBoundingClientRect();
        return r.height > 0 && r.bottom <= box.bottom;
      });
    return vis;
  });

  await R.check("A4 thumbnail ctx.callAction ticks a task from the project grid", async () => {
    await tile(page, ids.T1).getByRole("button", { name: "Tick" }).click();
    const done = await until(async () => (await getCard(page, ids.T1)).data?.done === true);
    const text = await tile(page, ids.T1).locator('[data-size="thumbnail"] p').innerText();
    return { ok: !!done && text === "Done", detail: `done=${done} text=${text}` };
  });

  await R.check(
    'A5a Plus on a project reads "Add task"; shell strip renders the project\'s recommended action',
    async () => {
      const plus = await header.getByRole("button", { name: "Add task" }).count();
      const strip = page.locator('main [data-recommended-actions="strip"]');
      const labels = await strip.locator('[role="group"] button').allInnerTexts();
      await strip.getByRole("button", { name: "Add a task" }).click();
      const added = await until(async () =>
        (await call(page, "workspace.card.list", { parentId: ids.Site })).data.cards.some(
          (c) => c.meta.title === "From strip",
        ),
      );
      return {
        ok: plus === 1 && JSON.stringify(labels) === '["Add a task"]' && !!added,
        detail: `plus=${plus} ${JSON.stringify(labels)} added=${added}`,
      };
    },
  );
  await R.check("A5b display.recommendedActions:false: no strip on the widget", async () => {
    await focus(page, ids.Gadget);
    return { ok: (await page.locator("main [data-recommended-actions]").count()) === 0 };
  });

  await R.check('A6a ctx.addChild title: a view adds a project titled "Website"', async () => {
    await focus(page, ids.Acme);
    await page.getByRole("button", { name: "New titled project" }).click();
    const id = await until(() => idOf(page, "Website"));
    const card = id ? await getCard(page, id) : null;
    return { ok: card?.meta.type === "project", detail: `id=${id}` };
  });
  await R.check("A6b ctx.addChild title persists with autoTitle false", async () => {
    const auto = await until(
      () =>
        page.evaluate(() => {
          const ws = JSON.parse(localStorage.getItem("fxsc:ws"));
          const find = (n) => (n.title === "Website" ? n : n.children.map(find).find(Boolean));
          return find(ws.tree)?.autoTitle === false;
        }),
      4000,
    );
    return !!auto;
  });
  await R.check(
    "A6c ctx.beginRename starts the H1 edit (input named by strings.titleLabel)",
    async () => {
      await page.getByRole("button", { name: "Rename me" }).click();
      const input = header.locator("h1 input");
      await input.waitFor({ timeout: 2000 });
      const label = await input.getAttribute("aria-label");
      const focused = await input.evaluate((e) => e === document.activeElement);
      await page.keyboard.press("Escape");
      return { ok: label === "Name" && focused, detail: `label=${label} focused=${focused}` };
    },
  );

  await R.check(
    'A7a controls "never": task menu has no Pin / Copy link / Settings; available items stay',
    async () => {
      await focus(page, ids.Site);
      await page.locator(`[data-card-menu-button="${ids.T1}"]`).click();
      const items = await page.getByRole("menu").getByRole("menuitem").allInnerTexts();
      await page.keyboard.press("Escape");
      const bad = items.filter((t) => /Pin|Copy link|Settings/.test(t));
      return {
        ok:
          bad.length === 0 &&
          items.some((t) => /Rename/.test(t)) &&
          items.some((t) => /Delete/.test(t)),
        detail: JSON.stringify(items),
      };
    },
  );
  await R.check(
    'A7b controls "never": no Share on the task stage; palette lists no Settings/Pin for it',
    async () => {
      await focus(page, ids.T2);
      const share = await header.getByRole("button", { name: "Share" }).count();
      const canShare = await canCall(page, "workspace.share.copyLink", { cardId: ids.T2 });
      await call(page, "ui.switcher.open", { query: ">" });
      const dialog = page.getByRole("dialog", { name: "Find" });
      await dialog.waitFor();
      const opts = await dialog
        .getByRole("option")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      await page.keyboard.press("Escape");
      const bad = opts.filter((t) => /^(Settings|Pin to panel|Copy link)/.test(t));
      return {
        ok:
          share === 0 &&
          canShare === true &&
          bad.length === 0 &&
          opts.some((t) => t.startsWith("Toggle done")),
        detail: `share=${share} can=${canShare} ${JSON.stringify(opts)}`,
      };
    },
  );

  await R.check(
    "A8 Settings: project shows only settingsRows [Type, Home path]; client loses UUID and Number (chrome)",
    async () => {
      await call(page, "ui.settings.open", { cardId: ids.Site });
      let dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const project = await dialog.locator("dt").allInnerTexts();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await call(page, "ui.settings.open", { cardId: ids.Acme });
      dialog = page.getByRole("dialog");
      await dialog.waitFor();
      const client = await dialog.locator("dt").allInnerTexts();
      await page.keyboard.press("Escape");
      const ok =
        JSON.stringify(project) === '["Type","Home path"]' &&
        JSON.stringify(client) === '["Type","Home path","Inside","Links"]';
      return { ok, detail: `project ${JSON.stringify(project)} client ${JSON.stringify(client)}` };
    },
  );
  await R.check(
    "A8b settingsRows [] + views.settings: the view is the whole body (root)",
    async () => {
      await call(page, "ui.settings.open", { cardId: "root" });
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await frames(page, 3);
      const dts = await dialog.locator("dt").count();
      const view = await dialog.getByText("studio settings view").count();
      await page.keyboard.press("Escape");
      return { ok: dts === 0 && view === 1, detail: `dt=${dts} view=${view}` };
    },
  );

  await R.check(
    "A9 layout via mountChlorofil: no Layout group in the workspace menu; no Layout commands",
    async () => {
      await focus(page, "root");
      await header.getByRole("button", { name: "Workspace menu" }).click();
      const n = await page.getByRole("menu").getByRole("group", { name: "Layout" }).count();
      await page.keyboard.press("Escape");
      await call(page, "ui.switcher.open", { query: ">layout" });
      const dialog = page.getByRole("dialog", { name: "Find" });
      await dialog.waitFor();
      const opts = await dialog.getByRole("option").count();
      await page.keyboard.press("Escape");
      return { ok: n === 0 && opts === 0, detail: `layout group ${n}, commands ${opts}` };
    },
  );

  const found = [];
  let numbers = [];
  const collect = async (tag) => {
    await frames(page, 3);
    await leaks(page, tag, found);
    numbers = numbers.concat((await numberBadges(page)).map((n) => `${tag}:${n}`));
  };
  await R.check(
    'A10 surfaces: no "card" wording, outline numbers or UUIDs anywhere (with full strings set)',
    async () => {
      await focus(page, "root");
      await collect("root stage");
      await page.locator(`[data-card-menu-button="root"]`).click();
      await collect("root menu (Delete disabled reason)");
      await page.keyboard.press("Escape");
      await page.locator(`[data-card-menu-button="${ids.Acme}"]`).click();
      await collect("client tile menu");
      await page.keyboard.press("Escape");
      await header.getByRole("button", { name: "Workspace menu" }).click();
      await collect("workspace menu");
      await page.keyboard.press("Escape");
      await call(page, "ui.panel.toggle", { open: true });
      await call(page, "ui.tree.setExpanded", { cardId: ids.Acme, expanded: true });
      await collect("navigation panel");
      await call(page, "ui.panel.toggle", { open: false });
      await focus(page, ids.T2);
      await collect("task stage");
      await focus(page, ids.Site);
      await collect("project stage (breadcrumb, compact tiles)");
      const crumbMenu = header.locator("nav button[aria-haspopup]").first();
      await crumbMenu.click();
      await collect("crumb menu");
      await page.keyboard.press("Escape");
      for (const q of ["", "zzzz", "T", ">"]) {
        await call(page, "ui.switcher.open", { query: q });
        await page.getByRole("dialog", { name: "Find" }).waitFor();
        await collect(`switcher "${q}"`);
        await page.keyboard.press("Escape");
        await page.getByRole("dialog", { name: "Find" }).waitFor({ state: "detached" });
      }
      await call(page, "ui.settings.open", { cardId: ids.Site });
      await page.getByRole("dialog").waitFor();
      await collect("settings");
      await page.keyboard.press("Escape");
      await focus(page, ids.Acme);
      await page.locator(`[data-card-menu-button="${ids.Site}"]`).click();
      await page
        .getByRole("menu")
        .getByRole("menuitem", { name: /Delete/ })
        .click();
      const confirm = page.getByRole("alertdialog").or(page.getByRole("dialog"));
      await confirm.first().waitFor();
      await collect("delete dialog");
      const body = await confirm.first().innerText();
      await page.keyboard.press("Escape");
      await focus(page, ids.Fault);
      await page
        .getByRole("alert")
        .filter({ hasText: "This view failed to load" })
        .waitFor({ timeout: 3000 });
      await collect("render failure");
      const reload = await page.getByRole("button", { name: "Reload" }).count();
      await focus(page, ids.Acme);
      await page.getByRole("button", { name: "Rename me" }).click();
      await collect("rename input");
      await page.keyboard.press("Escape");
      const uniq = [...new Set(found)];
      const ok =
        uniq.length === 0 &&
        numbers.length === 0 &&
        /items? inside it\?/.test(body) &&
        reload === 1;
      return {
        ok,
        detail: `${uniq.length} leak(s)${uniq.length ? ": " + uniq.slice(0, 12).join(" || ") : ""}; numbers ${JSON.stringify(numbers.slice(0, 8))}; delete body "${body.replace(/\s+/g, " ").slice(0, 90)}"; reload=${reload}`,
      };
    },
  );
  await R.check(
    "A10b refusal tooltip uses strings.refusals by code (root Delete: notDeletable)",
    async () => {
      await focus(page, "root");
      await page.locator(`[data-card-menu-button="root"]`).click();
      const del = page.getByRole("menu").getByRole("menuitem", { name: /Delete/ });
      const why = (await del.getAttribute("aria-description")) ?? (await del.getAttribute("title"));
      await page.keyboard.press("Escape");
      return { ok: why === "The studio cannot be deleted", detail: String(why) };
    },
  );
  await R.check(
    "A10c palette: command titles from strings.commandTitles, no numbers in targets",
    async () => {
      await focus(page, ids.Site);
      await call(page, "ui.switcher.open", { query: ">" });
      const dialog = page.getByRole("dialog", { name: "Find" });
      await dialog.waitFor();
      const opts = await dialog
        .getByRole("option")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      await page.keyboard.press("Escape");
      const ok =
        opts.includes("Add here · Site") &&
        opts.includes("Rename · Site") &&
        opts.every((o) => !/\d+\.\d+/.test(o));
      return { ok, detail: JSON.stringify(opts) };
    },
  );

  await R.check("F1a empty card: actions centred under the view (not a strip)", async () => {
    const id = await idOf(page, "Empty project");
    await focus(page, id);
    const empty = page.locator('main [data-recommended-actions="empty"]');
    const strip = await page.locator('main [data-recommended-actions="strip"]').count();
    const g = await empty.locator('[role="group"]').boundingBox();
    const view = await page.locator('main [data-size="full"]').boundingBox();
    const body = await page
      .locator('main [data-size="full"]')
      .evaluate((e) => e.parentElement.parentElement.getBoundingClientRect().toJSON());
    const centred = Math.abs(g.x + g.width / 2 - (body.x + body.width / 2)) < 2;
    return {
      ok: strip === 0 && centred && g.y >= view.y + view.height - 1,
      detail: JSON.stringify({ strip, g, view, body }),
    };
  });
  await R.check(
    "F1b populated card: strip on top with a dismiss button; dismissing hides it for that card only and persists in ui",
    async () => {
      await focus(page, ids.Site);
      const strip = page.locator('main [data-recommended-actions="strip"]');
      const first = await strip.count();
      const above = await strip.evaluate(
        (e) =>
          e.getBoundingClientRect().bottom <=
          document.querySelector('main [data-size="full"]').getBoundingClientRect().top + 1,
      );
      await strip.getByRole("button", { name: "Hide tips" }).click();
      const gone = await until(async () => (await strip.count()) === 0);
      const saved = await until(
        () =>
          page.evaluate(
            (id) =>
              JSON.parse(localStorage.getItem("fxsc:ws")).ui.dismissedActions?.includes(id) ===
              true,
            ids.Site,
          ),
        4000,
      );
      await focus(page, ids.Acme);
      const other = await page.locator('main [data-recommended-actions="strip"]').count();
      return {
        ok: first === 1 && above && !!gone && !!saved && other === 1,
        detail: JSON.stringify({ first, above, gone, saved, other }),
      };
    },
  );
  await R.check("F1c dismissed strip stays hidden after reload", async () => {
    await page.reload({ waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry);
    await focus(page, ids.Site);
    return (await page.locator("main [data-recommended-actions]").count()) === 0;
  });

  await R.check(
    "F2a strings.refusals words a coded refusal (unknownType) in the strip",
    async () => {
      await focus(page, ids.Acme);
      await page
        .locator('main [data-recommended-actions="strip"]')
        .getByRole("button", { name: "Add mystery" })
        .click();
      const live = page.locator('main [data-recommended-actions="strip"] p[aria-live]');
      const text = await until(async () => (await live.innerText()) || null);
      return { ok: text === "No such kind: nope", detail: String(text) };
    },
  );
  await R.check(
    "F2b a type message (messages.cannotHold, byType) wins over strings.refusals",
    async () => {
      await focus(page, "root");
      await page
        .locator('main [data-recommended-actions="strip"]')
        .getByRole("button", { name: "Try a task" })
        .click();
      const live = page.locator('main [data-recommended-actions="strip"] p[aria-live]');
      const text = await until(async () => (await live.innerText()) || null);
      const r = await call(page, "workspace.card.create", { parentId: ids.Acme, type: "task" });
      const s0 = r.data;
      const ok =
        text === "The studio holds clients, not tasks" &&
        s0.code === "notAccepted" &&
        s0.byType === true &&
        s0.params.parent === "Client" &&
        s0.params.child === "Task";
      return { ok, detail: JSON.stringify({ text, s0 }) };
    },
  );
  await R.check("F1d deleting a dismissed card prunes it from ui.dismissedActions", async () => {
    await call(page, "workspace.card.delete", { cardId: ids.Site });
    const pruned = await until(
      () =>
        page.evaluate((id) => {
          const ui = JSON.parse(localStorage.getItem("fxsc:ws")).ui;
          return Array.isArray(ui.dismissedActions) && !ui.dismissedActions.includes(id);
        }, ids.Site),
      4000,
    );
    return !!pruned;
  });
});

await block("A11", { variant: "app", viewport: { width: 560, height: 800 } }, async ({ page }) => {
  await R.check("A11 wide tile is regular when only one grid column fits", async () => {
    const id = await idOf(page, "Acme");
    const t = tile(page, id);
    const size = await t.getAttribute("data-tile-size");
    const box = await t.boundingBox();
    const tr = await tileTrack(t);
    return {
      ok: size === "regular" && nearPx(box.width, tr.col),
      detail: `${size} ${box.width}, track ${tr.col}`,
    };
  });
});

/* ------------------------------------------------------------------ app gates */
/** The `[data-menu-item]` labels of the open menu. */
const menuLabels = (page) =>
  page
    .getByRole("menu")
    .locator("[data-menu-item]")
    .evaluateAll((els) => els.map((e) => e.dataset.label ?? e.textContent.trim()));
const RENAME_TITLE = 'button[title="Click to rename"]';

await block("G", { variant: "app" }, async ({ page }) => {
  const ids = {};
  for (const t of ["Acme", "Site", "T2", "Empty project", "Gadget"]) ids[t] = await idOf(page, t);
  const header = page.locator("main > header");

  await R.check(
    "G1a builtInTypes: false (decision 323): the workspace menu leaves out Templates, Activity, Keyboard shortcuts, Tool approvals and Debug, not disabled; ? opens nothing",
    async () => {
      await focus(page, "root");
      await header.getByRole("button", { name: "Workspace menu", exact: true }).click();
      const labels = await menuLabels(page);
      await page.keyboard.press("Escape");
      const gone = ["Templates", "Activity", "Keyboard shortcuts", "Tool approvals", "Debug"];
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Control+Slash");
      await page.keyboard.press("Shift+Slash");
      await frames(page, 3);
      const kids = (await call(page, "workspace.card.list", { parentId: "root" })).data.cards;
      return {
        ok:
          labels.includes("Manage workspaces…") &&
          gone.every((label) => !labels.some((l) => l.startsWith(label))) &&
          kids.length === 1,
        detail: JSON.stringify({ labels, kids: kids.map((c) => c.meta.type) }),
      };
    },
  );
  await R.check(
    "G1b builtInTypes: false without dockType (decision 323): no Dock to side on the card menu, ui.card.dock refused, no dock card written",
    async () => {
      await focus(page, "root");
      await page.locator(`[data-card-menu-button="${ids.Acme}"]`).click();
      const labels = await menuLabels(page);
      await page.keyboard.press("Escape");
      const why = await canCall(page, "ui.card.dock", { cardId: ids.Acme });
      await call(page, "ui.card.dock", { cardId: ids.Acme });
      const written = await page.evaluate(() =>
        window.__chlorofil.mount.store.getState().tree.children.some((c) => c.type === "dock"),
      );
      return {
        ok:
          labels.length > 0 &&
          !labels.some((l) => /^Dock/.test(l)) &&
          why === "Unknown card type dock" &&
          !written,
        detail: JSON.stringify({ labels, why, written }),
      };
    },
  );
  await R.check(
    "G2a a directory that does not manage workspaces (decision 324): no New workspace… in the workspace menu; Manage workspaces offers no New, Rename or Delete, rows still open",
    async () => {
      await header.getByRole("button", { name: "Workspace menu", exact: true }).click();
      const labels = await menuLabels(page);
      await page.getByRole("menuitem", { name: "Manage workspaces…" }).click();
      const dialog = page.getByRole("dialog", { name: "Manage workspaces" });
      await dialog.waitFor();
      const seen = {
        labels,
        newButton: await dialog.getByRole("button", { name: "New workspace…" }).count(),
        rename: await dialog.getByRole("button", { name: "Rename", exact: true }).count(),
        remove: await dialog.getByRole("button", { name: "Delete workspace" }).count(),
        rows: await dialog.locator("[data-workspace-row] button").allInnerTexts(),
      };
      await page.keyboard.press("Escape");
      return {
        ok:
          labels.includes("Manage workspaces…") &&
          !labels.includes("New workspace…") &&
          seen.newButton === 0 &&
          seen.rename === 0 &&
          seen.remove === 0 &&
          seen.rows.length === 1,
        detail: JSON.stringify(seen),
      };
    },
  );
  await R.check(
    "G2b workspace.directory.rename is refused like create and delete, in words that name the app (decision 324)",
    async () => {
      const id = (await call(page, "workspace.directory.list", {})).data.workspaces[0].id;
      const why = await canCall(page, "workspace.directory.rename", {
        workspaceId: id,
        title: "X",
      });
      const create = await canCall(page, "workspace.directory.create", {});
      const text = "This app does not let you add, rename or delete workspaces";
      return { ok: why === text && create === text, detail: JSON.stringify({ why, create }) };
    },
  );
  await R.check(
    'G3 controls.history: "never" (decision 326): no History on the task\'s card menu or in the palette; the project keeps it',
    async () => {
      await focus(page, ids.Acme);
      await page.locator(`[data-card-menu-button="${ids.Site}"]`).click();
      const project = await menuLabels(page);
      await page.keyboard.press("Escape");
      await focus(page, ids.Site);
      await page.locator(`[data-card-menu-button="${ids.T2}"]`).click();
      const task = await menuLabels(page);
      await page.keyboard.press("Escape");
      await focus(page, ids.T2);
      await call(page, "ui.switcher.open", { query: ">History" });
      const dialog = page.getByRole("dialog", { name: "Find" });
      await dialog.waitFor();
      const opts = await dialog
        .getByRole("option")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      await page.keyboard.press("Escape");
      return {
        ok:
          !task.includes("History") &&
          project.includes("History") &&
          !opts.some((o) => /^History/.test(o ?? "")),
        detail: JSON.stringify({ task, project, opts }),
      };
    },
  );
  await R.check(
    'G4 the click-to-rename title follows Rename (decision 326): none on a controls.rename "never" tile or a locked project (tile and stage), one on an open project',
    async () => {
      await focus(page, ids.Acme);
      const titleButton = (id) =>
        page.locator(`main article[data-chlorofil-card="${id}"] ${RENAME_TITLE}`);
      const before = {
        gadget: await titleButton(ids.Gadget).count(),
        project: await titleButton(ids["Empty project"]).count(),
      };
      await call(page, "workspace.card.setData", {
        cardId: ids["Empty project"],
        data: { closed: true },
      });
      await until(async () => (await titleButton(ids["Empty project"]).count()) === 0);
      const locked = await titleButton(ids["Empty project"]).count();
      await focus(page, ids["Empty project"]);
      const stage = await header.locator(RENAME_TITLE).count();
      const menu = await canCall(page, "ui.card.beginRename", { cardId: ids["Empty project"] });
      return {
        ok:
          before.gadget === 0 &&
          before.project === 1 &&
          locked === 0 &&
          stage === 0 &&
          menu !== true,
        detail: JSON.stringify({ before, locked, stage, menu }),
      };
    },
  );
});

/* ------------------------------------------------------------------ stored root type */
const R0 = (type, children) => rootNode(children, { title: "Stored", type });
const wsOf = (tree) => JSON.stringify({ ...workspaceOf([]), tree });
await block(
  "F3",
  { variant: "app", stored: { "fxsc:ws": wsOf(R0("container", [card("Old")])) } },
  async ({ page }) => {
    await R.check(
      "F3 stored root of another type = invalid stored data: initial workspace of rootType (seeded), one warning",
      async () => {
        const root = await getCard(page, "root");
        const kids = (await call(page, "workspace.card.list", { parentId: "root" })).data.cards.map(
          (c) => c.meta.title,
        );
        const warns = log.filter((l) => /root type container, not studio/.test(l.text)).length;
        return {
          ok: root.meta.type === "studio" && JSON.stringify(kids) === '["Acme"]' && warns === 1,
          detail: JSON.stringify({ type: root.meta.type, kids, warns }),
        };
      },
    );
  },
);

/* ------------------------------------------------------------------ fallbacks, layout names */
const ghost = typed("Ghost", "ghost", { a: 1 });
const bad = typed("Bad task", "task", { done: "x" });
const client = typed("Acme", "client", {}, [typed("P", "project", {}, [bad]), ghost]);
const FALLBACK_WS = wsOf(R0("studio", [client]));
await block(
  "F4",
  { variant: "app-layout", stored: { "fxsc:ws": FALLBACK_WS } },
  async ({ page }) => {
    const found = [];
    await R.check('F4a Unknown type view worded by strings; no "card" text', async () => {
      await focus(page, client.id);
      await leaks(page, "unknown thumbnail", found);
      await focus(page, ghost.id);
      const main = await page.locator("main").innerText();
      await leaks(page, "unknown full", found);
      return {
        ok:
          /Unknown kind ghost/.test(main) &&
          /does not know “ghost”/.test(main) &&
          found.length === 0,
        detail: found.slice(0, 6).join(" || "),
      };
    });
    await R.check(
      'F4b Invalid data view and reset dialog worded by strings; no "card" text',
      async () => {
        await focus(page, client.children[0].id);
        await leaks(page, "invalid thumbnail", found);
        await focus(page, bad.id);
        const main = await page.locator("main").innerText();
        await page.getByRole("button", { name: "Reset to default" }).click();
        await frames(page, 3);
        const dialog = await page.locator("main dialog[open] h2").innerText();
        await leaks(page, "invalid full + reset", found);
        await page.keyboard.press("Escape");
        return {
          ok:
            /Damaged data/.test(main) &&
            /does not fit Task/.test(main) &&
            dialog === "Reset this item?" &&
            found.length === 0,
          detail: `${dialog} ${found.slice(0, 6).join(" || ")}`,
        };
      },
    );
    await R.check("F4c layout names from strings: workspace menu and palette", async () => {
      await focus(page, "root");
      await page.locator("main > header").getByRole("button", { name: "Workspace menu" }).click();
      const items = await page
        .getByRole("menu")
        .getByRole("group", { name: "Layout" })
        .getByRole("menuitemradio")
        .allInnerTexts();
      await page.keyboard.press("Escape");
      await call(page, "ui.switcher.open", { query: ">layout" });
      const dialog = page.getByRole("dialog", { name: "Find" });
      await dialog.waitFor();
      const opts = await dialog
        .getByRole("option")
        .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
      await page.keyboard.press("Escape");
      const names = items.map((t) => t.trim());
      return {
        ok:
          JSON.stringify(names) === '["Board","List"]' &&
          JSON.stringify(opts) === '["Layout: List"]',
        detail: JSON.stringify({ names, opts }),
      };
    });
  },
);

await block("F5", {}, async ({ page }) => {
  await R.check(
    "F5 default empty root: short copy without the Plus instruction; actions centred under it",
    async () => {
      const copy = await page.locator('main [data-size="full"] p').innerText();
      const empty = page.locator('main [data-recommended-actions="empty"]');
      const labels = await empty.locator('[role="group"] button').allInnerTexts();
      const p = await page.locator('main [data-size="full"] p').boundingBox();
      const g = await empty.locator('[role="group"]').boundingBox();
      const gap = Math.round(g.y - (p.y + p.height));
      const centred = Math.abs(g.x + g.width / 2 - (p.x + p.width / 2)) < 2;
      const strip = await page.locator('main [data-recommended-actions="strip"]').count();
      const ok =
        /Welcome to ChloroFilOS/.test(copy) &&
        !/Plus|Click/.test(copy) &&
        labels[0] === "Add card" &&
        gap >= 0 &&
        centred &&
        strip === 0;
      return { ok, detail: JSON.stringify({ copy, labels, gap, centred, strip }) };
    },
  );
});

/** The scenario whose mount throws, so no stage comes up. */
async function openRefused() {
  const context = await browser.newContext();
  await replaceMain(APP_MODULE("unregistered-root"))(context);
  const page = await context.newPage();
  captureConsole(page, log, "[unregistered-root] ");
  await page.goto(BASE_URL, { waitUntil: "load" });
  return { context, page };
}

await R.block("E1", openRefused, async ({ page }) => {
  await R.check("E1 rootType not registered: mountChlorofil throws", async () => {
    const err = await until(() => page.evaluate(() => window.__mountError ?? null));
    const main = await page.locator("main").count();
    return {
      ok: err === "ChloroFilOS: the root type nope is not registered" && main === 0,
      detail: String(err),
    };
  });
});

consoleCheck(
  R,
  log.filter((l) => !/boom/.test(l.text)),
);
await browser.close();
R.finish();
