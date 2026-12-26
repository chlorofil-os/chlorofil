/**
 * Phase 5d — quality pass (plan decision 99). Exit criteria of
 * plan phase 5d: E<n> = exit criterion n (E10 is `npm run check` and the
 * other suites; `contract:fuzz` is not run here). Scenarios that need their own mount route the
 * dev server's /src/main.tsx to a module built on its own import URLs (as
 * shell-customisation-criteria): the fixture types of test/e2e/fixtures/tool-registry/types.ts (served
 * and compiled by the dev server, Svelte included) are registered before `mountChlorofil`, with
 * in-memory storage and a seed. E2 starts the contract fake (contract/fake/server.mjs) at L0–L3 and
 * mounts against it; the suite never sends `PUT …/schemas` itself. E5 compares `listTools("ui")` of
 * the React shell with the Web Components shell's. There is no E4.
 * Usage: npm run test:e2e -- tool-registry-criteria   (env: ONLY=E1,E2,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  consoleCheck,
  createReporter,
  frames,
  freePort,
  J,
  launch,
  openStage,
  registryCall,
  REPO,
  sleep,
  untilWith,
  V3_KEY,
  waitStage,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("tool-registry-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
const DEMO = hostPage("wc");

/* ------------------------------------------------------------------ seeds */

let k = 0;
const uid = () => `00000000-0000-4000-8d5d-${(++k).toString(16).padStart(12, "0")}`;
const card = (title, children = [], extra = {}) => ({
  id: uid(),
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children,
  ...extra,
});
const ROOT = (children) => ({
  id: "root",
  title: "Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: { canDelete: false, canResize: false, canMove: false },
  children,
});
const UI = { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" };
const seedOf = (children, ui = {}) => J({ tree: ROOT(children), ui: { ...UI, ...ui } });

/* ------------------------------------------------------------------ scenario module */

/**
 * The scenario module: the fixture types, then `mountChlorofil` with in-memory storage and a
 * seed from `window.__fxtrScenario` (set by an init script): `{ children, strings, backend }`.
 * The page's `reducer` is exposed as `window.__fxtrReducer` (E1).
 */
const SCENARIO = `
import { mountChlorofil } from "{{MOUNT}}";
import { registerCardType, reducer } from "{{CORE}}";
import { P5D_TYPES } from "/test/e2e/fixtures/tool-registry/types.ts";
import "{{CSS}}";
for (const def of P5D_TYPES) registerCardType(def);
window.__fxtrReducer = reducer;
const scenario = window.__fxtrScenario ?? {};
const mem = {};
const storage = {
  workspace: { load: async () => mem.ws ?? null, save: async (s) => { mem.ws = s; } },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};
const seed = async (r) => {
  for (const c of scenario.children ?? []) {
    await r.callTool("workspace.card.create", { parentId: "root", ...c }, "ui");
  }
};
mountChlorofil(document.getElementById("root"), {
  ...(scenario.backend ? { backend: scenario.backend } : { storage, seed }),
  ...(scenario.strings ? { strings: scenario.strings } : {}),
});
`;

/** Routes /src/main.tsx to the scenario module, on the dev server's own import URLs. */
async function routeScenario(context, scenario) {
  await context.addInitScript((s) => {
    window.__fxtrScenario = s;
  }, scenario);
  await context.route(/\/src\/main\.tsx(\?.*)?$/, async (route) => {
    const main = await (await route.fetch()).text();
    const mount = main.match(/from "(\/src\/mount\.tsx[^"]*)"/)?.[1];
    const css = main.match(/import "(\/src\/index\.css[^"]*)"/)?.[1];
    const mountSrc = await (await fetch(new URL(mount, BASE_URL))).text();
    const core = mountSrc.match(/from "(\/src\/core\/index\.ts[^"]*)"/)?.[1];
    if (!mount || !css || !core) throw new Error(`module URLs not found: ${mount} ${css} ${core}`);
    const body = SCENARIO.replace("{{MOUNT}}", mount)
      .replace("{{CORE}}", core)
      .replace("{{CSS}}", css);
    await route.fulfill({ status: 200, contentType: "application/javascript", body });
  });
}

/* ------------------------------------------------------------------ helpers */

const registryExpr = `(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace").commands)`;
const call = registryCall({ registry: registryExpr, key: "structured", code: true });
const kids = async (page, id) =>
  (await call(page, "workspace.card.list", { parentId: id })).structured.cards.map((c) => c.meta);
const idOf = async (page, title, parent = "root") =>
  (await kids(page, parent)).find((m) => m.title === title)?.id ?? null;
const until = untilWith({ timeout: 3000 });
const waitRegistry = (page) =>
  page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 15000 });

/**
 * A context on the React app, optionally on a scenario module, with `seeds` in localStorage.
 * `opts.part` names the block in its `setup/flow` id when a criterion has more than one.
 */
async function block(id, opts, body) {
  if (!want(id)) return;
  const flow = `${id}${opts.part ? ` ${opts.part}` : ""} setup/flow`;
  let c;
  try {
    c = await openStage(browser, {
      consoleLog: log,
      ...(opts.scenario ? { setup: (context) => routeScenario(context, opts.scenario) } : {}),
      ...(opts.seeds ? { seeds: opts.seeds } : {}),
      ...(opts.hash ? { hash: opts.hash } : {}),
    });
    await body(c);
  } catch (e) {
    R.record(flow, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

await block(
  "E1",
  { scenario: { children: [{ type: "fxtr-fixed", title: "Fixed" }, { title: "Plain" }] } },
  async ({ page }) => {
    await waitRegistry(page);
    const fixed = await until(() => idOf(page, "Fixed"), 5000);
    const codes = [];
    for (const caller of ["ui", "assistant", "external"]) {
      codes.push((await call(page, "workspace.card.delete", { cardId: fixed }, caller)).code);
    }
    const kept = (await call(page, "workspace.card.get", { cardId: fixed })).isError === false;
    const trashTool = (await call(page, "workspace.card.trash", { cardId: fixed })).code;
    const reducerSame = await page.evaluate((id) => {
      const node = (title, type, nid, children = []) => ({
        id: nid,
        title,
        type,
        data: {},
        autoTitle: false,
        capabilities: {},
        children,
      });
      const state = {
        tree: {
          ...node("Workspace", "container", "root", [node("Fixed", "fxtr-fixed", id)]),
          capabilities: { canDelete: false },
        },
        ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
      };
      return window.__fxtrReducer(state, { type: "delete", id }) === state;
    }, fixed);
    R.record(
      'E1 controls.delete: "never" without a trash: workspace.card.delete refused notDeletable for ui, assistant and external; the card stays; the reducer returns the same state',
      codes.every((c) => c === "notDeletable") && kept && reducerSame,
      J({ codes, kept, trashTool, reducerSame }),
    );
  },
);

/* ================================================================== E2 L2 publishes schemas */

const FAKE = join(REPO, "contract", "fake", "server.mjs");
const WSID = "5d5d5d5d-5d5d-4d5d-8d5d-5d5d5d5d5d5d";
if (want("E2")) {
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fake = spawn(process.execPath, [FAKE, "--port", String(port), "--levels", "L0,L1,L2,L3"]);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
      fake.stdout.on("data", (chunk) => {
        if (String(chunk).includes("listening")) {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const put = await fetch(`${FAKE_URL}/workspaces/${WSID}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-None-Match": "*" },
      body: J({ tree: ROOT([card("Home")]) }),
    });
    if (put.status !== 201) throw new Error(`seeding the fake: ${put.status}`);
    await block(
      "E2",
      { scenario: { backend: { baseUrl: FAKE_URL, workspaceId: WSID, pollSeconds: 1 } } },
      async ({ page }) => {
        const puts = [];
        page.on("request", (req) => {
          if (req.method() === "PUT" && req.url().endsWith("/schemas")) puts.push(req.url());
        });
        await page.reload({ waitUntil: "load" });
        await page.locator("main").waitFor({ timeout: 15000 });
        await sleep(4000);
        const schemas = await (await fetch(`${FAKE_URL}/workspaces/${WSID}/schemas`)).json();
        const types = Object.keys(schemas?.types ?? {});
        const caps = await (await fetch(`${FAKE_URL}/capabilities`)).json();
        R.record(
          "E2 L2 (sync mode) against the contract fake, no PUT …/schemas from the suite: the app publishes the card-type schemas once after boot (one PUT over 4s of 1s polls); the fake holds container and note",
          caps.levels.includes("L2") &&
            puts.length === 1 &&
            types.includes("container") &&
            types.includes("note"),
          J({ puts: puts.length, types, levels: caps.levels }),
        );
      },
    );
  } catch (e) {
    R.record("E2 fake setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
  } finally {
    fake.kill("SIGTERM");
  }
}

if (want("E3")) {
  k = 300;
  const item = card("Gone", [card("Inside")], {
    binned: { bin: "trash", from: "", index: 0, at: new Date().toISOString() },
  });
  const parent = card("Parent", [card("Sibling")]);
  item.binned.from = parent.id;
  const trash = card("Trash", [item], {
    type: "trash",
    data: { retentionDays: 30 },
    autoTitle: true,
  });
  const seed = seedOf([parent, trash], {
    focusId: item.children[0].id,
    recent: [item.id, parent.children[0].id],
    expandedRows: ["root", parent.id, item.id],
  });
  await block("E3", { seeds: { [V3_KEY]: seed } }, async ({ page }) => {
    const shown = await waitStage(page, trash.id, 5000);
    await call(page, "workspace.card.rename", { cardId: parent.children[0].id, title: "Saved" });
    const stored = await until(async () => {
      const raw = await page.evaluate((key) => localStorage.getItem(key), V3_KEY);
      return raw?.includes('"Saved"') ? JSON.parse(raw).ui : null;
    }, 5000);
    R.record(
      "E3 a stored workspace focused on a card in trash boots focused on its bin, the trash (spec 01-model §3 repairUi); Recent and the expanded rows hold no trashed card",
      shown === trash.id &&
        !!stored &&
        stored.focusId === trash.id &&
        !stored.recent.includes(item.id) &&
        stored.recent.includes(parent.children[0].id) &&
        !stored.expandedRows.includes(item.id),
      J({ shown, focus: stored?.focusId, recent: stored?.recent, rows: stored?.expandedRows }),
    );
  });
}

/* ================================================================== E5 ui tools of both shells */

/** The `ui` tools of the page's registry, by name. */
const uiTools = (page, expr) =>
  page.evaluate((e) => {
    const list = (0, eval)(e).listTools("ui");
    return list
      .map((t) => ({
        name: t.name,
        title: t.title ?? null,
        description: t.description,
        inputSchema: t.inputSchema,
        outputSchema: t.outputSchema ?? null,
        annotations: t.annotations ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, expr);

if (want("E5")) {
  const now = {};
  await block("E5", { part: "react" }, async ({ page }) => {
    await waitRegistry(page);
    now.react = await uiTools(page, "window.__chlorofil.registry");
  });
  await block("E5", { hash: DEMO, part: "elements" }, async ({ page }) => {
    now.elements = await uiTools(page, `document.querySelector("chlorofil-workspace").commands`);
  });
  const react = now.react ?? [];
  const elements = now.elements ?? [];
  const differing = react
    .filter((t) => J(t) !== J(elements.find((w) => w.name === t.name)))
    .map((t) => t.name);
  R.record(
    'E5 listTools("ui") is the same in the React and the Web Components shell (names, schemas, descriptions, annotations), neither empty',
    react.length > 0 && J(react) === J(elements),
    J({ react: react.length, elements: elements.length, differing }),
  );
}

/* ================================================================== E6 wording */

const STRINGS = {
  cardMenuOf: "Things for {title}",
  rename: "Rename it",
  pinToPanel: "Keep in panel",
  unpinFromPanel: "Drop from panel",
  moveUp: "Up one",
  moveDown: "Down one",
  copyLink: "Copy the link",
  moveTo: "Put in…",
  duplicate: "Clone",
  settings: "Options",
  deleteCard: "Remove",
  open: "Enter",
  addCard: "New item",
  addNote: "New note",
  importWorkspace: "Bring in a file…",
};

if (want("E6")) {
  const linkExisting = "Link to…";
  await block(
    "E6",
    {
      scenario: {
        children: [{ title: "Empty" }, { title: "Other" }],
        strings: { ...STRINGS, linkExisting },
      },
      part: "menus",
    },
    async ({ page }) => {
      await waitRegistry(page);
      const empty = await until(() => idOf(page, "Empty"), 5000);
      const other = await idOf(page, "Other");
      await page
        .locator(`main article[data-chlorofil-card="${other}"] [data-card-menu-button]`)
        .click();
      const menu = page.getByRole("menu", { name: "Things for Other" });
      await menu.waitFor({ timeout: 3000 });
      const items = await menu.getByRole("menuitem").allInnerTexts();
      await page.keyboard.press("Escape");
      await call(page, "ui.pins.add", { cardId: empty });
      await call(page, "ui.pins.add", { cardId: other });
      await call(page, "ui.panel.toggle", { open: true });
      const pinnedRow = page
        .getByRole("tree", { name: "Pinned" })
        .locator(`[data-tree-id="${other}"]`);
      await pinnedRow.click({ button: "right" });
      const pinMenu = page.getByRole("menu", { name: "Things for Other" });
      await pinMenu.waitFor({ timeout: 3000 });
      const pinItems = await pinMenu.getByRole("menuitem").allInnerTexts();
      await page.keyboard.press("Escape");
      await call(page, "ui.panel.toggle", { open: false });
      await call(page, "workspace.nav.focus", { cardId: empty });
      await waitStage(page, empty, 5000);
      const actions = page.getByRole("group", { name: "Suggested actions" });
      await actions.waitFor({ timeout: 3000 }).catch(() => {});
      const emptyState = (await actions.getByRole("button").allInnerTexts()).map((t) => t.trim());
      const clean = (list) => list.map((t) => t.replace(/\s+/g, " ").trim());
      const want6 = [
        STRINGS.rename,
        STRINGS.pinToPanel,
        STRINGS.copyLink,
        STRINGS.moveTo,
        STRINGS.duplicate,
        STRINGS.settings,
        STRINGS.deleteCard,
      ];
      const menuText = clean(items);
      R.record(
        "E6a every new ShellStrings key of the card menu shows: its name (cardMenuOf), Open (strings.open), Rename, Pin, Copy link, Move to, Duplicate, Settings, Delete; Move up and Unpin from a Pinned row",
        menuText.some((t) => t.startsWith(STRINGS.open)) &&
          want6.every((label) => menuText.some((t) => t.startsWith(label))) &&
          [STRINGS.moveUp, STRINGS.unpinFromPanel].every((label) =>
            clean(pinItems).some((t) => t.startsWith(label)),
          ),
        J({ menu: menuText, pinned: clean(pinItems) }),
      );
      R.record(
        "E6b the empty container's actions read the app's addCard, addNote and linkExisting",
        J(emptyState) === J([STRINGS.addCard, STRINGS.addNote, linkExisting]),
        J({ emptyState, linkExisting }),
      );
    },
  );
  await block(
    "E6",
    { scenario: { children: [], strings: STRINGS }, part: "root" },
    async ({ page }) => {
      const actions = page.getByRole("group", { name: "Suggested actions" });
      await actions.waitFor({ timeout: 5000 }).catch(() => {});
      const rootState = (await actions.getByRole("button").allInnerTexts()).map((t) => t.trim());
      R.record(
        "E6c the empty root's actions read addCard, addNote and importWorkspace",
        J(rootState) === J([STRINGS.addCard, STRINGS.addNote, STRINGS.importWorkspace]),
        J({ rootState }),
      );
    },
  );
}

if (want("E7")) {
  k = 700;
  const parent = card("Parent");
  const seed = seedOf([parent]);
  const entries = {};
  await block("E7", { seeds: { [V3_KEY]: seed }, part: "react" }, async ({ page }) => {
    const tile = page.locator(`main article[data-chlorofil-card="${parent.id}"]`);
    await tile.getByRole("button", { name: "Add card", exact: true }).click();
    const menu = page.getByRole("menu", { name: "Add card" });
    await menu.waitFor({ timeout: 3000 });
    entries.react = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
  });
  await block(
    "E7",
    { seeds: { [V3_KEY]: seed }, hash: DEMO, part: "elements" },
    async ({ page }) => {
      const tile = page.locator(`article[data-chlorofil-card="${parent.id}"]`);
      await tile.getByRole("button", { name: "Add card", exact: true }).click();
      const menu = page.getByRole("menu", { name: "Add card" });
      await menu.waitFor({ timeout: 3000 });
      entries.elements = (await menu.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
      await menu.getByRole("menuitem", { name: "Note", exact: true }).click();
      entries.added = await until(
        async () => (await kids(page, parent.id)).some((m) => m.type === "note"),
        3000,
      );
    },
  );
  R.record(
    "E7 Plus on a link-accepting parent: the Web Components shell offers the same entries as the React shell (link as linkExisting, trash as trashLabel), and an entry adds its type",
    !!entries.react?.length &&
      J(entries.react) === J(entries.elements) &&
      entries.react.includes("Link to existing card…") &&
      !!entries.added,
    J(entries),
  );
}

if (want("E8")) {
  const pageErrors = [];
  await block(
    "E8",
    {
      scenario: {
        children: [
          { type: "fxtr-lit", title: "Lit card" },
          { type: "fxtr-svelte", title: "Svelte card" },
          { type: "fxtr-vue", title: "Vue card" },
        ],
      },
    },
    async ({ page }) => {
      page.on("pageerror", (e) => pageErrors.push(String(e?.message ?? e)));
      page.on("console", (m) => {
        if (/uncaught|unhandled/i.test(m.text())) pageErrors.push(m.text());
      });
      await waitRegistry(page);
      const failed = async () =>
        page.locator("main [role=alert]").filter({ hasText: "This card failed to render" });
      const results = {};
      for (const [title, rename] of [
        ["Lit card", null],
        ["Svelte card", "Svelte boom"],
        ["Vue card", "Vue boom"],
      ]) {
        const id = await until(() => idOf(page, title), 5000);
        await call(page, "workspace.nav.focus", { cardId: id });
        await waitStage(page, id, 5000);
        await frames(page, 3);
        const before = await (await failed()).count();
        if (rename) await call(page, "workspace.card.rename", { cardId: id, title: rename });
        const shown = await until(async () => (await (await failed()).count()) === 1, 3000);
        const reload = shown
          ? await (await failed()).getByRole("button", { name: "Reload card" }).count()
          : 0;
        results[title] = { before, shown: !!shown, reload };
        await call(page, "workspace.nav.focus", { cardId: "root" });
        await waitStage(page, "root", 5000);
      }
      await sleep(300);
      const ok = (r, before) =>
        r.shown && r.reload === 1 && (before === undefined || r.before === before);
      R.record(
        'E8 a Lit view that throws in its render after mount, and a Svelte and a Vue view that throw on the update after a rename, show "This card failed to render" with Reload card; no unhandled error or rejection',
        ok(results["Lit card"]) &&
          ok(results["Svelte card"], 0) &&
          ok(results["Vue card"], 0) &&
          pageErrors.length === 0,
        J({ results, pageErrors }),
      );
    },
  );
}

if (want("E9")) {
  k = 900;
  const a = card("Alpha");
  const b = card("Beta");
  const trash = card("Trash", [], { type: "trash", data: { retentionDays: 30 }, autoTitle: true });
  await block(
    "E9",
    { seeds: { [V3_KEY]: seedOf([a, b, trash]) }, hash: DEMO },
    async ({ page }) => {
      const live = page.locator("[data-live-region]");
      const spoken = async (fn, text) => {
        await fn();
        return until(async () => (await live.textContent())?.replace(/\u00a0$/, "") === text, 3000);
      };
      const toasted = async (fn, text) => {
        await fn();
        return until(
          async () =>
            (await page.locator("[data-chlorofil-toast] p").allInnerTexts()).includes(text),
          3000,
        );
      };
      const pin = await spoken(() => call(page, "ui.pins.add", { cardId: a.id }), "Pinned Alpha");
      const move = await toasted(
        () => call(page, "workspace.card.move", { cardId: a.id, newParentId: b.id }),
        "Moved Alpha to Beta",
      );
      const trashed = await toasted(
        () => call(page, "workspace.card.trash", { cardId: b.id }),
        "Moved Beta to the trash",
      );
      const attrs = await live.evaluate((el) => ({
        live: el.getAttribute("aria-live"),
        cls: el.className,
      }));
      R.record(
        "E9 the Web Components shell announces a pin in its polite live region and a move and a trash as toasts with the React wording",
        !!pin && !!move && !!trashed && attrs.live === "polite",
        J({ pin: !!pin, move: !!move, trashed: !!trashed, attrs }),
      );
    },
  );
}

consoleCheck(
  R,
  log.filter((l) => !/This card failed to render|lit boom|svelte boom|vue boom/.test(l.text)),
);
await browser.close();
R.finish();
