/**
 * Phase 1b exit criteria 1–9,
 * plan phase 1b, plus UI checks (U*) of toolbar disabled state vs canCall and keyboard undo
 * (rename / add / delete-with-descendants / reorder, immediately and after a reload, and the
 * two-tab "changed since" refusal).
 * Dev server (BASE_URL, started by setup.mjs) for everything browser-side.
 * Seed: fixtures/baseline-storage.txt via seedFromBaseline (focus root, unversioned shape).
 * Any console error / pageerror in any page fails the run (final check).
 * Rename and Delete are in the card menu ("Card actions"), whose items carry aria-disabled, not
 * `disabled`. ui.assistant.open is registered only while a model provider resolves (decision
 * 116), so not on the dev server without one.
 * C2a: EXPECTED_UI_TOOLS is the whole ui tool list (decision 216 added ui.debug.open and
 * ui.debug.set, decision 273 ui.toolPermissions.list, decision 254 workspace.card.setPosition,
 * decision 306 workspace.notify.batch, decision 250 the workspace.directory.* tools of every
 * mount, decisions 315 and 316 the tenant and member tools); the check compares the registry
 * against it both ways.
 * Usage: npm run test:e2e -- card-toolbar-criteria   (env: ONLY=C2,U1,..., E2E_SHELL=<host>)
 */
import {
  E2E_AUDIT_KEY,
  E2E_WORKSPACE,
  V3_KEY,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  readBaseline,
  readKey,
  reloadStage,
  seedFromBaseline,
  settleAnimations,
  stageId,
  waitStage,
  plusAdd,
  printsNothing,
  untilWith,
  suiteShell,
} from "./lib.mjs";

await suiteShell();
const R = createReporter("card-toolbar-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const ROOT_SEED = seedFromBaseline(BASELINE);
const AUDIT_KEY = E2E_AUDIT_KEY;
const ROOTC = B.tree.children;
const ID = {
  c1: ROOTC[0].id,
  c2: ROOTC[1].id,
  c3: ROOTC[2].id,
  c4: ROOTC[3].id,
  c5: ROOTC[4].id,
  c6: ROOTC[5].id,
  c3_1: ROOTC[2].children[0].id,
  c5_1: ROOTC[4].children[0].id,
  c5_2: ROOTC[4].children[1].id,
  c5_2_1: ROOTC[4].children[1].children[0].id,
};
const NAMES = Object.fromEntries(
  Object.entries(ID).map(([k, v]) => [v, `<${k.slice(1).replaceAll("_", ".")}>`]),
);
const short = (s) =>
  typeof s !== "string" ? s : Object.entries(NAMES).reduce((a, [id, n]) => a.replaceAll(id, n), s);
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);

/** Baseline tree as {id,title,children} for comparisons. */
const shape = (n) => ({ id: n.id, title: n.title, children: n.children.map(shape) });
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const log = [];
const browser = await launch();
const ctx = (opts = {}) =>
  openStage(browser, { seeds: { [V3_KEY]: ROOT_SEED }, consoleLog: log, ...opts });

async function criterion(name, opts, body) {
  if (!want(name)) return;
  let c;
  try {
    c = await ctx(opts);
    await waitRegistry(c.page);
    await body(c);
  } catch (e) {
    R.record(
      `${name} setup/flow`,
      false,
      `threw: ${short(String(e?.message ?? e).split("\n")[0])}`,
    );
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

/* ------------------------------------------------------------------ page helpers */

const waitRegistry = (page) =>
  page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 5000 });

/** Live tree from the registry (workspace.card.get/list, caller ui, read-only). */
const liveTree = (page) =>
  page.evaluate(() => {
    const r = window.__chlorofil.registry;
    const call = (tool, args) => {
      const res = r.callToolSync(tool, args, "ui");
      if (res.isError) throw new Error(`${tool}: ${res.content?.[0]?.text}`);
      return res.structuredContent;
    };
    const idOf = (c) => c.id ?? c.meta?.id;
    const titleOf = (c) => c.title ?? c.meta?.title;
    const walk = (id, title) => ({
      id,
      title,
      children: call("workspace.card.list", { parentId: id }).cards.map((c) =>
        walk(idOf(c), titleOf(c)),
      ),
    });
    const root = call("workspace.card.get", { cardId: "root" }).meta;
    return walk(root.id, root.title);
  });

const storedTree = async (page) => {
  const raw = await readKey(page, V3_KEY);
  return raw ? shape(JSON.parse(raw).tree) : null;
};
const storedAudit = async (page) => {
  const raw = await readKey(page, AUDIT_KEY);
  return raw ? JSON.parse(raw) : null;
};

/** Polls `fn` (async) until it returns truthy or timeout; returns the last value. */
const until = untilWith({ timeout: 4000, swallow: false });

const tileEl = (page, id) => page.locator(`main article[data-chlorofil-card="${id}"]`);
const tileOrder = (page) =>
  page
    .locator("main article[data-chlorofil-card]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-chlorofil-card")));
const tileTitle = (page, id) =>
  tileEl(page, id).locator("[data-tile-title] button").first().textContent();
const liveRegion = (page) => page.locator("[data-chlorofil-workspace] > div[aria-live=polite]");
const stageStatus = (page) => page.locator("[data-chlorofil-toast] p");
const childIds = (tree, id) => {
  const f = (n) => (n.id === id ? n : n.children.map(f).find(Boolean));
  return f(tree)?.children.map((c) => c.id);
};

/** Blurs whatever has focus (so the key goes to <body>), then presses Ctrl+Z. */
async function ctrlZ(page) {
  await page.evaluate(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
  );
  await page.keyboard.press("Control+z");
  await frames(page, 3);
}

async function waitAnnounce(page, text, timeout = 3000) {
  try {
    await page.waitForFunction(
      (t) =>
        document
          .querySelector("[data-chlorofil-workspace] > div[aria-live=polite]")
          ?.textContent?.trim() === t,
      text,
      { timeout },
    );
    return text;
  } catch {
    return (await liveRegion(page).textContent())?.trim();
  }
}

/** Footer rename on tile `id`: click name, select all, type, Enter. */
async function renameTile(page, id, text, { commit = true } = {}) {
  const art = tileEl(page, id);
  const input = art.locator("[data-tile-title] input");
  if ((await input.count()) === 0) await art.locator("[data-tile-title] button").first().click();
  await input.waitFor({ timeout: 2000 });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  if (commit) {
    await page.keyboard.press("Enter");
    await input.waitFor({ state: "detached", timeout: 2000 }).catch(() => {});
  }
  return input;
}

/** Records every `chlorofil-tool-called` detail into window.__pwCalls. */
const listenCalls = (page) =>
  page.evaluate(() => {
    window.__pwCalls = [];
    document
      .querySelector("[data-chlorofil-workspace]")
      .addEventListener("chlorofil-tool-called", (e) => window.__pwCalls.push(e.detail));
  });
const calls = (page) => page.evaluate(() => window.__pwCalls ?? []);

/**
 * HTML5 drag of tile `src` onto tile `dst` with Playwright's real-mouse dragTo. Dropped on the
 * target's header (left of the toolbar): a tile body with children is a nested grid whose own
 * drop handlers belong to a different parent.
 */
async function dragTile(page, src, dst) {
  await settleAnimations(page);
  await tileEl(page, src)
    .locator(":scope > header + div")
    .dragTo(tileEl(page, dst).locator("header"), { targetPosition: { x: 20, y: 15 } });
  await frames(page, 3);
}

async function deleteViaTile(page, id) {
  await tileEl(page, id).getByRole("button", { name: "Card actions", exact: true }).click();
  await page.getByRole("menu").waitFor({ timeout: 2000 });
  await page.getByRole("menu").getByRole("menuitem", { name: "Delete", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await dlg.waitFor({ timeout: 2000 });
  const info = await dlg.evaluate((d) => ({
    text: d.innerText,
    focused: document.activeElement?.textContent?.trim(),
  }));
  await dlg.getByRole("button", { name: "Delete", exact: true }).click();
  await dlg.waitFor({ state: "detached", timeout: 2000 });
  await frames(page, 3);
  return info;
}

const addViaTitleBar = async (page) => {
  const before = await tileOrder(page);
  await plusAdd(page, page.locator("main > header"));
  const after = await until(async () => {
    const o = await tileOrder(page);
    return o.length === before.length + 1 ? o : null;
  });
  if (!after) throw new Error("Add card: no new tile");
  const editing = await until(
    () => page.evaluate(() => document.activeElement?.tagName === "INPUT"),
    1000,
  );
  if (editing) await page.keyboard.press("Escape");
  return after.find((id) => !before.includes(id));
};

if (want("C1")) {
  await R.check(
    'C1a grep ".dispatch(" outside registry/audit/tools/history/storage/http/theme (store-only state), the workspace stores and lifecycle and the inbox / watch stores prints nothing',
    () =>
      printsNothing(
        `grep -rn "\\.dispatch(" chlorofil-os/src --include=*.ts --include=*.tsx | grep -vE "src/core/(commands|audit|workspaces)\\.ts|src/(core|shell-common)/tools/|src/core/browser/(history|storage|http|services|theme)\\.ts|src/shell-common/(notifications|workspacesBoot)\\.ts"`,
      ),
  );
}

/* ================================================================== C2–C4 console */

/** Every tool `listTools("ui")` returns on the dev server without a model provider (C2a). */
const EXPECTED_UI_TOOLS = [
  "workspace.card.get",
  "workspace.card.list",
  "workspace.card.create",
  "workspace.card.rename",
  "workspace.card.delete",
  "workspace.card.move",
  "workspace.card.setPosition",
  "workspace.nav.focus",
  "workspace.nav.zoomOut",
  "workspace.share.copyLink",
  "workspace.undo",
  "workspace.redo",
  "workspace.history.list",
  "ui.panel.toggle",
  "ui.layout.set",
  "ui.tree.setExpanded",
  "ui.card.beginRename",
  "workspace.search",
  "workspace.nav.sibling",
  "workspace.nav.back",
  "workspace.nav.forward",
  "ui.switcher.open",
  "ui.cardMenu.open",
  "ui.panel.setSection",
  "ui.pins.add",
  "ui.pins.remove",
  "ui.pins.move",
  "ui.theme.set",
  "workspace.card.setData",
  "ui.settings.open",
  "card.note.append",
  "card.note.replace",
  "card.dev-probe.increment",
  "ui.actions.dismiss",
  "workspace.card.copy",
  "ui.movePicker.open",
  "ui.copyPicker.open",
  "ui.linkPicker.open",
  "workspace.export",
  "workspace.import",
  "card.link.retarget",
  "workspace.card.trash",
  "workspace.card.restore",
  "workspace.trash.empty",
  "workspace.trash.purge",
  "card.trash.setRetention",
  "card.app.getState",
  "card.app.setState",
  "card.app.setSource",
  "ui.card.dock",
  "ui.card.undock",
  "card.assistant.record",
  "workspace.template.use",
  "ui.notify",
  "ui.notify.dismiss",
  "ui.shortcuts.open",
  "ui.activity.open",
  "workspace.export.markdown",
  "workspace.notify",
  "workspace.notify.batch",
  "workspace.notify.cancel",
  "workspace.people.list",
  "workspace.watch",
  "workspace.template.list",
  "workspace.template.setScope",
  "ui.dock.setWidth",
  "ui.dock.activate",
  "workspace.card.query",
  "ui.singleKeys.set",
  "workspace.tick",
  "ui.selection.set",
  "ui.selection.clear",
  "workspace.card.archive",
  "workspace.card.history",
  "workspace.card.history.restore",
  "ui.panel.setWidth",
  "workspace.card.setTile",
  "ui.debug.open",
  "ui.debug.set",
  "ui.approvals.open",
  "ui.toolApprovals.list",
  "ui.toolApprovals.set",
  "ui.toolPermissions.list",
  "workspace.directory.list",
  "workspace.directory.create",
  "workspace.directory.rename",
  "workspace.directory.open",
  "workspace.directory.delete",
  "workspace.tenant.list",
  "workspace.tenant.get",
  "workspace.tenant.open",
  "workspace.tenant.create",
  "workspace.members.list",
  "workspace.members.invite",
  "workspace.members.setRole",
  "workspace.members.remove",
];

await criterion("C2", {}, async ({ page }) => {
  const r = await page.evaluate(() => ({
    ui: window.__chlorofil.registry.listTools("ui").map((t) => t.name),
    assistant: window.__chlorofil.registry.listTools("assistant").map((t) => t.name),
  }));
  const missing = EXPECTED_UI_TOOLS.filter((n) => !r.ui.includes(n));
  const extra = r.ui.filter((n) => !EXPECTED_UI_TOOLS.includes(n));
  R.record(
    'C2a listTools("ui") = the tools of EXPECTED_UI_TOOLS',
    missing.length === 0 && extra.length === 0 && r.ui.length === EXPECTED_UI_TOOLS.length,
    `${r.ui.length} tools; missing=${JSON.stringify(missing)} extra=${JSON.stringify(extra)}`,
  );
  R.record(
    'C2b listTools("assistant") has no ui.card.beginRename',
    !r.assistant.includes("ui.card.beginRename"),
    `assistant: ${r.assistant.join(", ")}`,
  );
});

await criterion("C3", {}, async ({ page }) => {
  const before = await tileOrder(page);
  const res = await page.evaluate(() =>
    window.__chlorofil.registry.callTool(
      "workspace.card.create",
      { parentId: "root" },
      "assistant",
    ),
  );
  const id = res?.structuredContent?.id;
  await frames(page, 3);
  const onStage = id ? await tileEl(page, id).count() : 0;
  const after = await tileOrder(page);
  R.record(
    'C3 callTool(create, root, "assistant") returns structuredContent.id; new tile on the stage (root)',
    !res?.isError &&
      typeof id === "string" &&
      onStage === 1 &&
      after.length === before.length + 1 &&
      (await stageId(page)) === "root",
    `isError=${res?.isError} id=${id} tile=${onStage} tiles ${before.length}→${after.length} stage=${await stageId(page)}`,
  );
});

await criterion("C4", {}, async ({ page }) => {
  const treeBefore = await liveTree(page);
  const storeBefore = await readKey(page, V3_KEY);
  const auditBefore = await readKey(page, AUDIT_KEY);
  const res = await page.evaluate(() =>
    window.__chlorofil.registry.callTool(
      "workspace.card.rename",
      { cardId: "root", title: 5 },
      "ui",
    ),
  );
  await new Promise((r) => setTimeout(r, 2500));
  const text = (res?.content ?? []).map((c) => c.text).join(" ");
  const treeAfter = await liveTree(page);
  R.record(
    "C4a rename {title: 5} → isError true, message names /title; tree, stored workspace and audit unchanged",
    res?.isError === true &&
      text.includes("/title") &&
      eq(treeBefore, treeAfter) &&
      storeBefore === (await readKey(page, V3_KEY)) &&
      auditBefore === (await readKey(page, AUDIT_KEY)),
    `isError=${res?.isError} text=${JSON.stringify(text).slice(0, 160)} treeSame=${eq(treeBefore, treeAfter)} storeSame=${storeBefore === (await readKey(page, V3_KEY))} audit=${auditBefore === (await readKey(page, AUDIT_KEY)) ? "same" : "changed"}`,
  );
  const rej = await page.evaluate(async () => {
    try {
      await window.__chlorofil.registry.callTool("workspace.no.such.tool", {}, "ui");
      return { rejected: false };
    } catch (e) {
      return { rejected: true, name: e?.name, message: String(e?.message) };
    }
  });
  R.record(
    "C4b unknown tool name → callTool rejects with ToolNotFound",
    rej.rejected && rej.name === "ToolNotFound",
    JSON.stringify(rej),
  );
});

await criterion("C5", { hash: `#/c/${ID.c5_2}` }, async ({ page }) => {
  await waitStage(page, ID.c5_2);
  await listenCalls(page);
  await page.evaluate(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined,
  );
  await page.keyboard.press("Escape");
  const got = await waitStage(page, ID.c5);
  await new Promise((r) => setTimeout(r, 300));
  const ev = await calls(page);
  R.record(
    'C5 Escape on nested card 5.2: exactly one chlorofil-tool-called {caller:"ui", tool:"workspace.nav.zoomOut"}; stage → 5',
    ev.length === 1 &&
      ev[0].caller === "ui" &&
      ev[0].tool === "workspace.nav.zoomOut" &&
      got === ID.c5,
    short(
      `events=${JSON.stringify(ev.map((e) => ({ caller: e.caller, tool: e.tool, isError: e.isError })))} stage=${got}`,
    ),
  );
});

await criterion("C6", {}, async ({ page }) => {
  const orig = await liveTree(page);
  const info = await deleteViaTile(page, ID.c5);
  const afterDel = await liveTree(page);
  const expectMsg = "Delete 'New Card' and 3 cards inside it? You can undo this on this device.";
  R.record(
    "C6a delete dialog for card 5 (2 children, 3 descendants): spec 05-shell §4.6 text (no link-card sentence: K=0), Cancel focused; confirm removes subtree",
    info.text.includes(expectMsg) &&
      info.focused === "Cancel" &&
      !childIds(afterDel, "root").includes(ID.c5),
    `text=${JSON.stringify(info.text.replace(/\s+/g, " ").trim())} focused=${info.focused}`,
  );
  await ctrlZ(page);
  const ann = await waitAnnounce(page, "Undid Delete card");
  const restored = await liveTree(page);
  R.record(
    'C6b Ctrl+Z outside inputs: subtree back at the same position (deep-equal to before), "Undid Delete card" announced',
    eq(restored, orig) &&
      ann === "Undid Delete card" &&
      eq(await tileOrder(page), childIds(orig, "root")),
    `treeEqual=${eq(restored, orig)} announce=${JSON.stringify(ann)} tiles=${short((await tileOrder(page)).join(","))}`,
  );
  await page.goto(new URL(`#/c/${ID.c5_1}`, page.url()).href);
  const got = await waitStage(page, ID.c5_1);
  R.record(
    "C6c #/c/<old uuid of child 5.1> resolves on the stage, rewritten to #/w/<ws>/c/<uuid>",
    got === ID.c5_1 && page.url().endsWith(`#/w/${E2E_WORKSPACE}/c/${ID.c5_1}`),
    short(`stage=${got} url=${page.url()}`),
  );
  await reloadStage(page);
  const afterReload = await liveTree(page);
  R.record(
    "C6d reload: subtree still there (live tree and stored workspace deep-equal the original)",
    eq(afterReload, orig) && eq(await storedTree(page), orig) && (await stageId(page)) === ID.c5_1,
    `live=${eq(afterReload, orig)} stored=${eq(await storedTree(page), orig)} stage=${short(await stageId(page))}`,
  );
});

await criterion("C7", {}, async ({ page }) => {
  await renameTile(page, ID.c3, "Probe Beta");
  const t1 = await tileTitle(page, ID.c3);
  if (t1 !== "Probe Beta") throw new Error(`rename did not commit: ${t1}`);
  await listenCalls(page);
  const input = await renameTile(page, ID.c1, "Typed Text", { commit: false });
  const typed = await input.inputValue();
  await page.keyboard.press("Control+z");
  await frames(page, 3);
  const stillEditing = await input.count();
  const afterZ = stillEditing === 1 ? await input.inputValue() : null;
  const ev = await calls(page);
  const tree = await liveTree(page);
  const c3Title = tree.children.find((c) => c.id === ID.c3)?.title;
  R.record(
    "C7a Ctrl+Z while editing a title: no workspace tool call, earlier rename kept, input still open",
    ev.length === 0 && c3Title === "Probe Beta" && stillEditing === 1,
    `toolEvents=${JSON.stringify(ev.map((e) => e.tool))} card3=${c3Title} editing=${stillEditing}`,
  );
  R.record(
    "C7b ... and the input's own text undo ran (value changed from the typed text)",
    typed === "Typed Text" && afterZ !== null && afterZ !== typed,
    `typed=${JSON.stringify(typed)} afterCtrlZ=${JSON.stringify(afterZ)}`,
  );
  await page.keyboard.press("Escape");
  await input.waitFor({ state: "detached", timeout: 2000 }).catch(() => {});
  await ctrlZ(page);
  const ann = await waitAnnounce(page, "Undid Rename card");
  const back = await until(
    async () => ((await tileTitle(page, ID.c3)) === "Probe Alpha" ? "Probe Alpha" : null),
    2000,
  );
  const c1 = (await liveTree(page)).children.find((c) => c.id === ID.c1)?.title;
  R.record(
    'C7c Ctrl+Z after the edit: old title "Probe Alpha" returns; "Undid Rename card"; card 1 untouched; stage did not zoom',
    back === "Probe Alpha" &&
      ann === "Undid Rename card" &&
      c1 === "New Card" &&
      (await stageId(page)) === "root",
    `card3=${await tileTitle(page, ID.c3)} announce=${JSON.stringify(ann)} card1=${c1}`,
  );
});

await criterion("C8", {}, async ({ page: a, newPage }) => {
  const b = await newPage();
  await waitRegistry(b);
  await renameTile(a, ID.c3, "Tab A title");
  const bSaw = await until(async () => (await tileTitle(b, ID.c3)) === "Tab A title", 4000);
  if (!bSaw)
    throw new Error(`tab B never showed tab A's rename (shows ${await tileTitle(b, ID.c3)})`);
  await b.bringToFront();
  await renameTile(b, ID.c3, "Tab B title");
  const aSaw = await until(async () => (await tileTitle(a, ID.c3)) === "Tab B title", 4000);
  if (!aSaw)
    throw new Error(`tab A never showed tab B's rename (shows ${await tileTitle(a, ID.c3)})`);
  await a.bringToFront();
  await listenCalls(a);
  await ctrlZ(a);
  const status = await until(async () => {
    const n = await stageStatus(a).count();
    return n ? (await stageStatus(a).first().textContent())?.trim() : null;
  }, 2000);
  await new Promise((r) => setTimeout(r, 2500));
  const ev = (await calls(a)).filter((e) => !e.tool.startsWith("ui.notify"));
  const titleA = await tileTitle(a, ID.c3);
  const titleB = await tileTitle(b, ID.c3);
  const stored = (await storedTree(a))?.children.find((c) => c.id === ID.c3)?.title;
  R.record(
    'C8 tab A Ctrl+Z after tab B renamed X again: toast "Changed since; cannot undo"; title stays "Tab B title" (A, B, storage)',
    status === "Changed since; cannot undo" &&
      titleA === "Tab B title" &&
      titleB === "Tab B title" &&
      stored === "Tab B title" &&
      ev.length === 1 &&
      ev[0].tool === "workspace.undo" &&
      ev[0].isError === true,
    `status=${JSON.stringify(status)} A=${titleA} B=${titleB} stored=${stored} events=${JSON.stringify(ev.map((e) => [e.tool, e.isError]))}`,
  );
});

await criterion("C9", {}, async ({ page }) => {
  await page.evaluate(async () => {
    const r = window.__chlorofil.registry;
    for (let i = 0; i < 300; i++)
      await r.callTool("workspace.card.rename", { cardId: "root", title: `Loop ${i}` }, "ui");
  });
  const audit = await until(async () => {
    const a = await storedAudit(page);
    return a && a.at(-1)?.args?.title === "Loop 299" ? a : null;
  }, 5000);
  const raw = (await readKey(page, AUDIT_KEY)) ?? "";
  R.record(
    "C9 300 renames: stored audit length ≤ 200 and string length ≤ 1,048,576 (newest entry is rename #299)",
    !!audit && audit.length <= 200 && audit.length > 0 && raw.length <= 1_048_576,
    `entries=${audit?.length} chars=${raw.length} last=${JSON.stringify(audit?.at(-1)?.args)} first=${JSON.stringify(audit?.[0]?.args)}`,
  );
});

/* ================================================================== U1 toolbar disabled = canCall */

/**
 * Card 2: canRename/canDelete off; card 4: canMove/canResize off (so non-vacuous disabled states).
 */
const CAPS_SEED = (() => {
  const s = JSON.parse(ROOT_SEED);
  s.tree.children[1].capabilities = { canRename: false, canDelete: false };
  s.tree.children[3].capabilities = { canMove: false, canResize: false };
  return JSON.stringify(s);
})();

/**
 * For the stage title bar and every tile: each toolbar button's `disabled` vs the tool's canCall.
 */
const toolbarAudit = (page) =>
  page.evaluate(() => {
    const r = window.__chlorofil.registry;
    const can = (t, a) => r.checkCall(t, a, "ui") === true;
    const main = document.querySelector("main");
    const stage = main.getAttribute("data-chlorofil-card");
    const capsOf = (id) =>
      r.callToolSync("workspace.card.get", { cardId: id }, "ui").structuredContent.meta
        .capabilities;
    const expected = (label, cardId) => {
      switch (label) {
        case "Add card":
          return can("workspace.card.create", { parentId: cardId });
        case "Share":
        case "Link copied":
          return can("workspace.share.copyLink", { cardId });
        case "Open":
          return capsOf(cardId).canResize !== false && can("workspace.nav.focus", { cardId });
        case "Zoom out":
          return can("workspace.nav.zoomOut", {});
        case "Card actions":
          return can("ui.cardMenu.open", { cardId });
        default:
          return undefined;
      }
    };
    const rows = [];
    const scan = (container, cardId, where) => {
      for (const b of container.querySelectorAll(
        '[role=group][aria-label="Card toolbar"] button',
      )) {
        const label = b.getAttribute("aria-label") ?? b.textContent.trim();
        rows.push({
          where,
          cardId,
          label,
          disabled: b.getAttribute("aria-disabled") === "true",
          enabledExpected: expected(label, cardId),
        });
      }
    };
    scan(main.querySelector(":scope > header"), stage, "title bar");
    for (const a of main.querySelectorAll("article[data-chlorofil-card]"))
      scan(a.querySelector("header"), a.getAttribute("data-chlorofil-card"), "tile");
    return rows;
  });

/**
 * 1c: the same audit for the card menu of the title bar and of every tile (Rename and Delete
 * are there). A menu item is disabled by aria-disabled="true"; expected enabled = the tool's
 * canCall.
 */
async function menuAudit(page) {
  const scopes = [["title bar", page.locator("main > header")]];
  for (const id of await page
    .locator("main article[data-chlorofil-card]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-chlorofil-card"))))
    scopes.push(["tile", tileEl(page, id)]);
  const rows = [];
  for (const [where, scope] of scopes) {
    await scope.getByRole("button", { name: "Card actions", exact: true }).first().click();
    await page.getByRole("menu").waitFor({ timeout: 2000 });
    const got = await page.evaluate((where) => {
      const r = window.__chlorofil.registry;
      const can = (t, a) => r.checkCall(t, a, "ui") === true;
      const stage = document.querySelector("main").getAttribute("data-chlorofil-card");
      const menuEl = document.querySelector("[role=menu]");
      const title = (menuEl.getAttribute("aria-label") ?? "").replace(/^Actions for /, "");
      const cardId =
        where === "title bar"
          ? stage
          : document
              .querySelector('main article button[aria-label="Card actions"][aria-expanded="true"]')
              ?.getAttribute("data-card-menu-button");
      const caps = r.callToolSync("workspace.card.get", { cardId }, "ui").structuredContent.meta
        .capabilities;
      const expected = (label) => {
        switch (label) {
          case "Open":
            return caps.canResize !== false && can("workspace.nav.focus", { cardId });
          case "Rename":
            return can("ui.card.beginRename", { cardId });
          case "Pin to panel":
            return can("ui.pins.add", { cardId });
          case "Unpin from panel":
            return can("ui.pins.remove", { cardId });
          case "Dock to side":
            return can("ui.card.dock", { cardId });
          case "Undock":
            return can("ui.card.undock", {});
          case "Size":
            return can("workspace.card.setTile", { cardId });
          case "Copy link":
            return can("workspace.share.copyLink", { cardId });
          case "Copy card ID":
            return true;
          case "Settings":
            return can("ui.settings.open", { cardId });
          case "History":
            return can("workspace.card.history", { cardId });
          case "Move to…":
            return can("ui.movePicker.open", { cardId });
          case "Duplicate":
            return can("workspace.card.copy", { cardId });
          case "Delete":
            return can("workspace.card.delete", { cardId });
          default:
            return undefined;
        }
      };
      return [...menuEl.querySelectorAll("[data-menu-item]")].map((b) => {
        const label = b.dataset.label ?? b.textContent.trim();
        return {
          where: `${where} menu`,
          cardId,
          menuTitle: title,
          label,
          disabled: b.getAttribute("aria-disabled") === "true",
          enabledExpected: expected(label),
        };
      });
    }, where);
    rows.push(...got);
    await page.keyboard.press("Escape");
    await page.getByRole("menu").waitFor({ state: "detached", timeout: 2000 });
  }
  return rows;
}

function judgeToolbar(rows, mustDisable) {
  const unknown = rows.filter((r) => r.enabledExpected === undefined);
  const mismatch = rows.filter(
    (r) => r.enabledExpected !== undefined && r.disabled === r.enabledExpected,
  );
  const missing = mustDisable.filter(
    ([id, label]) => !rows.some((r) => r.cardId === id && r.label === label && r.disabled),
  );
  return {
    ok: mismatch.length === 0 && unknown.length === 0 && missing.length === 0 && rows.length > 0,
    detail: short(
      `${rows.length} buttons, ${rows.filter((r) => r.disabled).length} disabled; mismatches=${JSON.stringify(mismatch.map((m) => `${m.cardId}:${m.label}`))} unknownLabels=${JSON.stringify([...new Set(unknown.map((u) => u.label))])} expectedDisabledMissing=${JSON.stringify(missing.map(([i, l]) => `${i}:${l}`))}`,
    ),
  };
}

await criterion("U1", { seeds: { [V3_KEY]: CAPS_SEED } }, async ({ page }) => {
  const audit = async () => [...(await toolbarAudit(page)), ...(await menuAudit(page))];
  const rootRows = await audit();
  const j1 = judgeToolbar(rootRows, [
    ["root", "Delete"],
    ["root", "Zoom out"],
    [ID.c2, "Rename"],
    [ID.c2, "Delete"],
    [ID.c4, "Open"],
  ]);
  R.record(
    "U1a root stage: every toolbar button and card-menu item disabled ⇔ !canCall (title bar + 6 tiles; caps-seeded cards 2 and 4 disabled where expected)",
    j1.ok,
    j1.detail,
  );
  await tileEl(page, ID.c3).getByRole("button", { name: "Open", exact: true }).click();
  await waitStage(page, ID.c3);
  const rows2 = await audit();
  const j2 = judgeToolbar(rows2, []);
  const zo = rows2.find((r) => r.where === "title bar" && r.label === "Zoom out");
  R.record(
    "U1b nested stage (card 3): toolbar + card menus disabled ⇔ !canCall; Zoom out enabled",
    j2.ok && zo && !zo.disabled,
    j2.detail,
  );
  await page.evaluate(() =>
    window.__chlorofil.registry.callTool("workspace.nav.focus", { cardId: "root" }, "ui"),
  );
  await waitStage(page, "root");
  const j3 = judgeToolbar(await audit(), [["root", "Zoom out"]]);
  R.record(
    "U1c back on root (via registry focus): Zoom out disabled again, all buttons and card-menu items match canCall",
    j3.ok,
    j3.detail,
  );
});

await criterion("U2", {}, async ({ page }) => {
  const orig = await liveTree(page);
  const newId = await addViaTitleBar(page);
  await ctrlZ(page);
  const ann1 = await waitAnnounce(page, "Undid Create card");
  const gone = (await tileEl(page, newId).count()) === 0;
  R.record(
    'U2a Add card (title bar Plus) then Ctrl+Z: new card gone, tree = original, "Undid Create card"',
    gone && eq(await liveTree(page), orig) && ann1 === "Undid Create card",
    `gone=${gone} announce=${JSON.stringify(ann1)}`,
  );
  await dragTile(page, ID.c1, ID.c3);
  const moved = await tileOrder(page);
  const expectMoved = [ID.c2, ID.c1, ID.c3, ID.c4, ID.c5, ID.c6];
  R.record(
    "U2b drag tile 1 onto tile 3's left edge (Playwright dragTo, real HTML5 DnD): order 2,1,3,4,5,6",
    eq(moved, expectMoved),
    short(moved.join(",")),
  );
  await ctrlZ(page);
  const ann2 = await waitAnnounce(page, "Undid Move card");
  const back = await tileOrder(page);
  R.record(
    'U2c Ctrl+Z after reorder: order 1..6 restored, tree = original, "Undid Move card"',
    eq(back, childIds(orig, "root")) &&
      eq(await liveTree(page), orig) &&
      ann2 === "Undid Move card",
    short(`order=${back.join(",")} announce=${JSON.stringify(ann2)}`),
  );
});

await criterion("U3", {}, async ({ page }) => {
  const orig = await liveTree(page);
  await renameTile(page, ID.c3, "Renamed P");
  const newId = await addViaTitleBar(page);
  await dragTile(page, ID.c1, ID.c3);
  const afterMove = await tileOrder(page);
  await deleteViaTile(page, ID.c5);
  const tools = [
    "workspace.card.rename",
    "workspace.card.create",
    "workspace.card.move",
    "workspace.card.delete",
  ];
  const audit = await until(async () => {
    const a = await storedAudit(page);
    return a &&
      eq(
        a.map((e) => e.tool),
        tools,
      )
      ? a
      : null;
  }, 5000);
  R.record(
    "U3a four changes made through the UI are persisted as four audit entries (rename, create, move, delete)",
    !!audit,
    `stored tools=${JSON.stringify((await storedAudit(page))?.map((e) => e.tool))} orderAfterMove=${short(afterMove.join(","))}`,
  );
  await reloadStage(page);
  await waitRegistry(page);
  const steps = [
    [
      "Undid Delete card",
      (t) =>
        eq(childIds(t, "root"), afterMove) &&
        eq(childIds(t, ID.c5), childIds(orig, ID.c5)) &&
        eq(childIds(t, ID.c5_2), [ID.c5_2_1]),
    ],
    ["Undid Move card", (t) => eq(childIds(t, "root"), [...childIds(orig, "root"), newId])],
    [
      "Undid Create card",
      (t) =>
        eq(childIds(t, "root"), childIds(orig, "root")) &&
        t.children.find((c) => c.id === ID.c3)?.title === "Renamed P",
    ],
    ["Undid Rename card", (t) => eq(t, orig)],
  ];
  for (const [msg, pred] of steps) {
    await ctrlZ(page);
    const ann = await waitAnnounce(page, msg);
    const t = await liveTree(page);
    R.record(
      `U3b after reload, Ctrl+Z → ${msg}`,
      ann === msg && pred(t),
      short(`announce=${JSON.stringify(ann)} root=${childIds(t, "root").join(",")}`),
    );
  }
  await listenCalls(page);
  await ctrlZ(page);
  const ev = await calls(page);
  R.record(
    "U3c 5th Ctrl+Z: nothing to undo — no tool call, tree unchanged",
    ev.length === 0 && eq(await liveTree(page), orig),
    `events=${JSON.stringify(ev.map((e) => e.tool))}`,
  );
  await reloadStage(page);
  await waitRegistry(page);
  const final = await liveTree(page);
  const finalAudit = await storedAudit(page);
  const changes = finalAudit.filter((e) => tools.includes(e.tool));
  R.record(
    "U3d reload again: tree = original; stored audit marks the four entries undone",
    eq(final, orig) &&
      eq(await storedTree(page), orig) &&
      changes.length === 4 &&
      changes.every((e) => typeof e.undoneBy === "string"),
    `tree=${eq(final, orig)} audit=${JSON.stringify(finalAudit.map((e) => [e.tool.split(".").pop(), !!e.undoneBy]))}`,
  );
});

await browser.close();
consoleCheck(R, log, "console: no errors or pageerrors in any page");
R.finish();
