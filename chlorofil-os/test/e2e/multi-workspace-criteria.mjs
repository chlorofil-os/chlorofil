/**
 * Phase 11 — multi-workspace. Exit criteria of plan phase 11 (decisions
 * 105–108, 250). IDs: E<n> = exit criterion n. The React shell runs on the dev server's `/`
 * (`/?maxLoaded=2` for `maxLoaded: 2`; src/devParams.ts), the Web Components shell on
 * `test/e2e/fixtures/host/elements.html`, each from an empty directory (`launch({ e2eWorkspace:
 * false })`); registry calls go through
 * `window.__chlorofil.registry` (React) and the element's `commands` (WC), the root store is
 * `window.__chlorofil.workspaces`. E8 starts the contract fake (contract/fake/server.mjs, `--levels
 * L0,L1,L2,L3,L4`) on a free port and serves the backend variant in development mode
 * (test/e2e/out/builds/backend-dev, `?backend=&ws=&token=user:a&poll=2`) from a loopback port
 * of its own. E13 starts it with `--features directoryEvents` and checks that a revoke of the
 * user's root grant moves the open tab off (decisions 252, 314). E12 checks a mount without options: the local directory, its keys, the device prefs. U1 checks the Manage workspaces dialog's create form and the workspace
 * menu's size (decision 144); U2 that both shells draw the workspace menu and the dialog alike
 * (shell-common's model and classes): icons, Ctrl hints, the status line, checks at the right end,
 * the same width; trash icon Delete, untruncated names, "New workspace…" with its icon, a `primary`
 * Add. U3 runs on every host `E2E_SHELL` names (default `react` and `wc`; the other checks stay on
 * those two): locally no tenant chrome, no Members tab, no empty state (decisions 317–319); the
 * backend side is tenancy-criteria.
 * Usage: npm run test:e2e -- multi-workspace-criteria   (env: ONLY=E1,E2,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  BUILDS,
  REPO,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  J,
  untilWith,
  registryCall,
  freePort,
  serveBuild,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("multi-workspace-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const MULTI = BASE_URL;
const DEMO = `${BASE_URL}${hostPage("wc")}`;

const log = [];
const browser = await launch({ e2eWorkspace: false });

const until = untilWith({ timeout: 5000, swallow: false });

/**
 * Counts `localStorage.getItem` per key (`window.__reads`) and makes `setItem` throw for keys
 * starting with `window.__failPrefix` once a test sets it (a full or broken storage).
 */
const STORAGE_PROBE = () => {
  window.__reads = {};
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (key) {
    window.__reads[key] = (window.__reads[key] ?? 0) + 1;
    return get.call(this, key);
  };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (window.__failPrefix && String(key).startsWith(window.__failPrefix)) {
      throw new DOMException("full", "QuotaExceededError");
    }
    return set.call(this, key, value);
  };
};

/** Records every `EventSource` the page opens (`window.__streams`: url and instance). */
const STREAM_PROBE = () => {
  const Original = window.EventSource;
  window.__streams = [];
  window.EventSource = class extends Original {
    constructor(url, init) {
      super(url, init);
      window.__streams.push({ url: String(url), source: this });
    }
  };
};

async function fresh(url = MULTI, { init = [] } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(STORAGE_PROBE);
  for (const script of init) await context.addInitScript(script);
  const open = async (at = url) => {
    const page = await context.newPage();
    captureConsole(page, log);
    if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
    await page.goto(at, { waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });
    return page;
  };
  return { context, page: await open(), open };
}

/** A registry call from the page; `isError`, the text and the structured content. */
const call = registryCall({ key: "s" });

async function create(page, parentId, title, type = "container") {
  const r = await call(page, "workspace.card.create", { parentId, title, type });
  if (r.isError) throw new Error(`create ${title}: ${r.text}`);
  return r.s.id;
}

/** The root state as plain data: active, loaded slot ids, directory, each loaded tree's titles. */
const root = (page) =>
  page.evaluate(() => {
    const s = window.__chlorofil.workspaces.getState();
    const titles = (node) => [node.title, ...node.children.flatMap(titles)];
    return {
      active: s.active,
      loaded: Object.keys(s.spaces).filter((id) => s.spaces[id].status === "loaded"),
      directory: s.directory,
      device: s.device,
      trees: Object.fromEntries(
        Object.entries(s.spaces)
          .filter(([, slot]) => slot.status === "loaded")
          .map(([id, slot]) => [id, titles(slot.state.tree)]),
      ),
      ui: Object.fromEntries(
        Object.entries(s.spaces)
          .filter(([, slot]) => slot.status === "loaded")
          .map(([id, slot]) => [id, slot.state.ui]),
      ),
    };
  });

const open = async (page, id) => call(page, "workspace.directory.open", { workspaceId: id });
const newWorkspace = async (page, title) => {
  const r = await call(page, "workspace.directory.create", { title });
  if (r.isError) throw new Error(`new workspace ${title}: ${r.text}`);
  return r.s.workspace.id;
};
const stage = (page) => page.locator("main").first().getAttribute("data-chlorofil-card");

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

await criterion("E1", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  const a1 = await create(page, "root", "Alpha card");
  await call(page, "ui.pins.add", { cardId: a1 });
  await call(page, "workspace.nav.focus", { cardId: a1 });
  await call(page, "ui.theme.set", { mode: "light" });
  await call(page, "ui.layout.set", { layout: "classic" });
  const leftA = (await root(page)).ui[A];
  const B = await newWorkspace(page, "Beta");
  const b1 = await create(page, "root", "Beta card");
  await call(page, "workspace.nav.focus", { cardId: b1 });
  const historyB = (await call(page, "workspace.history.list", {})).text;
  await page.evaluate(() => {
    window.__reads = {};
  });
  await open(page, A);
  await frames(page, 2);
  const reads = await page.evaluate((key) => window.__reads[key] ?? 0, `chlorofil:workspace:${A}`);
  const inA = await root(page);
  const historyA = (await call(page, "workspace.history.list", {})).text;
  const shownA = await stage(page);
  const dark = await page.evaluate(() => document.documentElement.classList.contains("dark"));
  const layoutA = await page
    .locator("[data-shell-layout]")
    .first()
    .getAttribute("data-shell-layout");
  await open(page, B);
  const inB = await root(page);
  const shownB = await stage(page);
  R.record(
    "E1 each workspace keeps its tree, focus, Recent, Pinned and undo history",
    inA.trees[A].includes("Alpha card") &&
      !inA.trees[A].includes("Beta card") &&
      inB.trees[B].includes("Beta card") &&
      !inB.trees[B].includes("Alpha card") &&
      shownA === a1 &&
      shownB === b1 &&
      inA.ui[A].pinned.includes(a1) &&
      !inB.ui[B].pinned.includes(a1) &&
      J(inA.ui[A].pinned) === J(leftA.pinned) &&
      J(inA.ui[A].recent) === J(leftA.recent) &&
      !inB.ui[B].recent.includes(a1) &&
      historyA.includes("Alpha card") &&
      !historyA.includes("Beta card") &&
      historyB.includes("Beta card") &&
      !historyB.includes("Alpha card"),
    J({
      shownA: shownA === a1,
      shownB: shownB === b1,
      recent: [leftA.recent, inA.ui[A].recent, inB.ui[B].recent],
      pinned: [inA.ui[A].pinned, inB.ui[B].pinned],
      historyA: historyA.includes("Alpha card") && !historyA.includes("Beta card"),
      historyB: historyB.includes("Beta card") && !historyB.includes("Alpha card"),
    }),
  );
  R.record(
    "E1 theme and layout do not change on a switch (device prefs)",
    !dark && layoutA === "classic" && inB.device.theme === "light" && inA.ui[A].theme !== "light",
    J({ dark, layoutA, device: inB.device }),
  );
  R.record(
    "E1 a switch back to a loaded workspace reads none of its localStorage",
    reads === 0,
    J({ reads }),
  );
  R.record(
    "E2 one root store holds both slices loaded",
    inB.loaded.includes(A) && inB.loaded.includes(B),
    J(inB.loaded),
  );
  await context.close();
});

await criterion("E2", async () => {
  const { context, page } = await fresh(`${BASE_URL}?maxLoaded=2`);
  const A = (await root(page)).active;
  await create(page, "root", "Alpha card");
  await page.waitForTimeout(400);
  const B = await newWorkspace(page, "Beta");
  const C = await newWorkspace(page, "Gamma");
  const afterC = await root(page);
  await open(page, A);
  const reopened = await root(page);
  R.record(
    "E2 maxLoaded 2: the first of three opened in turn is unloaded and reloads from storage",
    !afterC.loaded.includes(A) &&
      afterC.loaded.includes(B) &&
      afterC.loaded.includes(C) &&
      reopened.active === A &&
      reopened.trees[A]?.includes("Alpha card") === true &&
      reopened.loaded.length === 2,
    J({ afterC: afterC.loaded, reopened: reopened.loaded }),
  );
  const D = await page.evaluate(
    async ([c]) => {
      const reg = window.__chlorofil.registry;
      void reg.callTool(
        "workspace.directory.rename",
        { workspaceId: c, title: "Gamma renamed" },
        "ui",
      );
      const made = await reg.callTool("workspace.directory.create", { title: "Delta" }, "ui");
      return made.structuredContent.workspace.id;
    },
    [C],
  );
  const busy = await root(page);
  R.record(
    "E2 a slice with a pending save is never unloaded: the least recently active one, renamed and not yet saved, stays and the next one is unloaded instead",
    reopened.loaded.includes(C) &&
      busy.loaded.includes(C) &&
      busy.loaded.includes(D) &&
      !busy.loaded.includes(A),
    J({ before: reopened.loaded, after: busy.loaded }),
  );
  await context.close();
});

await criterion("E3", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  const a1 = await create(page, "root", "Alpha card");
  const B = await newWorkspace(page, "Beta");
  const b1 = await create(page, "root", "Beta card");
  await open(page, A);
  await page.evaluate((id) => {
    window.__pending = window.__chlorofil.registry.callTool(
      "workspace.card.rename",
      { cardId: id, title: "Confirmed in A" },
      "external",
    );
  }, a1);
  const allow = page.getByRole("button", { name: "Allow", exact: true });
  await allow.waitFor({ state: "visible", timeout: 5000 });
  await page.evaluate(
    (b) =>
      void window.__chlorofil.registry.callTool(
        "workspace.directory.open",
        { workspaceId: b },
        "ui",
      ),
    B,
  );
  await until(async () => (await root(page)).active === B);
  await allow.click();
  const result = await page.evaluate(async () => !!(await window.__pending).isError);
  const after = await root(page);
  R.record(
    "E3 a confirmation opened in A and confirmed after switching to B changes A only",
    !result &&
      after.active === B &&
      after.trees[A].includes("Confirmed in A") &&
      !after.trees[B].includes("Confirmed in A"),
    J({ result, active: after.active === B, A: after.trees[A], B: after.trees[B] }),
  );
  const undo = await call(page, "workspace.undo", {});
  const afterUndo = await root(page);
  R.record(
    "E3 Undo in B never touches A",
    !undo.isError &&
      J(afterUndo.trees[A]) === J(after.trees[A]) &&
      !afterUndo.trees[B].includes("Beta card") &&
      afterUndo.active === B,
    J({ undo: undo.text.slice(0, 80), A: afterUndo.trees[A], B: afterUndo.trees[B], b1 }),
  );
  await context.close();
});

await criterion("E4", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  await create(page, "root", "Alpha card");
  const B = await newWorkspace(page, "Beta");
  await create(page, "root", "Beta card");
  await page.waitForTimeout(400);
  await open(page, A);
  const manage = async () => {
    await page.locator("[data-workspace-menu-button]").first().click();
    await page.getByRole("menuitem", { name: "Manage workspaces…" }).click();
    await page.locator("[data-workspace-row]").first().waitFor({ state: "visible" });
  };
  const renameRow = async (id, title) => {
    const row = page.locator(`[data-workspace-row="${id}"]`);
    await row.getByRole("button", { name: "Rename", exact: true }).click();
    const field = row.getByRole("textbox");
    await field.fill(title);
    await field.press("Enter");
  };
  await manage();
  await renameRow(B, "Bee");
  await renameRow(A, "Ay");
  await until(async () => {
    const s = await root(page);
    return s.directory.find((e) => e.id === B)?.title === "Bee";
  });
  const renamed = await root(page);
  R.record(
    "E4 rename from the dialog renames the root and the list entry (active and inactive)",
    renamed.directory.find((e) => e.id === A)?.title === "Ay" &&
      renamed.directory.find((e) => e.id === B)?.title === "Bee" &&
      renamed.trees[A]?.[0] === "Ay" &&
      (renamed.trees[B]?.[0] ?? "Bee") === "Bee",
    J({
      directory: renamed.directory.map((e) => e.title),
      root: renamed.trees[A]?.[0],
      B: renamed.trees[B]?.[0],
    }),
  );
  await page.waitForTimeout(400);
  const keysBefore = await page.evaluate(
    (a) => [
      localStorage.getItem(`chlorofil:workspace:${a}`) !== null,
      localStorage.getItem(`chlorofil:audit:${a}`) !== null,
    ],
    A,
  );
  await page
    .locator(`[data-workspace-row="${A}"]`)
    .getByRole("button", { name: "Delete workspace" })
    .click();
  await page
    .getByRole("dialog", { name: "Delete workspace" })
    .getByRole("button", { name: "Delete workspace" })
    .click();
  await until(async () => (await root(page)).active === B);
  const deleted = await root(page);
  await page.waitForTimeout(600);
  const keysAfter = await page.evaluate(
    (a) => Object.keys(localStorage).filter((k) => k.includes(a)),
    A,
  );
  R.record(
    "E4 delete of the active one opens the most recently opened other; its keys are gone",
    deleted.active === B &&
      !deleted.directory.some((e) => e.id === A) &&
      keysBefore[0] &&
      keysAfter.length === 0,
    J({ active: deleted.active === B, keysBefore, keysAfter }),
  );
  const last = page
    .locator(`[data-workspace-row="${B}"]`)
    .getByRole("button", { name: "Delete workspace" });
  const disabled = await last.isDisabled();
  const reason = await last.getAttribute("aria-description");
  R.record(
    "E4 the last one's Delete is disabled with the reason",
    disabled && reason === "The last workspace cannot be deleted",
    J({ disabled, reason }),
  );
  await context.close();
});

await criterion("E5", async () => {
  const { context, page, open: openPage } = await fresh();
  const A = (await root(page)).active;
  const a1 = await create(page, "root", "Alpha card");
  await call(page, "workspace.nav.focus", { cardId: a1 });
  const B = await newWorkspace(page, "Beta");
  const b1 = await create(page, "root", "Beta card");
  await open(page, A);
  await until(async () => (await stage(page)) === a1);
  const hashA = await page.evaluate(() => location.hash);
  await page.evaluate(
    ([b, id]) => {
      location.hash = `#/w/${b}/c/${id}`;
    },
    [B, b1],
  );
  await until(async () => (await root(page)).active === B && (await stage(page)) === b1);
  const toB = { active: (await root(page)).active === B, stage: (await stage(page)) === b1 };
  await page.goBack();
  await until(async () => (await root(page)).active === A && (await stage(page)) === a1);
  const back = { active: (await root(page)).active === A, stage: (await stage(page)) === a1 };
  R.record(
    "E5 #/w/<B>/c/<id> with A active opens B on the card; Back returns to A and its card",
    hashA === `#/w/${A}/c/${a1}` && toB.active && toB.stage && back.active && back.stage,
    J({ hashA, toB, back }),
  );
  await page.goForward();
  await until(async () => (await root(page)).active === B);
  await page.waitForTimeout(400);
  const fresh2 = await openPage(`${MULTI}#/c/${b1}`);
  await until(async () => (await fresh2.evaluate(() => location.hash)) === `#/w/${B}/c/${b1}`);
  const rewritten = await fresh2.evaluate(() => location.hash);
  R.record(
    "E5 #/c/<id> is rewritten to #/w/<last active>/c/<id>",
    rewritten === `#/w/${B}/c/${b1}`,
    J({ rewritten }),
  );
  await fresh2.evaluate(() => {
    location.hash = "#/w/no-such-workspace/c/x";
  });
  const toast = await until(
    async () =>
      ((await fresh2.locator("[data-toast-stack]").textContent()) ?? "").includes(
        "Workspace not found",
      ),
    3000,
  );
  const still = (await root(fresh2)).active === B;
  R.record('E5 an unknown <ws> shows "Workspace not found"', !!toast && still, J({ toast, still }));
  await context.close();
});

await criterion("E6", async () => {
  const { context, page, open: openPage } = await fresh();
  const A = (await root(page)).active;
  const other = await openPage(MULTI);
  const C = await newWorkspace(page, "Created in tab 1");
  const listed = await until(
    async () => (await root(other)).directory.some((e) => e.id === C),
    4000,
  );
  const activeOther = (await root(other)).active;
  R.record(
    "E6 a workspace created in one tab appears in the other's list; a switch in one leaves the other alone",
    !!listed && activeOther === A && (await root(page)).active === C,
    J({ listed, activeOther: activeOther === A }),
  );
  await context.close();
});

await criterion("E7", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  const a1 = await create(page, "root", "Alpha card");
  const B = await newWorkspace(page, "Beta");
  await open(page, A);
  await page.evaluate(
    async ([id, b]) => {
      const reg = window.__chlorofil.registry;
      reg.callToolSync("workspace.card.rename", { cardId: id, title: "Flushed" }, "ui");
      await reg.callTool("workspace.directory.open", { workspaceId: b }, "ui");
    },
    [a1, B],
  );
  const stored = await page.evaluate((a) => localStorage.getItem(`chlorofil:workspace:${a}`), A);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.workspaces);
  await open(page, A);
  const reloaded = await root(page);
  R.record(
    "E7 a switch with a pending save flushes it (reload shows the edit)",
    (stored ?? "").includes("Flushed") && reloaded.trees[A].includes("Flushed"),
    J({ stored: (stored ?? "").includes("Flushed"), tree: reloaded.trees[A] }),
  );
  await page.evaluate(() => {
    window.__failPrefix = "chlorofil:workspace:";
  });
  await call(page, "workspace.card.rename", { cardId: a1, title: "Not stored" });
  const banner = await until(
    async () => page.evaluate(() => document.documentElement.hasAttribute("data-save-failed")),
    4000,
  );
  const refused = await open(page, B);
  await frames(page, 2);
  const stays = await page.evaluate(() =>
    document.documentElement.hasAttribute("data-save-failed"),
  );
  R.record(
    "E7 with storage failing the switch is refused and the banner stays",
    !!banner && refused.isError && (await root(page)).active === A && stays,
    J({ banner, refused: refused.text.slice(0, 80), stays }),
  );
  await context.close();
});

await criterion("E9", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  const B = await newWorkspace(page, "Beta");
  await open(page, A);
  const id = await create(page, "root", "Assistant", "assistant");
  await call(page, "ui.card.dock", { cardId: id });
  const aside = page.locator("aside[data-docked-card] [data-chlorofil-assistant]");
  await aside.waitFor({ state: "visible", timeout: 10000 });
  await page.evaluate(() => {
    window.__chlorofil.assistant.useStub([{ delayMs: 8000, text: "Too late." }]);
  });
  const input = aside.locator("textarea");
  await input.fill("Take your time.");
  await input.press("Enter");
  const running = await aside
    .getByRole("button", { name: "Stop", exact: true })
    .waitFor({ state: "visible", timeout: 3000 })
    .then(
      () => true,
      () => false,
    );
  const started = Date.now();
  await open(page, B);
  const switched = Date.now() - started;
  await open(page, A);
  const transcript = await until(async () => {
    const card = (await call(page, "workspace.card.get", { cardId: id })).s;
    const kinds = (card?.data?.transcript ?? []).map((t) =>
      t.kind === "notice" ? t.notice : t.kind,
    );
    return kinds.includes("stopped") ? kinds : null;
  }, 4000);
  R.record(
    "E9 a turn running at a switch is aborted",
    running && switched < 4000 && J(transcript) === J(["user", "stopped"]),
    J({ running, switched, transcript }),
  );
  const names = await page.evaluate(() =>
    window.__chlorofil.registry.listTools("assistant").map((t) => t.name),
  );
  R.record(
    'E9 workspace.directory.open and .delete are not in listTools("assistant")',
    !names.includes("workspace.directory.open") &&
      !names.includes("workspace.directory.delete") &&
      names.includes("workspace.directory.list"),
    J(names.filter((n) => n.startsWith("workspace.directory"))),
  );
  await context.close();
});

await criterion("E10", async () => {
  const { context, page } = await fresh();
  const A = (await root(page)).active;
  await create(page, "root", "Alpha card");
  const tree = await page.evaluate(() => {
    const s = window.__chlorofil.workspaces.getState();
    return s.spaces[s.active].state.tree;
  });
  const file = {
    format: "chlorofil.workspace",
    exportedAt: new Date().toISOString(),
    tree: {
      ...tree,
      title: "Imported",
      children: [
        ...tree.children,
        { ...tree.children[0], id: "11111111-2222-4333-8444-555555555555", title: "Extra card" },
      ],
    },
  };
  const asNew = await call(page, "workspace.import", { file });
  const s1 = await root(page);
  const entry = s1.directory.find((e) => e.title === "Imported");
  R.record(
    "E10 Import as new workspace adds a list entry with the file's tree",
    !asNew.isError &&
      !!entry &&
      s1.active === entry.id &&
      s1.trees[entry.id].includes("Extra card") &&
      s1.trees[A].length === 2,
    J({ asNew: asNew.text.slice(0, 80), entry: !!entry, tree: entry && s1.trees[entry.id] }),
  );
  await open(page, A);
  const count = s1.directory.length;
  const replace = await call(page, "workspace.import", { file, into: "current" });
  const s2 = await root(page);
  R.record(
    "E10 Replace keeps today's spec 06-persistence-sync §3 behaviour",
    !replace.isError &&
      s2.active === A &&
      s2.directory.length === count &&
      s2.trees[A].includes("Extra card") &&
      (await call(page, "workspace.history.list", {})).s?.entries?.length === 0,
    J({ replace: replace.text.slice(0, 80), tree: s2.trees[A] }),
  );
  await context.close();
});

await criterion("E11", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  captureConsole(page, log);
  await page.goto(DEMO, { waitUntil: "load" });
  await page.waitForFunction(() => !!document.querySelector("chlorofil-workspace")?.commands);
  await settleStage(page);
  const wc = (name, args = {}) =>
    page.evaluate(
      async ([n, a]) => {
        const r = await document.querySelector("chlorofil-workspace").commands.callTool(n, a, "ui");
        return {
          isError: !!r.isError,
          text: r.content[0]?.text ?? "",
          s: r.structuredContent ?? null,
        };
      },
      [name, args],
    );
  const activeOf = async () =>
    (await wc("workspace.directory.list")).s.workspaces.find((w) => w.active)?.id;
  await page.evaluate(() => {
    window.__changes = [];
    document
      .querySelector("chlorofil-workspace")
      .addEventListener("chlorofil-workspace-change", (e) => window.__changes.push(e.detail));
  });
  const A = await activeOf();
  const B = (await wc("workspace.directory.create", { title: "WC Beta" })).s.workspace.id;
  await page.evaluate(
    (a) => document.querySelector("chlorofil-workspace").setAttribute("workspace-id", a),
    A,
  );
  const switched = await until(async () => (await activeOf()) === A, 4000);
  const changes = await page.evaluate(() => window.__changes);
  R.record(
    "E11 WC: setting workspace-id switches; chlorofil-workspace-change fires",
    !!switched &&
      changes.some((c) => c.workspaceId === B && c.title === "WC Beta") &&
      changes.at(-1)?.workspaceId === A,
    J({ switched, changes }),
  );
  await page
    .locator("chlorofil-workspace")
    .getByRole("button", { name: "Workspace menu" })
    .first()
    .click();
  const group = await page
    .locator("chlorofil-workspace")
    .getByRole("group", { name: "Workspaces" })
    .count();
  await page
    .locator("chlorofil-workspace")
    .getByRole("menuitem", { name: "Manage workspaces…" })
    .click();
  const rows = await page
    .locator("chlorofil-workspace [data-dialog=workspaces] [data-workspace-row]")
    .count();
  await page.keyboard.press("Escape");
  await wc("ui.switcher.open", { query: "Switch to workspace" });
  const palette = await until(
    async () =>
      (
        (await page.locator("chlorofil-workspace").getByRole("dialog").last().textContent()) ?? ""
      ).includes("Switch to workspace ▸ WC Beta"),
    3000,
  );
  await page.keyboard.press("Escape");
  R.record(
    "E11 WC: the Workspaces menu group, the Manage workspaces dialog and the palette entries",
    group === 1 && rows === 2 && !!palette,
    J({ group, rows, palette }),
  );
  await context.close();

  const react = await fresh();
  await react.page.evaluate(() => {
    window.__changes = [];
    document.addEventListener("chlorofil-workspace-change", (e) => window.__changes.push(e.detail));
  });
  await newWorkspace(react.page, "React Beta");
  const reactChanges = await react.page.evaluate(() => window.__changes);
  R.record(
    "E11 React: chlorofil-workspace-change fires",
    reactChanges.length === 1 && reactChanges[0].title === "React Beta",
    J(reactChanges),
  );
  await react.context.close();
});

await criterion("E12", async () => {
  const { context, page } = await fresh(BASE_URL);
  await create(page, "root", "Single card");
  await call(page, "ui.theme.set", { mode: "light" });
  await page.waitForTimeout(500);
  const keys = await page.evaluate(() => {
    const list = JSON.parse(localStorage.getItem("chlorofil:tenant:local:workspaces") ?? "[]");
    return {
      tenant: JSON.parse(localStorage.getItem("chlorofil:tenant:active") ?? "null"),
      ids: list.map((entry) => entry.id),
      workspace: list[0] ? localStorage.getItem(`chlorofil:workspace:${list[0].id}`) : null,
      single: localStorage.getItem("chlorofil:workspace"),
      device: JSON.parse(localStorage.getItem("chlorofil:device") ?? "{}"),
      tools: window.__chlorofil.registry
        .listTools("ui")
        .some((t) => t.name.startsWith("workspace.directory")),
      root: !!window.__chlorofil.workspaces,
    };
  });
  R.record(
    "E12 a mount without options runs on the local directory (decision 250): tenant local, one workspace on chlorofil:workspace:<id>, prefs on chlorofil:device",
    keys.tenant === "local" &&
      keys.ids.length === 1 &&
      (keys.workspace ?? "").includes("Single card") &&
      keys.single === null &&
      keys.device.theme === "light" &&
      keys.tools &&
      keys.root,
    J({ ...keys, workspace: !!keys.workspace }),
  );
  await context.close();
});

/* ------------------------------------------------------------------ E8: backend */

const FAKE = join(REPO, "contract", "fake", "server.mjs");
const DIST = join(BUILDS, "backend-dev");
function startFake(port, extra = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      FAKE,
      "--port",
      String(port),
      "--levels",
      "L0,L1,L2,L3,L4",
      ...extra,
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

await criterion("U1", async () => {
  for (const [shell, url] of [
    ["React", MULTI],
    ["WC", DEMO],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    captureConsole(page, log);
    await page.goto(url, { waitUntil: "load" });
    await settleStage(page);
    const menuButton = page.getByRole("button", { name: "Workspace menu", exact: true }).first();
    await menuButton.click();
    await page.getByRole("menuitem", { name: "New workspace…" }).click();
    const field = page.getByRole("textbox", { name: "Workspace title" });
    await field.waitFor({ state: "visible" });
    await frames(page, 3);
    const focus = await page.evaluate(() => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      return a?.getAttribute("aria-label") ?? a?.tagName ?? null;
    });
    const newButton = page.getByRole("button", { name: "New workspace…" });
    const hiddenWhileOpen = (await newButton.count()) === 0 || !(await newButton.isVisible());
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await newButton.waitFor({ state: "visible" });
    const button = await newButton.evaluate((b) => {
      const r = b.getBoundingClientRect();
      const close = [...b.closest("dialog, [role=dialog]").querySelectorAll("button")].find(
        (x) => x.textContent.trim() === "Close",
      );
      return { h: Math.round(r.height), close: Math.round(close.getBoundingClientRect().height) };
    });
    await field.waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await page.evaluate(async () => {
      const registry =
        document.querySelector("chlorofil-workspace")?.commands ?? window.__chlorofil.registry;
      await registry.callTool("workspace.directory.create", { title: "Second" }, "ui");
    });
    await page.waitForTimeout(600);
    await menuButton.click();
    const menu = page.getByRole("menu", { name: "Workspace menu" }).first();
    await menu.waitFor({ state: "visible" });
    await frames(page, 3);
    const box = await menu.evaluate((m) => {
      const r = m.getBoundingClientRect();
      return {
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        scroll: m.scrollHeight - m.clientHeight,
        vh: window.innerHeight,
        groups: m.querySelectorAll("[role=group]").length,
      };
    });
    await page.keyboard.press("Escape");
    R.record(
      `U1 ${shell}: "New workspace…" focuses the title field, its form replaces the button (inline, as tall as Close); at 1280x720 the workspace menu fits without scrolling`,
      focus === "Workspace title" &&
        hiddenWhileOpen &&
        button.h === button.close &&
        box.groups >= 5 &&
        box.bottom <= box.vh - 8 &&
        box.scroll <= 1,
      J({ focus, hiddenWhileOpen, button, box }),
    );
    await context.close();
  }
});

/**
 * What U2 reads of one shell's open workspace menu; its width untransformed (the entry scales it).
 */
const MENU_SHAPE = (m) => {
  const items = [...m.querySelectorAll('[role^="menuitem"]')];
  const label = (i) => i.dataset.label ?? i.textContent.trim();
  const checked = items.find((i) => i.getAttribute("aria-checked") === "true");
  const checkRight = (() => {
    if (!checked) return false;
    const text = [...checked.children].find((c) => c.textContent.trim() === label(checked));
    const last = checked.lastElementChild;
    return (
      !!text &&
      last?.tagName.toLowerCase() === "svg" &&
      last.getBoundingClientRect().left >= text.getBoundingClientRect().right
    );
  })();
  const status = m.getRootNode().getElementById(m.getAttribute("aria-describedby") ?? "");
  return {
    width: m.offsetWidth,
    labels: items.map(label),
    icons: items.filter((i) => i.firstElementChild?.tagName.toLowerCase() === "svg").map(label),
    hints: items
      .filter((i) => i.hasAttribute("aria-keyshortcuts"))
      .map((i) => `${label(i)}=${i.lastElementChild?.textContent.trim()}`),
    checkRight,
    status: status?.textContent.trim() ?? null,
    statusSpans: !!status && m.lastElementChild?.contains(status) === true,
  };
};

/** What U2 reads of one shell's open Manage workspaces dialog. */
const DIALOG_SHAPE = (d) => {
  const rows = [...d.querySelectorAll("[data-workspace-row]")];
  const del = rows.map((r) => r.querySelector('button[aria-label="Delete workspace"]'));
  const name = rows[0]?.querySelector("button");
  const button = (text) =>
    [...d.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
  const add = button("Add");
  const newButton = button("New workspace…");
  return {
    rows: rows.length,
    deleteIcons: del.every(
      (b) =>
        !!b &&
        b.textContent.trim() === "" &&
        (b.querySelector("svg")?.getBoundingClientRect().width ?? 0) >= 14,
    ),
    nameFull: !!name && name.scrollWidth <= name.clientWidth,
    newIcon: !!newButton?.querySelector("svg"),
    addBg: add ? getComputedStyle(add).backgroundColor : null,
    addClass: add?.className.includes("bg-primary") ?? false,
  };
};

await criterion("U2", async () => {
  const shapes = {};
  for (const [shell, url] of [
    ["React", MULTI],
    ["WC", DEMO],
  ]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    captureConsole(page, log);
    await page.goto(url, { waitUntil: "load" });
    await settleStage(page);
    await page.evaluate(async () => {
      const registry =
        document.querySelector("chlorofil-workspace")?.commands ?? window.__chlorofil.registry;
      await registry.callTool("workspace.directory.create", { title: "Second" }, "ui");
    });
    await page.waitForTimeout(600);
    const menuButton = page.getByRole("button", { name: "Workspace menu", exact: true }).first();
    await menuButton.click();
    const menu = page.getByRole("menu", { name: "Workspace menu" }).first();
    await menu.waitFor({ state: "visible" });
    await frames(page, 3);
    const m = await menu.evaluate(MENU_SHAPE);
    await page.getByRole("menuitem", { name: "Manage workspaces…" }).click();
    const dialog = page.getByRole("dialog", { name: "Manage workspaces" });
    await dialog.waitFor({ state: "visible" });
    await frames(page, 3);
    const listed = await dialog.evaluate(DIALOG_SHAPE);
    await page.getByRole("button", { name: "New workspace…" }).click();
    await page.getByRole("textbox", { name: "Workspace title" }).waitFor({ state: "visible" });
    await frames(page, 3);
    const form = await dialog.evaluate(DIALOG_SHAPE);
    const d = { ...listed, addBg: form.addBg, addClass: form.addClass };
    shapes[shell] = { m, d };
    R.record(
      `U2 ${shell}: workspace menu items have icons (all but the workspace and layout choices), Ctrl K / \\ / / hints, the check at the right end, "Saved" under both columns; Manage workspaces: trash icon Delete per row, the active name untruncated, "New workspace…" with its icon, Add primary`,
      m.icons.length === m.labels.length - 4 &&
        m.hints.join("|") ===
          "Jump to card…=Ctrl K|Show navigation panel=Ctrl \\|Keyboard shortcuts=Ctrl /" &&
        m.checkRight &&
        m.status === "Saved" &&
        m.statusSpans &&
        d.rows === 2 &&
        d.deleteIcons &&
        d.nameFull &&
        d.newIcon &&
        d.addClass,
      J({ m, d }),
    );
    await context.close();
  }
  const { React: r, WC: w } = shapes;
  if (r && w) {
    R.record(
      "U2 both shells: the same workspace menu items, icons, hints and width (±2px), the same Add colour",
      r.m.labels.join("|") === w.m.labels.join("|") &&
        r.m.icons.join("|") === w.m.icons.join("|") &&
        r.m.hints.join("|") === w.m.hints.join("|") &&
        Math.abs(r.m.width - w.m.width) <= 2 &&
        r.d.addBg === w.d.addBg,
      J({ react: r, wc: w }),
    );
  }
});

await criterion("E8", async () => {
  const app = await serveBuild(DIST);
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fake = await startFake(port);
  const api = (method, path, body, headers = {}) =>
    fetch(`${FAKE_URL}${path}`, {
      method,
      headers: {
        Authorization: "Bearer user:a",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });
  const titleOf = async (ws, id) =>
    (await (await api("GET", `/workspaces/${ws}/cards/${id}`)).json()).records?.[0]?.title;
  const listed = async () => (await (await api("GET", "/workspaces")).json()).items;
  try {
    const A = "a0000000-0000-4000-8000-00000000000a";
    const B = "b0000000-0000-4000-8000-00000000000b";
    await api("POST", "/workspaces", { id: A, title: "Alpha" });
    await api("POST", "/workspaces", { id: B, title: "Beta" });
    const url = `${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${A}&token=user:a&poll=2`;
    const { context, page } = await fresh(url, {
      init: [
        STREAM_PROBE,
        () =>
          localStorage.setItem(
            "chlorofil:tenant:acme:workspaces:active",
            "a0000000-0000-4000-8000-00000000000a",
          ),
      ],
    });
    const first = await root(page);
    R.record(
      "E8 the list comes from GET /workspaces",
      J(first.directory.map((e) => e.id).sort()) === J([A, B]) &&
        first.directory.find((e) => e.id === A)?.title === "Alpha" &&
        first.active === A,
      J(first.directory),
    );
    const a1 = await create(page, "root", "A one");
    await open(page, B);
    const b1 = await create(page, "root", "B one");
    await page.waitForTimeout(1500);
    const streams = async () =>
      page.evaluate(() =>
        window.__streams
          .filter((s) => s.url.includes("/sync/stream") && s.source.readyState !== 2)
          .map((s) => s.url),
      );
    const openStreams = await until(async () => {
      const list = await streams();
      return list.length === 1 && list[0].includes(B) ? list : null;
    }, 4000);
    R.record(
      "E8 one SSE stream is open at a time (the active workspace's)",
      !!openStreams,
      J(await streams()),
    );
    await open(page, A);
    await page.evaluate(
      async ([id, b]) => {
        const reg = window.__chlorofil.registry;
        reg.callToolSync("workspace.card.rename", { cardId: id, title: "A pushed" }, "ui");
        await reg.callTool("workspace.directory.open", { workspaceId: b }, "ui");
      },
      [a1, B],
    );
    const pushed = await until(async () => (await titleOf(A, a1)) === "A pushed", 8000, 250);
    R.record(
      "E8 an edit in A, then a switch to B, is pushed without reopening A",
      !!pushed && (await root(page)).active === B,
      J({ title: await titleOf(A, a1) }),
    );
    const got = await api("GET", `/workspaces/${A}/cards/${a1}`);
    const etag = got.headers.get("ETag");
    await api(
      "PATCH",
      `/workspaces/${A}/cards/${a1}`,
      { title: "From another client" },
      { "If-Match": etag, "Content-Type": "application/merge-patch+json" },
    );
    await open(page, A);
    const seen = await until(
      async () => (await root(page)).trees[A]?.includes("From another client"),
      6000,
    );
    R.record(
      "E8 another client's change to A is shown after switching back",
      !!seen,
      J((await root(page)).trees[A]),
    );
    const link = await (
      await api("POST", `/workspaces/${B}/cards/${b1}/links`, { role: "viewer" })
    ).json();
    await page.evaluate((token) => {
      location.hash = `#/s/${token}`;
    }, link.token);
    const redeemed = await until(
      async () => (await root(page)).active === B && (await stage(page)) === b1,
      8000,
    );
    R.record(
      "E8 a link token for B redeemed while A is open opens B on the card",
      !!redeemed,
      J({ active: (await root(page)).active === B, stage: await stage(page), b1 }),
    );
    const G = await newWorkspace(page, "Gamma");
    const createdOk = (await listed()).some((w) => w.id === G && w.title === "Gamma");
    await call(page, "workspace.directory.rename", { workspaceId: A, title: "Alpha renamed" });
    const renamedOk = await until(
      async () => (await listed()).some((w) => w.id === A && w.title === "Alpha renamed"),
      6000,
      250,
    );
    const removed = await call(page, "workspace.directory.delete", { workspaceId: G });
    const deletedOk = await until(async () => !(await listed()).some((w) => w.id === G), 4000, 250);
    R.record(
      "E8 create, rename and delete reach the fake",
      createdOk &&
        !!renamedOk &&
        !removed.isError &&
        !!deletedOk &&
        (await root(page)).active !== G,
      J({ createdOk, renamedOk, removed: removed.text.slice(0, 80), deletedOk }),
    );
    await context.close();
  } finally {
    fake.kill("SIGTERM");
    app.close();
  }
});

await criterion("E13", async () => {
  const app = await serveBuild(DIST);
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fake = await startFake(port, ["--features", "directoryEvents"]);
  const api = (method, path, body, user = "admin") =>
    fetch(`${FAKE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer user:${user}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });
  try {
    const A = "a0000000-0000-4000-8000-0000000000a1";
    const B = "b0000000-0000-4000-8000-0000000000b1";
    const grants = {};
    for (const [id, title] of [
      [A, "Alpha"],
      [B, "Beta"],
    ]) {
      await api("POST", "/workspaces", { id, title, tenantId: "acme" });
      const res = await api("POST", `/workspaces/${id}/cards/root/grants`, {
        principal: { kind: "user", id: "b" },
        role: "editor",
      });
      grants[id] = (await res.json()).id;
    }
    const url = `${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${A}&token=user:b&poll=2`;
    const { context, page } = await fresh(url);
    const before = await until(async () => {
      const r = await root(page);
      return r.active === A && r.directory.length === 2 ? r : null;
    }, 8000);
    const tenant = await page.evaluate(() => window.__chlorofil.workspaces.getState().activeTenant);
    await page.waitForTimeout(1000);
    const revoked = await api("DELETE", `/workspaces/${A}/cards/root/grants/${grants[A]}`);
    const after = await until(async () => {
      const r = await root(page);
      return r.active === B && !r.directory.some((e) => e.id === A) && !r.loaded.includes(A)
        ? r
        : null;
    }, 10000);
    const notice = await page.evaluate(() => {
      const s = window.__chlorofil.workspaces.getState();
      const slot = s.spaces[s.active];
      return slot?.status === "loaded" ? (slot.state.notices ?? []).map((n) => n.text) : [];
    });
    R.record(
      'E13 a revoke on the fake (root grant deleted, membership.changed) moves the open tab off: the next workspace opens with "You no longer have access", the lost one leaves the list (decisions 252, 314)',
      !!before &&
        tenant === "acme" &&
        revoked.status === 204 &&
        !!after &&
        notice.includes("You no longer have access"),
      J({
        before: !!before,
        tenant,
        revoked: revoked.status,
        after: after ? { active: after.active, directory: after.directory.map((e) => e.id) } : null,
        notice,
      }),
    );
    await context.close();
  } finally {
    fake.kill("SIGTERM");
    app.close();
  }
});

await criterion("U3", async () => {
  for (const host of shellHosts()) {
    const url = host.id === "react" ? MULTI : `${BASE_URL}${host.path}`;
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    captureConsole(page, log);
    await page.goto(url, { waitUntil: "load" });
    await settleStage(page);
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    await page.locator("[data-menu-item]").first().waitFor({ state: "visible", timeout: 5000 });
    const tenantItems = await page.locator('[data-menu-item][data-label="Local"]').count();
    const tenantLabel = await page.getByText("Tenants ·").count();
    await page.locator('[data-menu-item][data-label="Manage workspaces…"]').first().click();
    await page.locator("[data-workspace-row]").first().waitFor({ state: "visible", timeout: 5000 });
    const tabs = await page.locator("[data-workspaces-tab]").count();
    const picker = await page.locator("[data-tenant-picker]").count();
    const empty = await page.locator("[data-empty-tenant]").count();
    R.record(
      `U3 ${host.id}: locally (one tenant, no L4) the workspace menu has no Tenants group and Manage workspaces no tenant picker, no Members tab, no empty state (decisions 317–319)`,
      tenantItems === 0 && tenantLabel === 0 && tabs === 0 && picker === 0 && empty === 0,
      J({ tenantItems, tenantLabel, tabs, picker, empty }),
    );
    await context.close();
  }
});

consoleCheck(R, log);
await browser.close();
R.finish();
