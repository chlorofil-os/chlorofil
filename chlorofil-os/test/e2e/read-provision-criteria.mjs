/**
 * Phase 12 — read provision and query views (plan decisions 112, 137–142). Exit criteria of
 * plan phase 12. IDs:
 * C<n> = exit criterion n. C1 is the unit suite (test/unit/core/query.test.ts, in `npm run check`);
 * C8 is `npm run check` and the other suites.
 *
 * C2–C5 run on the dev server's app (`window.__chlorofil.registry`, `registerCardType`): a
 * "Filtered view" card (built-in `query`) over notes and dev probes, in-page reader types whose
 * views hand their `ctx` to the page (`window.__ctxr`), and `workspace.card.query` per caller.
 * C6 drives `<chlorofil-workspace>` on test/e2e/fixtures/host/elements.html. (C3b and C4c cover a
 * fact filter and a live watch.)
 * Usage: npm run test:e2e -- read-provision-criteria   (env: ONLY=C2,C3,..., DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  waitStage,
  J,
  sleep,
  untilWith,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("read-provision-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const DEMO = hostPage("wc");
const SECRET = "ctxr-secret-7f3a";

const log = [];
const browser = await launch();

/* ------------------------------------------------------------------ helpers */

const until = untilWith({ timeout: 3000, step: 25, swallow: false });

let pageN = 0;

/** A fresh context on `path` (relative to BASE_URL) with empty storage; waits for the stage. */
async function open(path = "") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__ctxr_cleared__") return;
    localStorage.clear();
    window.name = "__ctxr_cleared__";
  });
  const page = await context.newPage();
  captureConsole(page, log, `[c${++pageN}] `);
  await page.goto(new URL(path, BASE_URL).href, { waitUntil: "load" });
  await settleStage(page);
  return { context, page };
}

async function block(id, path, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await open(path);
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

/** The registry of the app (`window.__chlorofil`) or of the Web Components shell. */
const REGISTRY = {
  app: "window.__chlorofil.registry",
  wc: 'document.querySelector("chlorofil-workspace").commands',
};

const call = (page, name, args = {}, caller = "ui", where = REGISTRY.app) =>
  page.evaluate(
    async ([n, a, c, w]) => {
      const registry = (0, eval)(w);
      const r = await registry.callTool(n, a, c);
      return {
        isError: !!r.isError,
        text: r.content[0]?.text ?? "",
        code: r.structuredContent?.code ?? null,
        structured: r.structuredContent ?? null,
      };
    },
    [name, args, caller, where],
  );

/** Creates a card; returns its id. */
async function create(page, parentId, type, extra = {}, where = REGISTRY.app) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra }, "ui", where);
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.structured.id;
}

/** Deletes a card: into the trash when the workspace has one, else for good. */
async function remove(page, id) {
  const trashed = await call(page, "workspace.card.trash", { cardId: id });
  if (trashed.isError) await call(page, "workspace.card.delete", { cardId: id });
}

async function focus(page, id, where = REGISTRY.app) {
  await call(page, "workspace.nav.focus", { cardId: id }, "ui", where);
  await waitStage(page, id);
  await frames(page, 2);
}

/** Ids of the rows a query view lists, in order. */
const rows = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("main [data-query-item]")].map((e) =>
      e.getAttribute("data-query-item"),
    ),
  );

/** The same inside the Web Components shell (open shadow roots). */
const wcRows = (page) => page.locator("main [data-query-item]").evaluateAll((els) => els.length);

/**
 * The tree C2–C5 use: containers A (notes A1, A2; probe P1) and B (note B1; probe P2), and a
 * filtered view F under the root listing notes.
 */
async function tree(page) {
  const A = await create(page, "root", "container", { title: "Alpha" });
  const B = await create(page, "root", "container", { title: "Beta" });
  const A1 = await create(page, A, "note", { title: "Note A1", data: { text: "one" } });
  const A2 = await create(page, A, "note", { title: "Note A2", data: { text: "two" } });
  const P1 = await create(page, A, "dev-probe", { title: "Probe 1" });
  const B1 = await create(page, B, "note", { title: "Note B1", data: { text: "three" } });
  const P2 = await create(page, B, "dev-probe", { title: "Probe 2" });
  const F = await create(page, "root", "query", {
    title: "All notes",
    data: { types: ["note"], where: [] },
  });
  return { A, B, A1, A2, P1, B1, P2, F };
}

await block("C2", "", async ({ page }) => {
  const t = await tree(page);
  await focus(page, t.F);
  const first = await until(async () => {
    const r = await rows(page);
    return r.length === 3 ? r : null;
  });
  await R.check(
    "C2a a Filtered view under the root lists the notes of its parent's subtree in outline order (A1, A2, B1), itself not among them",
    () => ({ ok: J(first) === J([t.A1, t.A2, t.B1]), detail: J(first) }),
  );
  const B2 = await create(page, t.B, "note", { title: "Note B2" });
  const added = await until(async () => (await rows(page)).includes(B2));
  await call(page, "workspace.card.rename", { cardId: t.A1, title: "Renamed A1" });
  const renamed = await until(() =>
    page
      .locator(`main [data-query-item="${t.A1}"]`)
      .innerText()
      .then((s) => s.includes("Renamed A1")),
  );
  await remove(page, t.A2);
  const gone = await until(async () => !(await rows(page)).includes(t.A2));
  await R.check(
    "C2b live without reload: a note added elsewhere appears, a rename shows, a deleted note leaves the list",
    () => ({ ok: !!added && !!renamed && !!gone, detail: J({ added, renamed, gone }) }),
  );
  await page.locator(`main [data-query-item="${t.B1}"] button`).first().click();
  const shown = await waitStage(page, t.B1);
  await R.check("C2c a row's title opens its card at its home location", () => ({
    ok: shown === t.B1,
    detail: J({ shown }),
  }));
  const data = (await call(page, "workspace.card.get", { cardId: t.F })).structured;
  await R.check(
    "C2d the view's summary names its filters and has no facts (its parents do not count matches)",
    () => ({
      ok: data.summary.text === "note" && data.summary.facts === undefined,
      detail: J(data.summary),
    }),
  );
});

await block("C3", "", async ({ page }) => {
  const t = await tree(page);
  const F2 = await create(page, "root", "query", { title: "Probes" });
  await focus(page, F2);
  const all = await until(async () => {
    const r = await rows(page);
    return r.length >= 7 ? r : null;
  });
  await page.getByRole("checkbox", { name: "Probe", exact: true }).check();
  await sleep(1100);
  const probes = await until(async () => {
    const r = await rows(page);
    return J(r) === J([t.P1, t.P2]) ? r : null;
  });
  const types = (await call(page, "workspace.card.get", { cardId: F2 })).structured.data.types;
  await R.check(
    "C3a default data lists every card beside it; ticking a type saves it (setData) and narrows the list",
    () => ({
      ok: !!all && J(types) === J(["dev-probe"]) && !!probes,
      detail: J({ all: all?.length, types, probes }),
    }),
  );
  await page.getByLabel("Fact", { exact: true }).fill("probe.count");
  await page.getByLabel("Comparison").selectOption("gt");
  await page.getByLabel("Value", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Add filter" }).click();
  const none = await until(async () => (await rows(page)).length === 0);
  await call(page, "card.dev-probe.increment", { cardId: t.P2, by: 2 });
  const one = await until(async () => J(await rows(page)) === J([t.P2]));
  const chip = await page.locator("main [data-query-filter]").allInnerTexts();
  await R.check(
    'C3b a fact filter "probe.count > 0" leaves no probe; incrementing Probe 2 lists it at once',
    () => ({ ok: !!none && !!one && chip.join().includes("probe.count > 0"), detail: J(chip) }),
  );
  await call(page, "workspace.undo");
  await call(page, "workspace.undo");
  const back = await until(async () => (await rows(page)).length === 2);
  await R.check(
    "C3c the filter is its own undo step (setData coalesces only within 1 s): two undos (increment, filter) list both probes again",
    () => ({ ok: !!back, detail: J(back) }),
  );
});

/* ================================================================== C4 ctx.read / query / watch */

/** In-page reader types: their views hand `ctx` to `window.__ctxr`, keyed by card id. */
function registerReaders(page) {
  return page.evaluate((secret) => {
    window.__ctxr = {};
    const view = {
      mount: (el, ctx) => {
        window.__ctxr[ctx.id] = ctx;
        el.textContent = ctx.meta.title;
        return {
          update: (next) => {
            window.__ctxr[next.id] = next;
          },
          unmount: () => undefined,
        };
      },
    };
    const base = {
      icon: { name: "file-text" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null,
      summarize: () => ({}),
      views: { thumbnail: view, full: view },
    };
    window.__chlorofil.registerCardType({
      ...base,
      type: "ctxr-reader",
      label: "Reader",
      acceptsChildren: "any",
    });
    window.__chlorofil.registerCardType({
      ...base,
      type: "ctxr-board",
      label: "Board",
      acceptsChildren: false,
      readScope: "parent",
    });
    window.__chlorofil.registerCardType({
      ...base,
      type: "ctxr-secret",
      label: "Secret",
      acceptsChildren: false,
      defaultData: () => ({ secret, n: 1 }),
      summarize: (d) => ({ text: "Secret card", facts: { "ctxr.n": d.n } }),
    });
  }, SECRET);
}

await block("C4", "", async ({ page }) => {
  const t = await tree(page);
  await registerReaders(page);
  const reader = await create(page, t.A, "ctxr-reader", { title: "Reader" });
  const inner = await create(page, reader, "ctxr-secret", { title: "Inner secret" });
  const board = await create(page, t.B, "ctxr-board", { title: "Board" });
  const outer = await create(page, t.B, "ctxr-secret", { title: "Outer secret" });
  await focus(page, reader);
  const r = await until(() =>
    page.evaluate(
      ([reader, inner, outer, a1]) => {
        const ctx = window.__ctxr[reader];
        if (!ctx) return null;
        const own = ctx.read(inner);
        const query = ctx.query({});
        return {
          size: ctx.size,
          ownKeys: Object.keys(own).sort(),
          ownFacts: own.summary?.facts ?? null,
          outside: ctx.read(outer).code,
          sibling: ctx.read(a1).code,
          ids: query.items?.map((i) => i.meta.id) ?? query.code,
          bad: ctx.query({ types: "note" }).code,
        };
      },
      [reader, inner, outer, t.A1],
    ),
  );
  const leaked = await page.evaluate(
    ([reader, inner, secret]) =>
      JSON.stringify([window.__ctxr[reader].read(inner), window.__ctxr[reader].query({})]).includes(
        secret,
      ),
    [reader, inner, SECRET],
  );
  await R.check(
    "C4a a card's ctx reads its own subtree: meta, summary (facts) and location of a child, never data; a card outside is outsideScope (a sibling too); a malformed query is invalidArguments",
    () => ({
      ok:
        r?.size === "full" &&
        J(r.ownKeys) === J(["location", "meta", "summary"]) &&
        J(r.ownFacts) === J({ "ctxr.n": 1 }) &&
        r.outside === "outsideScope" &&
        r.sibling === "outsideScope" &&
        J(r.ids) === J([inner]) &&
        r.bad === "invalidArguments" &&
        !leaked,
      detail: J({ ...r, leaked }),
    }),
  );
  await focus(page, t.B);
  const b = await until(() =>
    page.evaluate(
      ([board, outer, b1]) => {
        const ctx = window.__ctxr[board];
        if (!ctx) return null;
        const q = ctx.query({ types: ["ctxr-secret", "note"] });
        return { size: ctx.size, ids: q.items.map((i) => i.meta.id), total: q.total };
      },
      [board, outer, t.B1],
    ),
  );
  await R.check(
    'C4b readScope "parent": a board tile in Beta reads Beta\'s subtree (its siblings), not itself',
    () => ({
      ok: b?.size === "thumbnail" && J(b.ids) === J([t.B1, outer]) && b.total === 2,
      detail: J(b),
    }),
  );
  await page.evaluate(
    ([board]) => {
      window.__ctxrSeen = [];
      window.__ctxrStop = window.__ctxr[board].watch(
        { types: ["dev-probe"], where: [{ fact: "probe.count", op: "gt", value: 0 }] },
        (result) => window.__ctxrSeen.push(result.items?.map((i) => i.meta.id) ?? result.code),
      );
    },
    [board],
  );
  await call(page, "ui.theme.set", { mode: "dark" });
  await call(page, "workspace.card.rename", { cardId: t.B1, title: "Quiet rename" });
  await sleep(200);
  const quiet = await page.evaluate(() => window.__ctxrSeen.length);
  await call(page, "card.dev-probe.increment", { cardId: t.P2, by: 1 });
  const seen = await until(() =>
    page.evaluate(() => (window.__ctxrSeen.length > 0 ? window.__ctxrSeen : null)),
  );
  await page.evaluate(() => window.__ctxrStop());
  await call(page, "card.dev-probe.increment", { cardId: t.P2, by: 1 });
  await sleep(200);
  const after = await page.evaluate(() => window.__ctxrSeen.length);
  await R.check(
    "C4c watch: no call for a theme change or a rename outside the result; one with the new result when Probe 2 starts to match; none after unsubscribe",
    () => ({
      ok: quiet === 0 && J(seen) === J([[t.P2]]) && after === 1,
      detail: J({ quiet, seen, after }),
    }),
  );
  await focus(page, "root");
  const unmounted = await page.evaluate(
    ([board]) => window.__ctxr[board].query({}).code ?? "result",
    [board],
  );
  await R.check("C4d after unmount ctx.query returns the refusal unmounted", () => ({
    ok: unmounted === "unmounted",
    detail: J(unmounted),
  }));
});

await block("C5", "", async ({ page }) => {
  const t = await tree(page);
  const lists = await page.evaluate(() => {
    const r = window.__chlorofil.registry;
    const has = (caller) => r.listTools(caller).some((x) => x.name === "workspace.card.query");
    return {
      ui: has("ui"),
      assistant: has("assistant"),
      external: has("external"),
      card: has("card:root"),
      iframe: has("iframe:root"),
    };
  });
  await R.check(
    "C5a workspace.card.query is listed for ui, assistant and external, not for card: or iframe: callers (decision 142)",
    () => ({
      ok: lists.ui && lists.assistant && lists.external && !lists.card && !lists.iframe,
      detail: J(lists),
    }),
  );
  await focus(page, t.A);
  const mine = await call(page, "workspace.card.query", { types: ["note"] }, "assistant");
  const outside = await call(page, "workspace.card.query", { cardId: t.B }, "assistant");
  const all = await call(page, "workspace.card.query", { types: ["note"] }, "ui");
  const noData = !J(all.structured).includes('"data"');
  await R.check(
    "C5b the assistant queries its scope only (focus Alpha: A1, A2), a cardId outside is outsideScope; ui sees every note; no item carries data",
    () => ({
      ok:
        J(mine.structured?.items.map((i) => i.meta.id)) === J([t.A1, t.A2]) &&
        outside.code === "outsideScope" &&
        all.structured?.total === 3 &&
        noData,
      detail: J({
        mine: mine.structured?.total,
        outside: outside.code,
        all: all.structured?.total,
      }),
    }),
  );
});

await block("C6", DEMO, async ({ page }) => {
  await page.waitForFunction(
    () => !!document.querySelector("chlorofil-workspace")?.commands,
    null,
    {
      timeout: 10000,
    },
  );
  const ws = REGISTRY.wc;
  const A = await create(page, "root", "container", { title: "Alpha" }, ws);
  await create(page, A, "note", { title: "WC note 1" }, ws);
  const F = await create(page, "root", "query", { data: { types: ["note"], where: [] } }, ws);
  await call(page, "workspace.nav.focus", { cardId: F }, "ui", ws);
  const one = await until(async () => (await wcRows(page)) >= 1, 5000);
  await create(page, A, "note", { title: "WC note 2" }, ws);
  const two = await until(async () => (await wcRows(page)) === 2, 5000);
  await R.check(
    "C6 <chlorofil-workspace>: a Filtered view lists the notes and follows a new one live",
    () => ({ ok: !!one && !!two, detail: J({ one, two }) }),
  );
});

if (want("C2") || want("C3") || want("C4") || want("C5") || want("C6")) {
  consoleCheck(R, log);
}
await browser.close();
R.finish();
