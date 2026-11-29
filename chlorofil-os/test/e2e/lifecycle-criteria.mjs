/**
 * The card lifecycle: locks, archive bins (`binned`), card history and restore, private data
 * paths. Covers plan Phase 13c, spec 06-persistence-sync §11.
 *
 * One browser; each block keeps its own contexts and seeds. The Web Components side's IDs carry the tag `LC` (`LC W2`, `LC W3`), as does the console check. A throw that escapes the suite
 * fails `LC setup/flow`. Needs the backend-dev build.
 * Usage: npm run test:e2e -- lifecycle-criteria   (env: ONLY=C1a,LC W2,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  until,
  stageOf,
  BUILDS,
  REPO,
  freePort,
  serveBuild,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const REPORT = createReporter("lifecycle-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const browser = await launch();

/**
 * One source suite's view of the shared reporter: `name(id)` puts `tag` in front of an ID that
 * `match` selects (IDs two source suites share), `record` and `check` report under that name.
 */
function tagged(tag, match) {
  const name = (id) => (match(id) ? `${tag} ${id}` : id);
  return {
    ...REPORT,
    name,
    record: (id, ok, detail) => REPORT.record(name(id), ok, detail),
    check: (id, fn) => REPORT.check(name(id), fn),
  };
}

/**
 * Phase 13c — lifecycle (plan decisions 158, 159, 162, 165). Exit criteria of
 * plan phase 13c. IDs: C<n> = exit criterion n;
 * W2 and W3 repeat the shell sides of 2 and 3 in the Web Components shell. The unit side is
 * test/unit/core/{rules,workspace,audit,provisions}.test.ts (in `npm run check`).
 *
 * C1–C3 run on the dev server: the React shell at `/` and `<chlorofil-workspace>` at
 * test/e2e/fixtures/host/elements.html, with the fixture types of test/e2e/fixtures/lifecycle/types.ts
 * registered in the page through its own `@/core` (`fxlc-project`: an archive bin locked with its
 * subtree while closed; `fxlc-latch`: locked alone; `fxlc-hook`: counts its `onDelete`). Tool
 * calls go through the page's registry as `ui`, `assistant` or `iframe:<id>`. C4 runs the
 * backend variant built in development mode (test/e2e/out/builds/backend-dev) against the contract
 * fake at L4 (contract/fake/server.mjs, started on a free port): user a owns the workspace, user
 * b is a viewer; the vault type's `/secret` is an owner-only private path.
 */
async function lifecycleSuite() {
  const R = tagged("LC", (id) => /^(W|console)/.test(id));
  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const WC_PAGE = hostPage("wc");
  const FAKE = join(REPO, "contract", "fake", "server.mjs");
  const DIST = join(BUILDS, "backend-dev");
  const WS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c13";

  const log = [];

  /** In-page: the registry of either shell (`window.__fxlc.registry()`). */
  const PAGE_HELPERS = () => {
    const registry = () =>
      window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
    window.__fxlc = { registry };
  };

  /** A tool call as `caller`: `{ isError, code, cardId, text, data }`. */
  const call = (page, name, args = {}, caller = "ui") =>
    page.evaluate(
      async ([n, a, c]) => {
        const r = await window.__fxlc.registry().callTool(n, a, c);
        const s = r.structuredContent ?? null;
        return {
          isError: !!r.isError,
          code: r.isError ? (s?.code ?? null) : null,
          cardId: r.isError ? (s?.params?.cardId ?? null) : null,
          text: r.content[0]?.text ?? "",
          data: s,
        };
      },
      [name, args, caller],
    );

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

  /** The ids of `parentId`'s children as `workspace.card.list` lists them (live children). */
  const listed = async (page, parentId) =>
    ((await call(page, "workspace.card.list", { parentId })).data?.cards ?? []).map(
      (c) => c.meta.id,
    );

  /** Registers the fixture types in the page through its dev-server modules. */
  const registerFixtures = (page) =>
    page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      const { P13C_TYPES } = await import("/test/e2e/fixtures/lifecycle/types.ts");
      for (const def of P13C_TYPES) if (!core.getCardType(def.type)) core.registerCardType(def);
    });

  let pageN = 0;

  /**
   * A fresh context on `react` (`/`) or `wc` (elements.html) with empty storage and the fixtures,
   * the focus on the stage H1 as after a user's first action: a `ui` create while nothing has focus
   * reveals the new card a frame later (spec 05-shell §4.2), its title in edit mode when the tile
   * has rendered by then, and the click that later blurs that title commits its draft as a rename
   * the history checks would count.
   */
  async function openShell(kind) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(() => {
      if (window.name === "__fxlc_cleared__") return;
      localStorage.clear();
      window.name = "__fxlc_cleared__";
    });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${kind}${++pageN}] `);
    await page.goto(kind === "wc" ? `${BASE_URL}${WC_PAGE}` : BASE_URL, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__fxlc?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await page.locator("main[data-chlorofil-card] h1").first().focus();
    await registerFixtures(page);
    await frames(page, 2);
    return { context, page };
  }

  async function block(id, kind, body) {
    if (!want(id)) return;
    let c;
    try {
      c = await openShell(kind);
      await body(c);
    } catch (e) {
      R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  const tile = (page, id) => page.locator(`main article[data-chlorofil-card="${id}"]`).first();

  /** Opens the card menu of tile `id` on the stage; returns the menu locator. */
  async function tileMenu(page, id) {
    await tile(page, id).waitFor({ timeout: 4000 });
    await tile(page, id).locator(`[data-card-menu-button="${id}"]`).first().click();
    const menu = page.getByRole("menu").first();
    await menu.waitFor({ timeout: 3000 });
    return menu;
  }

  /** Clicks the Undo button of the newest toast that says `text`. */
  async function undoToast(page, text) {
    const toast = page.locator("[data-chlorofil-toast]").filter({ hasText: text }).last();
    await toast.waitFor({ timeout: 4000 });
    await toast.getByRole("button", { name: "Undo" }).click();
  }

  await block("C1", "react", async ({ page }) => {
    const P = await create(page, "root", "fxlc-project", { title: "Project" });
    const S = await create(page, P, "container", { title: "Section" });
    const C = await create(page, S, "container", { title: "Inside" });
    const O = await create(page, "root", "container", { title: "Outside" });
    const L = await create(page, "root", "fxlc-latch", { title: "Latch" });
    const LC = await create(page, L, "container", { title: "Latch child" });
    const closed = await call(page, "card.fxlc-project.close", { cardId: P });

    const refused = {};
    for (const caller of ["ui", "assistant"]) {
      refused[caller] = {
        rename: await call(page, "workspace.card.rename", { cardId: C, title: "X" }, caller),
        create: await call(page, "workspace.card.create", { parentId: S }, caller),
        moveIn: await call(page, "workspace.card.move", { cardId: O, newParentId: P }, caller),
        moveOut: await call(
          page,
          "workspace.card.move",
          { cardId: C, newParentId: "root" },
          caller,
        ),
        action: await call(page, "card.fxlc-project.close", { cardId: P }, caller),
      };
    }
    refused.ui.setData = await call(page, "workspace.card.setData", { cardId: C, data: { k: 1 } });
    refused.iframe = {
      action: await call(page, "card.fxlc-project.close", { cardId: P }, `iframe:${P}`),
    };
    const lockedBy = (r) => r.code === "locked" && r.cardId === P;
    const all = Object.values(refused).flatMap((byTool) => Object.values(byTool));
    const meta = (await get(page, C))?.meta;

    await focus(page, S);
    const menu = await tileMenu(page, C);
    const rename = menu.getByRole("menuitem", { name: "Rename" });
    const disabled = await rename.getAttribute("aria-disabled");
    await page.keyboard.press("Escape");

    await R.check(
      "C1a with the project closed (locked, lockSubtree), rename, setData, its actions, add and move in or out are refused `locked { cardId: project }` for ui, assistant and iframe callers; the descendant's meta says locked",
      () => ({
        ok: !closed.isError && all.length === 12 && all.every(lockedBy) && meta?.locked === true,
        detail: J({
          closed: closed.text,
          codes: Object.fromEntries(
            Object.entries(refused).map(([k, v]) => [
              k,
              Object.fromEntries(Object.entries(v).map(([t, r]) => [t, `${r.code}:${r.cardId}`])),
            ]),
          ),
          meta: meta?.locked,
          disabled,
        }),
      }),
    );
    await R.check("C1b the card menu shows Rename disabled on a card in a locked subtree", () => ({
      ok: disabled === "true",
      detail: J({ disabled }),
    }));

    const reopened = await call(page, "card.fxlc-project.reopen", { cardId: P }, `iframe:${P}`);
    const renamed = await call(page, "workspace.card.rename", { cardId: C, title: "Renamed" });
    await R.check(
      "C1c a whileLocked action (reopen, from the project's own frame) unlocks; then the rename runs",
      () => ({
        ok: !reopened.isError && !renamed.isError,
        detail: J({ reopened: reopened.text, renamed: renamed.text }),
      }),
    );

    await call(page, "workspace.card.setData", { cardId: L, data: { shut: true } });
    const childRename = await call(page, "workspace.card.rename", { cardId: LC, title: "Free" });
    const intoLatch = await call(page, "workspace.card.create", { parentId: L });
    const outOfLatch = await call(page, "workspace.card.move", { cardId: LC, newParentId: "root" });
    const unlatch = await call(page, "workspace.card.setData", { cardId: L, data: {} });
    await R.check(
      "C1d without lockSubtree only the card is locked: its child still renames, but add into it, a child leaving it and its own setData are refused `locked { cardId: latch }`",
      () => ({
        ok:
          !childRename.isError &&
          [intoLatch, outOfLatch, unlatch].every((r) => r.code === "locked" && r.cardId === L),
        detail: J({
          childRename: childRename.text,
          into: [intoLatch.code, intoLatch.cardId],
          out: [outOfLatch.code, outOfLatch.cardId],
          unlatch: [unlatch.code, unlatch.cardId],
        }),
      }),
    );
  });

  await block("C2", "react", async ({ page }) => {
    const P = await create(page, "root", "fxlc-project", { title: "Project" });
    const A = await create(page, P, "container", { title: "Archivable alpha" });
    const S = await create(page, P, "container", { title: "Section" });
    const H = await create(page, S, "fxlc-hook", { title: "Hooked" });
    const O = await create(page, "root", "container", { title: "Outer" });
    const X = await create(page, O, "container", { title: "Outer child" });
    const count = async () => (await get(page, P))?.summary?.facts?.count;
    const before = await count();

    const archived = await call(page, "workspace.card.archive", { cardId: A });
    const query = await call(page, "workspace.card.query", {});
    const queried = (query.data?.items ?? []).map((i) => i.meta.id);
    const search = await call(page, "workspace.search", { query: "Archivable" });
    const found = J(search.data);
    const after = await count();
    await focus(page, P);
    const item = page.locator(`[data-fxlc-bin="${P}"] [data-fxlc-item="${A}"]`);
    const shown = await item.waitFor({ timeout: 4000 }).then(
      () => true,
      () => false,
    );
    const purgeAt = shown ? await item.getAttribute("data-purge-at") : null;
    await call(page, "workspace.card.archive", { cardId: H });
    const hookRuns = await page.evaluate(() => (window.__fxlcDeleted ?? []).length);
    await R.check(
      "C2a workspace.card.archive puts a card under the project into its archive: out of query, search and the project's rollup, listed in ctx.bin with no purge date, no onDelete",
      () => ({
        ok:
          !archived.isError &&
          archived.data?.parentId === P &&
          !queried.includes(A) &&
          queried.includes(S) &&
          !found.includes(A) &&
          before === 2 &&
          after === 1 &&
          shown &&
          purgeAt === "" &&
          hookRuns === 0,
        detail: J({
          archived: archived.data ?? archived.text,
          inQuery: queried.includes(A),
          inSearch: found.includes(A),
          before,
          after,
          shown,
          purgeAt,
          hookRuns,
        }),
      }),
    );

    const restored = await call(page, "workspace.card.restore", { cardId: A });
    const order = await listed(page, P);
    await R.check("C2b restore returns the archived card to its origin and index", () => ({
      ok: !restored.isError && order[0] === A && order.includes(S),
      detail: J({ restored: restored.data ?? restored.text, order }),
    }));

    await call(page, "workspace.card.archive", { cardId: A });
    const moved = await call(page, "workspace.card.move", { cardId: P, newParentId: O });
    const path = ((await get(page, A))?.path ?? []).map((p) => p.id);
    const stillBinned = (await call(page, "workspace.card.rename", { cardId: A, title: "Z" })).code;
    const none = await call(page, "workspace.card.archive", { cardId: X });
    await R.check(
      "C2c moving the archive owner moves its archive (the item keeps the owner as parent and stays archived); with no archive owner above the card the archive is refused noArchive",
      () => ({
        ok:
          !moved.isError &&
          path.includes(O) &&
          path.at(-1) === P &&
          stillBinned === "alreadyArchived" &&
          none.code === "noArchive",
        detail: J({ moved: moved.text, path, stillBinned, none: none.code }),
      }),
    );

    const removed = await call(page, "workspace.card.delete", { cardId: H });
    const hooks = await page.evaluate(() => window.__fxlcDeleted ?? []);
    await R.check("C2d Delete permanently of an archive item runs its type's onDelete", () => ({
      ok: !removed.isError && hooks.includes(H),
      detail: J({ removed: removed.text, hooks }),
    }));
  });

  /** The shell side of criterion 2: Archive in the card menu, toast with Undo. */
  async function archiveMenuCheck(id, page) {
    const P = await create(page, "root", "fxlc-project", { title: "Project" });
    const S = await create(page, P, "container", { title: "Section" });
    const B = await create(page, S, "container", { title: "Bravo" });
    const O = await create(page, "root", "container", { title: "Free" });
    await focus(page, "root");
    const free = await tileMenu(page, O);
    const offered = (await free.getByRole("menuitem", { name: "Archive" }).count()) > 0;
    await page.keyboard.press("Escape");
    await focus(page, S);
    const menu = await tileMenu(page, B);
    await menu.getByRole("menuitem", { name: "Archive" }).click();
    const gone = await until(async () => !(await listed(page, S)).includes(B));
    await undoToast(page, "Archived Bravo");
    const back = await until(async () => (await listed(page, S)).includes(B));
    await R.check(
      `${id} the card menu offers Archive only under an archive owner; it archives with a toast "Archived …" whose Undo brings the card back`,
      () => ({ ok: !offered && !!gone && !!back, detail: J({ offered, gone, back }) }),
    );
  }

  await block("C2e", "react", async ({ page }) => archiveMenuCheck("C2e", page));
  await block("W2", "wc", async ({ page }) => archiveMenuCheck("W2", page));

  /* ================================================================== C3 history */

  /** Criterion 3 in either shell: History lists who, when and what; Restore, then Undo. */
  async function historyCheck(id, page) {
    const N = await create(page, "root", "container", { title: "One" });
    await call(page, "workspace.card.rename", { cardId: N, title: "Two" });
    await call(page, "workspace.card.rename", { cardId: N, title: "Three" }, "assistant");
    const K = await create(page, N, "container", { title: "Kid" });
    const own = (await call(page, "workspace.card.history", { cardId: N })).data?.entries ?? [];
    const sub =
      (await call(page, "workspace.card.history", { cardId: N, subtree: true })).data?.entries ??
      [];
    await R.check(
      `${id}a workspace.card.history lists the card's changes newest first with who, when, tool, caller and fields; with subtree the child's creation too`,
      () => ({
        ok:
          J(own.map((e) => e.tool)) ===
            J(["workspace.card.rename", "workspace.card.rename", "workspace.card.create"]) &&
          own[0]?.caller === "assistant" &&
          typeof own[0]?.by === "string" &&
          !Number.isNaN(Date.parse(own[0]?.at ?? "")) &&
          J(own[0]?.changes) === J([{ cardId: N, fields: ["title"] }]) &&
          sub.length === 4 &&
          sub[0]?.changes?.[0]?.cardId === K,
        detail: J({ own: own.map((e) => [e.tool, e.caller, e.by]), sub: sub.length }),
      }),
    );

    await focus(page, "root");
    const menu = await tileMenu(page, N);
    await menu.getByRole("menuitem", { name: "History" }).click();
    const rows = page.locator("[data-history-entry]");
    await until(async () => (await rows.count()) === 3, 4000);
    const listedRows = await rows.count();
    const text = (await rows.allInnerTexts()).join(" | ");
    await page.locator("[data-history-subtree]").first().check();
    const withKids = await until(async () => (await rows.count()) === 4, 4000);
    await page.locator("[data-history-subtree]").first().uncheck();
    await until(async () => (await rows.count()) === 3, 4000);
    await rows.nth(1).locator("[data-history-restore]").click();
    const restored = await until(async () => (await get(page, N))?.meta?.title === "Two");
    await page.keyboard.press("Escape");
    await frames(page, 2);
    await undoToast(page, "Restored an earlier version of Two");
    const undone = await until(async () => (await get(page, N))?.meta?.title === "Three");
    const latest = (await call(page, "workspace.card.history", { cardId: N })).data?.entries ?? [];
    await R.check(
      `${id}b "History" in the card menu opens the dialog (who, when, what), the subtree switch adds the child's entry; restoring a version writes a new one that the toast's Undo reverts`,
      () => ({
        ok:
          listedRows === 3 &&
          /Rename/.test(text) &&
          !!withKids &&
          !!restored &&
          !!undone &&
          latest.some((e) => e.tool === "workspace.card.history.restore"),
        detail: J({ listedRows, text: text.slice(0, 200), withKids, restored, undone }),
      }),
    );
  }

  await block("C3", "react", async ({ page }) => historyCheck("C3", page));
  await block("W3", "wc", async ({ page }) => historyCheck("W3", page));

  let fake = null;
  let fakeLog = [];
  let fakeUrl = "";

  function startFake(levels) {
    fakeLog = [];
    return new Promise((resolve, reject) => {
      freePort().then((port) => {
        fakeUrl = `http://127.0.0.1:${port}`;
        const child = spawn(process.execPath, [FAKE, "--port", String(port), "--levels", levels]);
        const timer = setTimeout(() => reject(new Error("fake did not start")), 10000);
        child.stdout.on("data", (chunk) => {
          for (const line of String(chunk).split("\n").filter(Boolean)) {
            fakeLog.push(line);
            if (process.env.DEBUG) console.log(`fake: ${line}`);
            if (line.startsWith("listening")) {
              clearTimeout(timer);
              resolve();
            }
          }
        });
        child.stderr.on("data", (chunk) => fakeLog.push(`stderr: ${chunk}`));
        fake = child;
      }, reject);
    });
  }

  function stopFake() {
    return new Promise((resolve) => {
      if (!fake || fake.exitCode !== null) return resolve();
      fake.once("exit", () => resolve());
      fake.kill("SIGTERM");
      fake = null;
    });
  }

  const api = (method, path, user = "a", body, headers = {}) =>
    fetch(`${fakeUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer user:${user}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });

  const VAULT = "00000000-0000-4000-8000-00000013c001";
  const SECRET_PATHS = [{ path: "/secret", level: "owner" }];

  /**
   * The vault type, registered in the page: `{ secret?, n }`, `/secret` owner-only; its summary
   * says whether it saw the secret.
   */
  const registerVault = (page) =>
    page.evaluate((paths) => {
      const api = window.__chlorofil;
      if (api.getCardType?.("fxlc-vault")) return;
      const view = {
        mount: (el, ctx) => {
          el.textContent = ctx.summary?.text ?? "";
          return {
            update: (next) => {
              el.textContent = next.summary?.text ?? "";
            },
            unmount: () => {
              el.textContent = "";
            },
          };
        },
      };
      api.registerCardType({
        type: "fxlc-vault",
        label: "Vault",
        icon: { name: "lock" },
        defaultData: () => ({ n: 0 }),
        isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
        acceptsChildren: false,
        privatePaths: paths,
        summarize: (data) => ({
          text: `n ${data.n}`,
          facts: { n: data.n ?? null, sawSecret: data.secret !== undefined },
        }),
        views: { thumbnail: view, full: view },
      });
    }, SECRET_PATHS);

  /** A profile on the backend-dev build as `user`, with the vault type registered. */
  async function profile(app, user) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[${user}${++pageN}] `);
    const url = `${app.url}?backend=${encodeURIComponent(fakeUrl)}&ws=${WS}&poll=1&token=user:${user}`;
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    await page.locator("main").waitFor({ timeout: 10000 });
    await registerVault(page);
    return { context, page };
  }

  if (want("C4")) {
    let app = null;
    try {
      app = await serveBuild(DIST);
      await stopFake();
      await startFake("L0,L1,L2,L3,L4");
      const seeded = await api(
        "PUT",
        `/workspaces/${WS}/document`,
        "a",
        {
          tree: {
            id: "root",
            title: "Workspace",
            type: "container",
            data: {},
            autoTitle: false,
            capabilities: { canDelete: false, canResize: false, canMove: false },
            children: [
              {
                id: VAULT,
                title: "Vault",
                type: "fxlc-vault",
                data: { secret: "s3", n: 2 },
                autoTitle: false,
                capabilities: {},
                children: [],
              },
            ],
          },
        },
        { "If-None-Match": "*" },
      );
      if (seeded.status !== 201) throw new Error(`seeding the fake: ${seeded.status}`);
      const A = await profile(app, "a");
      await until(() => fakeLog.some((l) => /^PUT \/workspaces\/[^/]+\/schemas 200/.test(l)), 8000);
      const schemas = await api("GET", `/workspaces/${WS}/schemas`);
      const info = await schemas.json();
      const published = await api(
        "PUT",
        `/workspaces/${WS}/schemas`,
        "a",
        {
          types: {
            ...info.types,
            "fxlc-vault": { acceptsChildren: false, privatePaths: SECRET_PATHS },
          },
        },
        { "If-Match": schemas.headers.get("ETag") ?? "" },
      );
      const grant = await api("POST", `/workspaces/${WS}/cards/root/grants`, "a", {
        principal: { kind: "user", id: "b" },
        role: "viewer",
      });
      const rest = async (user) =>
        (await (await api("GET", `/workspaces/${WS}/cards/${VAULT}`, user)).json()).records?.[0]
          ?.data;
      const restA = await rest("a");
      const restB = await rest("b");
      const B = await profile(app, "b");
      const seenB = await until(
        async () => {
          const card = await get(B.page, VAULT);
          return card?.summary?.facts ? card : null;
        },
        10000,
        250,
      );
      const seenA = await until(
        async () => {
          const card = await get(A.page, VAULT);
          return card?.summary?.facts ? card : null;
        },
        10000,
        250,
      );
      await R.check(
        "C4 at L4 (fake) a viewer receives the vault's data without its owner-only private path (REST and its client), the owner with it; the card's summary and facts are the same for viewer and owner",
        () => ({
          ok:
            published.ok &&
            grant.ok &&
            restA?.secret === "s3" &&
            restB !== undefined &&
            !("secret" in restB) &&
            seenA?.data?.secret === "s3" &&
            !!seenB &&
            !("secret" in (seenB.data ?? {})) &&
            J(seenA?.summary) === J(seenB?.summary) &&
            seenB?.summary?.facts?.sawSecret === false,
          detail: J({
            published: published.status,
            grant: grant.status,
            restA,
            restB,
            dataA: seenA?.data,
            dataB: seenB?.data,
            summaryA: seenA?.summary,
            summaryB: seenB?.summary,
          }),
        }),
      );
      await A.context.close();
      await B.context.close();
    } catch (e) {
      R.record("C4 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await stopFake();
      app?.close();
    }
  }

  consoleCheck(
    R,
    log.filter(
      (l) =>
        !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12)/.test(
          l.text,
        ),
    ),
  );
  if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
}

/**
 * Runs one source suite; a throw that escapes it fails `<name> setup/flow` and the next one runs.
 */
async function run(name, suite) {
  try {
    await suite();
  } catch (e) {
    REPORT.record(`${name} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  }
}

await run("LC", lifecycleSuite);
await browser.close();
REPORT.finish();
