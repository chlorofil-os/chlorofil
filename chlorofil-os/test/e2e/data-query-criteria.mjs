/**
 * Phase 13a — data and query (plan decisions 148–153, 160, 163). Exit criteria of
 * plan phase 13a. IDs: C<n> =
 * exit criterion n (C2c: a query table with more than 3 columns). The unit side is test/unit/core/{query,refs,functions,rollups,workspace}.test.ts
 * (in `npm run check`).
 *
 * C1–C8 (local parts) run on the dev server's app: in-page fixture types registered through
 * `window.__chlorofil.registerCardType` (views hand their `ctx` to `window.__fxdq`, keyed by card
 * id) and functions through `registerFunction`; tool calls through `window.__chlorofil.registry`.
 * C1's L2 round trip and C6's L4 reads run on the backend variant built in development mode
 * (test/e2e/out/builds/backend-dev) against the contract fake (contract/fake/server.mjs), started on a
 * free port by the suite: two profiles (`user:a`, `user:b`).
 * Usage: npm run test:e2e -- data-query-criteria   (env: ONLY=C1,C2,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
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
  waitStage,
  J,
  sleep,
  until,
  registryCall,
  freePort,
  serveBuild,
} from "./lib.mjs";

const R = createReporter("data-query-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const FAKE = join(REPO, "contract", "fake", "server.mjs");
const DIST = join(BUILDS, "backend-dev");
const WS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";

const log = [];
const browser = await launch();

/* ------------------------------------------------------------------ helpers */

const call = registryCall();

/** Creates a card; returns its id. */
async function create(page, parentId, type, extra = {}) {
  const r = await call(page, "workspace.card.create", { parentId, type, ...extra });
  if (r.isError) throw new Error(`create ${type}: ${r.text}`);
  return r.data.id;
}

/** `workspace.card.get` of `id`: `{ meta, summary, data }`. */
const get = async (page, id) => (await call(page, "workspace.card.get", { cardId: id })).data;

async function focus(page, id) {
  await call(page, "workspace.nav.focus", { cardId: id });
  await waitStage(page, id);
  await frames(page, 2);
}

/**
 * The fixture types and functions, registered in the page (again after every load):
 * - `fxdq-facts`: publishes its data's `s`, `b`, `o`, `r`, `n`, `due` as facts `f.*`, `label` as
 *   text;
 * - `fxdq-mirror` (`reads: ["refs"]`): "sees <text>" of the card its `target` references;
 * - `fxdq-project` (holds anything) and `fxdq-scoped` (`readScope: { ancestor: "fxdq-project" }`);
 * - `fxdq-reader` (`readScope: "parent"`);
 * - `fxdq-timer`: "early" with `wakeAt` = `data.at` before it, "late" after; no `onWake`;
 * - `fxdq-alarm`: the same, with `onWake: "ring"` counting `rings`;
 * - `fxdq-calc` (`functions: { deny: ["secret"] }`): facts `calc.v`, `calc.w` from its data;
 * - functions `plus` ({ a, b } → a + b) and `secret` (→ "leaked").
 * Views write `ctx` to `window.__fxdq[id]` and the summary text into `[data-fxdq="<id>"]`.
 */
function registerFixtures(page) {
  return page.evaluate(() => {
    const api = window.__chlorofil;
    if (window.__fxdq) return;
    window.__fxdq = {};
    const view = {
      mount: (el, ctx) => {
        window.__fxdq[ctx.id] = ctx;
        const p = document.createElement("p");
        p.setAttribute("data-fxdq", ctx.id);
        p.textContent = ctx.summary?.text ?? ctx.meta.title;
        el.append(p);
        return {
          update: (next) => {
            window.__fxdq[next.id] = next;
            p.textContent = next.summary?.text ?? next.meta.title;
          },
          unmount: () => p.remove(),
        };
      },
    };
    const obj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
    const base = (type, more) => ({
      type,
      label: type,
      icon: { name: "box" },
      defaultData: () => ({}),
      isValid: obj,
      acceptsChildren: false,
      summarize: () => ({}),
      views: { thumbnail: view, full: view },
      ...more,
    });
    const pick = (data, keys) =>
      Object.fromEntries(keys.filter((k) => k in data).map((k) => [`f.${k}`, data[k]]));
    const timer = (data, _children, env) =>
      Date.parse(env.now) < Date.parse(String(data.at))
        ? { text: `early ${data.rings ?? 0}`, wakeAt: String(data.at) }
        : { text: `late ${data.rings ?? 0}` };
    const defs = [
      base("fxdq-facts", {
        summarize: (data) => ({
          text: String(data.label ?? ""),
          facts: pick(data, ["s", "b", "o", "r", "n", "due"]),
        }),
      }),
      base("fxdq-mirror", {
        reads: ["refs"],
        summarize: (data, _children, env) => {
          const read = env.refs?.get(data.target?.ref ?? "");
          return {
            text: read?.state === "ok" ? `sees ${read.card.summary.text}` : (read?.state ?? "none"),
          };
        },
      }),
      base("fxdq-project", { acceptsChildren: "any" }),
      base("fxdq-scoped", { readScope: { ancestor: "fxdq-project" } }),
      base("fxdq-reader", { readScope: "parent" }),
      base("fxdq-timer", { summarize: timer }),
      base("fxdq-alarm", {
        summarize: timer,
        onWake: "ring",
        actions: {
          ring: {
            title: "Ring",
            description: "Counts a wake.",
            inputSchema: {
              type: "object",
              properties: { now: { type: "string" } },
              additionalProperties: false,
            },
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
            run: (data, args) => ({
              data: { ...data, rings: (data.rings ?? 0) + 1, rangAt: args.now ?? null },
              result: null,
            }),
          },
        },
      }),
      base("fxdq-calc", {
        functions: { deny: ["secret"] },
        summarize: (data) => ({ facts: { "calc.v": data.v ?? null, "calc.w": data.w ?? null } }),
      }),
    ];
    for (const def of defs) api.registerCardType(def);
    api.registerFunction({
      name: "plus",
      description: "a + b",
      argsSchema: {
        type: "object",
        properties: { a: { type: "number" }, b: { type: "number" } },
        required: ["a", "b"],
      },
      run: (args) => args.a + args.b,
    });
    api.registerFunction({
      name: "secret",
      description: "Denied for fxdq-calc.",
      argsSchema: { type: "object" },
      run: () => "leaked",
    });
  });
}

let pageN = 0;

/** A fresh context on the dev server's app with empty storage and the fixtures registered. */
async function openLocal() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__fxdq_cleared__") return;
    localStorage.clear();
    window.name = "__fxdq_cleared__";
  });
  const page = await context.newPage();
  captureConsole(page, log, `[l${++pageN}] `);
  await page.goto(BASE_URL, { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
  await registerFixtures(page);
  return { context, page };
}

async function block(id, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await openLocal();
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

/** A ctx member call on card `id`'s mounted view (`window.__fxdq`). */
const onCtx = (page, id, fn, arg) =>
  page.evaluate(
    ([cardId, source, a]) => {
      const ctx = window.__fxdq?.[cardId];
      if (!ctx) return { none: true };
      return new Function("ctx", "a", `return (${source})(ctx, a);`)(ctx, a);
    },
    [id, fn.toString(), arg],
  );

/* ================================================================== C1 facts of any JSON */

const FACTS = { s: "x", b: true, o: { k: [1, "two"] }, n: 3 };

await block("C1", async ({ page }) => {
  const P = await create(page, "root", "container", { title: "Holder" });
  const F = await create(page, P, "fxdq-facts", {
    title: "F",
    data: { ...FACTS, r: { ref: P }, label: "f" },
  });
  await create(page, P, "fxdq-facts", { title: "G", data: { s: "y", n: 4 } });
  const expected = {
    "f.s": "x",
    "f.b": true,
    "f.o": { k: [1, "two"] },
    "f.r": { ref: P },
    "f.n": 3,
  };
  const facts = async (p) => (await get(p, F))?.summary?.facts;
  const before = await facts(page);
  const rollup = (await get(page, P))?.summary?.facts;
  await R.check(
    "C1a a summary with string, boolean, object and { ref } facts; the parent container sums only the numeric facts",
    () => ({
      ok: J(before) === J(expected) && J(rollup) === J({ "f.n": 7 }),
      detail: J({ before, rollup }),
    }),
  );
  await sleep(700);
  await page.reload({ waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry);
  await registerFixtures(page);
  const reloaded = await until(async () => {
    const f = await facts(page);
    return J(f) === J(expected) ? f : null;
  });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    call(page, "workspace.export"),
  ]);
  const file = JSON.parse(readFileSync(await download.path(), "utf8"));
  await call(page, "workspace.card.setData", { cardId: F, data: { s: "changed" } });
  const imported = await call(page, "workspace.import", { file });
  const afterImport = await until(async () => {
    const f = await facts(page);
    return J(f) === J(expected) ? f : null;
  });
  await R.check("C1b the facts survive reload and export / import", () => ({
    ok: !!reloaded && !imported.isError && !!afterImport,
    detail: J({ reloaded, imported: imported.text.slice(0, 80), afterImport }),
  }));
});

await block("C2", async ({ page }) => {
  const P = await create(page, "root", "container", { title: "Tasks" });
  const add = async (title, data) => {
    const id = await create(page, P, "fxdq-facts", { title, data });
    await sleep(15);
    return id;
  };
  const k1 = await add("K1", { s: "open", due: "2026-10-05" });
  const k2 = await add("K2", { s: "blocked", due: "2026-10-01" });
  const k3 = await add("K3", { s: "done" });
  const k4 = await add("K4", { s: "open", due: "2026-10-03" });
  await call(page, "workspace.card.rename", { cardId: k1, title: "K1 renamed" });
  const query = async (q) => {
    const r = await call(page, "workspace.card.query", { cardId: P, ...q });
    return r.isError ? r.text : r.data;
  };
  const ids = (r) => (typeof r === "string" ? r : r.items.map((i) => i.meta.id));
  const inStatus = ids(
    await query({ where: [{ fact: "f.s", op: "in", value: ["open", "blocked"] }] }),
  );
  const early = ids(await query({ where: [{ fact: "f.due", op: "lt", value: "2026-10-04" }] }));
  const dated = ids(await query({ where: [{ fact: "f.due", op: "exists" }] }));
  const byDue = ids(await query({ sort: [{ fact: "f.due" }] }));
  const byUpdated = ids(await query({ sort: [{ meta: "updatedAt", dir: "desc" }] }));
  const grouped = await query({ group: { fact: "f.s" } });
  const groups =
    typeof grouped === "string" ? grouped : grouped.groups?.map((g) => [g.value, ids(g)]);
  await R.check(
    "C2a workspace.card.query: in on a string fact, lt on an ISO date fact, exists, sort by a fact and by updatedAt, group by a fact",
    () => ({
      ok:
        J(inStatus) === J([k1, k2, k4]) &&
        J(early) === J([k2, k4]) &&
        J(dated) === J([k1, k2, k4]) &&
        J(byDue) === J([k2, k4, k1, k3]) &&
        J(byUpdated) === J([k1, k4, k3, k2]) &&
        J(groups) ===
          J([
            ["open", [k1, k4]],
            ["blocked", [k2]],
            ["done", [k3]],
          ]),
      detail: J({ inStatus, early, dated, byDue, byUpdated, groups }),
    }),
  );
  const view = await create(page, P, "query", {
    title: "Open",
    data: { types: ["fxdq-facts"], where: [{ fact: "f.s", op: "eq", value: "open" }] },
  });
  await focus(page, view);
  const rows = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("main [data-query-item]")].map((e) =>
        e.getAttribute("data-query-item"),
      ),
    );
  const first = await until(async () => {
    const r = await rows();
    return J(r) === J([k1, k4]) ? r : null;
  });
  const offered = await page.locator("main fieldset").first().locator("label").allInnerTexts();
  await R.check(
    "C2d the query type picker offers the ordinary types, never the dock's (decision 246, spec 02-card-types §4)",
    () => ({
      ok: offered.includes("fxdq-facts") && !offered.some((t) => /^dock$/i.test(t.trim())),
      detail: J(offered),
    }),
  );
  await call(page, "workspace.card.setData", { cardId: k3, data: { s: "open" } });
  const live = await until(async () => {
    const r = await rows();
    return J(r) === J([k1, k3, k4]) ? r : null;
  });
  const chip = await page.locator("main [data-query-filter]").allInnerTexts();
  await R.check(
    "C2b a query card's live list follows an edit (its filter chip in words)",
    async () => ({
      ok: !!first && !!live && chip.join().includes('f.s = "open"'),
      detail: J({ first, live: live ?? (await rows()), chip }),
    }),
  );
  const wide = await call(page, "workspace.card.create", {
    parentId: P,
    type: "query",
    title: "Wide",
    data: {
      types: ["fxdq-facts"],
      where: [],
      layout: "table",
      columns: [{ meta: "title" }, { fact: "f.s" }, { fact: "f.due" }, { fact: "f.n" }],
    },
  });
  const sorted = await call(page, "workspace.card.create", {
    parentId: P,
    type: "query",
    data: { types: ["fxdq-facts"], where: [], columns: [{ fact: "f.s", dir: "desc" }] },
  });
  await R.check(
    "C2c a query card's table takes more than 3 columns (spec 04-facts-query §5); a column is a field, not a sort key",
    () => ({
      ok: !wide.isError && sorted.isError === true,
      detail: J({
        wide: wide.isError ? wide.text : "ok",
        sorted: sorted.isError ? sorted.text : "ok",
      }),
    }),
  );
});

await block("C3", async ({ page }) => {
  const id = await create(page, "root", "fxdq-facts", { title: "Stamped", data: { n: 1 } });
  const created = (await get(page, id)).meta;
  await sleep(20);
  await call(page, "workspace.card.rename", { cardId: id, title: "Renamed" });
  const renamed = (await get(page, id)).meta;
  await sleep(20);
  await call(page, "workspace.card.setData", { cardId: id, data: { n: 2 } });
  const edited = (await get(page, id)).meta;
  const since = renamed.updatedAt;
  const q = await call(page, "workspace.card.query", {
    where: [
      { meta: "updatedAt", op: "gt", value: since },
      { meta: "createdBy", op: "eq", value: "local" },
      { meta: "createdAt", op: "eq", value: created.createdAt },
    ],
  });
  const matched = q.data?.items?.map((i) => i.meta.id);
  await R.check(
    "C3 after create, rename and setData createdAt / createdBy stay and updatedAt / updatedBy advance; a query on them matches",
    () => ({
      ok:
        created.createdAt === created.updatedAt &&
        created.createdBy === "local" &&
        renamed.createdAt === created.createdAt &&
        edited.createdAt === created.createdAt &&
        edited.createdBy === "local" &&
        renamed.updatedAt > created.updatedAt &&
        edited.updatedAt > renamed.updatedAt &&
        edited.updatedBy === "local" &&
        J(matched) === J([id]),
      detail: J({ created, renamed: renamed.updatedAt, edited: edited.updatedAt, matched }),
    }),
  );
});

await block("C4", async ({ page }) => {
  const C = await create(page, "root", "container", { title: "Elsewhere" });
  const B = await create(page, "root", "fxdq-facts", { title: "Target B", data: { label: "b" } });
  const A = await create(page, "root", "fxdq-facts", {
    title: "Holder A",
    data: { r: { ref: B } },
  });
  await create(page, "root", "trash");
  const reader = await create(page, "root", "fxdq-reader", { title: "Reader" });
  await focus(page, reader);
  await until(() => page.evaluate((r) => !!window.__fxdq[r], reader));
  const resolve = () =>
    onCtx(
      page,
      reader,
      (ctx, b) => {
        const r = ctx.resolve({ ref: b });
        return r.state === "inBin" ? `inBin:${r.bin}` : r.state;
      },
      B,
    );
  const states = [await resolve()];
  await call(page, "workspace.card.move", { cardId: B, newParentId: C });
  states.push(await resolve());
  const trashed = await call(page, "workspace.card.trash", { cardId: B });
  states.push(await resolve());
  await call(page, "workspace.card.restore", { cardId: B });
  states.push(await resolve());
  const back = await get(page, B);
  const backlinks = await onCtx(
    page,
    reader,
    (ctx, b) => ctx.query({ refersTo: b }).items?.map((i) => i.meta.id),
    B,
  );
  await call(page, "workspace.card.trash", { cardId: B });
  await call(page, "workspace.card.delete", { cardId: B });
  states.push(await resolve());
  const trashId = trashed.data?.parentId;
  await R.check(
    "C4 a { ref: B } follows a move (ok), resolves inBin in the trash, re-links on restore, missing after purge; ctx.query({ refersTo: B }) lists A",
    () => ({
      ok:
        J(states) === J(["ok", "ok", `inBin:${trashId}`, "ok", "missing"]) &&
        back?.meta?.id === B &&
        J(backlinks) === J([A]),
      detail: J({ states, trashId, backlinks }),
    }),
  );
});

await block("C5", async ({ page }) => {
  const X = await create(page, "root", "container", { title: "Box" });
  const T = await create(page, "root", "fxdq-facts", { title: "T", data: { label: "one" } });
  const M = await create(page, X, "fxdq-mirror", { title: "Mirror", data: { target: { ref: T } } });
  const before = await get(page, M);
  await sleep(20);
  await call(page, "workspace.card.setData", { cardId: T, data: { label: "two" } });
  const after = await get(page, M);
  await focus(page, X);
  const tile = await until(() =>
    page
      .locator(`main [data-fxdq="${M}"]`)
      .first()
      .innerText()
      .then((t) => t === "sees two" && t),
  );
  await R.check(
    "C5 a reads: [\"refs\"] type's summary changes when the referenced card's summary changes, with no change in its own subtree (its tile follows)",
    () => ({
      ok:
        before?.summary?.text === "sees one" &&
        after?.summary?.text === "sees two" &&
        after?.meta?.updatedAt === before?.meta?.updatedAt &&
        !!tile,
      detail: J({ before: before?.summary, after: after?.summary, tile }),
    }),
  );
});

await block("C6", async ({ page }) => {
  const P = await create(page, "root", "fxdq-project", { title: "Project" });
  const S = await create(page, P, "container", { title: "Section" });
  const K = await create(page, P, "fxdq-facts", { title: "Sibling", data: { n: 1 } });
  const O = await create(page, "root", "fxdq-facts", { title: "Outside", data: { n: 2 } });
  const Q = await create(page, S, "fxdq-scoped", { title: "Scoped", data: { other: { ref: O } } });
  const U = await create(page, "root", "fxdq-facts", { title: "Unreferenced" });
  await focus(page, Q);
  await until(() => page.evaluate((q) => !!window.__fxdq[q], Q));
  const r = await onCtx(
    page,
    Q,
    (ctx, [k, o, u]) => ({
      sibling: ctx.read(k).meta?.id ?? ctx.read(k).code,
      ids: ctx.query({}).items?.map((i) => i.meta.id),
      through: ctx.read(o).meta?.id ?? ctx.read(o).code,
      outside: ctx.read(u).code,
    }),
    [K, O, U],
  );
  await R.check(
    'C6a readScope { ancestor: "fxdq-project" } reads that ancestor\'s subtree; a referenced card outside it is read (no roles: every grant), an unreferenced one is outsideScope',
    () => ({
      ok:
        r.sibling === K &&
        J(r.ids) === J([S, K]) &&
        r.through === O &&
        r.outside === "outsideScope",
      detail: J(r),
    }),
  );
});

await block("C7", async ({ page }) => {
  const X = await create(page, "root", "container", { title: "Clock" });
  const at = new Date(Date.now() + 2000).toISOString();
  const W = await create(page, X, "fxdq-timer", { title: "Timer", data: { at } });
  const A = await create(page, X, "fxdq-alarm", { title: "Alarm", data: { at } });
  await focus(page, X);
  const tile = (id) => page.locator(`main [data-fxdq="${id}"]`).first().innerText();
  const early = await until(async () => (await tile(W)) === "early 0");
  const before = await get(page, W);
  const late = await until(async () => (await tile(W)) === "late 0", 6000);
  await until(async () => (await get(page, A))?.data?.rings >= 1, 6000);
  await sleep(1500);
  const after = await get(page, W);
  const alarm = await get(page, A);
  const history = await call(page, "workspace.history.list", { limit: 10 });
  const rings = history.data?.entries?.filter((e) => e.tool === "card.fxdq-alarm.ring") ?? [];
  await R.check(
    "C7 a summary with wakeAt 2 s ahead is recomputed then with no input (the tile follows); the type's onWake action runs once for that wakeAt (audited, with a now not before it)",
    () => ({
      ok:
        !!early &&
        !!late &&
        after?.meta?.updatedAt === before?.meta?.updatedAt &&
        alarm?.data?.rings === 1 &&
        typeof alarm?.data?.rangAt === "string" &&
        Date.parse(alarm.data.rangAt) >= Date.parse(at) &&
        alarm?.summary?.text === "late 1" &&
        rings.length === 1,
      detail: J({
        early,
        late,
        at,
        alarm: alarm?.data,
        text: alarm?.summary?.text,
        rings: rings.length,
      }),
    }),
  );
});

await block("C8", async ({ page }) => {
  const data = { v: { fn: "plus", args: { a: 2, b: 3 } }, w: { fn: "secret", args: {} } };
  const id = await create(page, "root", "fxdq-calc", { title: "Calc", data });
  const card = await get(page, id);
  await focus(page, id);
  await until(() => page.evaluate((c) => !!window.__fxdq[c], id));
  const evaluated = await onCtx(page, id, (ctx) => [
    ctx.evaluate({ total: { fn: "plus", args: { a: 1, b: 1 } } }),
    ctx.evaluate({ fn: "secret", args: {} }),
  ]);
  const filtered = await call(page, "workspace.card.query", {
    where: [{ fact: "calc.v", op: "eq", value: { fn: "plus", args: { a: 4, b: 1 } } }],
  });
  const stored =
    (await until(async () => {
      const text = await page.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith("chlorofil:workspace"))
          .map((k) => localStorage.getItem(k))
          .join(""),
      );
      return text.includes('"fn":"plus"') ? text : null;
    })) ?? "";
  await R.check(
    "C8 a fact { fn, args } naming a registered function evaluates where read (summary, ctx.evaluate, a filter operand); a name on the type's deny list reads null; stored data stays plain JSON",
    () => ({
      ok:
        J(card?.summary?.facts) === J({ "calc.v": 5, "calc.w": null }) &&
        J(card?.data) === J(data) &&
        J(evaluated) === J([{ total: 2 }, null]) &&
        J(filtered.data?.items?.map((i) => i.meta.id)) === J([id]) &&
        stored.includes('"fn":"plus"') &&
        !stored.includes("leaked"),
      detail: J({ facts: card?.summary?.facts, evaluated, filtered: filtered.text.slice(0, 120) }),
    }),
  );
});

/* ================================================================== backend: C1 (L2), C6 (L4) */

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

const node = (id, title, type = "container", data = {}, children = []) => ({
  id,
  title,
  type,
  data,
  autoTitle: false,
  capabilities: {},
  children,
});

/** A fresh fake at `levels` holding `children` under the root, created by user a. */
async function freshFake(levels, children) {
  await stopFake();
  await startFake(levels);
  const res = await api(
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
        children,
      },
    },
    { "If-None-Match": "*" },
  );
  if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
}

/** A profile on the backend-dev build as `user`, with the fixtures registered. */
async function profile(app, user, hash = "") {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  captureConsole(page, log, `[${user}${++pageN}] `);
  const url = `${app.url}?backend=${encodeURIComponent(fakeUrl)}&ws=${WS}&poll=1&token=user:${user}${hash}`;
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
  await page.locator("main").waitFor({ timeout: 10000 });
  await registerFixtures(page);
  return { context, page };
}

const ID = {
  holder: "00000000-0000-4000-8000-00000013a001",
  project: "00000000-0000-4000-8000-00000013a002",
  section: "00000000-0000-4000-8000-00000013a003",
  scoped: "00000000-0000-4000-8000-00000013a004",
  granted: "00000000-0000-4000-8000-00000013a005",
  hidden: "00000000-0000-4000-8000-00000013a006",
};

if (want("C1") || want("C6")) {
  let app = null;
  try {
    app = await serveBuild(DIST);
    if (want("C1")) {
      await freshFake("L0,L1,L2", [node(ID.holder, "Holder")]);
      const A = await profile(app, "a");
      const F = await create(A.page, ID.holder, "fxdq-facts", {
        title: "Synced",
        data: { ...FACTS, r: { ref: ID.holder } },
      });
      const pushed = await until(
        async () => {
          const res = await api("GET", `/workspaces/${WS}/sync/pull?limit=500`);
          const body = res.ok ? await res.json() : null;
          return body?.changes?.find((c) => c.id === F) ?? null;
        },
        8000,
        250,
      );
      const B = await profile(app, "a");
      const expected = {
        ...Object.fromEntries(Object.entries(FACTS).map(([k, v]) => [`f.${k}`, v])),
      };
      const seen = await until(
        async () => {
          const card = await get(B.page, F);
          return card?.summary?.facts ? card : null;
        },
        8000,
        250,
      );
      const facts = seen?.summary?.facts ?? null;
      await R.check(
        "C1c the facts survive an L2 sync round trip (pushed by one profile, pulled by another); the record carries server-assigned stamps",
        () => ({
          ok:
            !!pushed &&
            J(facts) ===
              J({
                "f.s": expected["f.s"],
                "f.b": expected["f.b"],
                "f.o": expected["f.o"],
                "f.r": { ref: ID.holder },
                "f.n": expected["f.n"],
              }) &&
            typeof pushed.createdAt === "string" &&
            pushed.createdBy === "a" &&
            seen?.meta?.createdBy === "a",
          detail: J({
            facts,
            record: pushed && { createdAt: pushed.createdAt, createdBy: pushed.createdBy },
            meta: seen?.meta?.createdBy,
          }),
        }),
      );
      await A.context.close();
      await B.context.close();
    }
    if (want("C6")) {
      await freshFake("L0,L1,L2,L3,L4", [
        node(ID.project, "Project", "fxdq-project", {}, [
          node(ID.section, "Section", "container", {}, [
            node(ID.scoped, "Scoped", "fxdq-scoped", {
              granted: { ref: ID.granted },
              hidden: { ref: ID.hidden },
            }),
          ]),
        ]),
        node(ID.granted, "Granted", "fxdq-facts", { n: 1 }),
        node(ID.hidden, "Hidden", "fxdq-facts", { n: 2 }),
      ]);
      for (const cardId of [ID.project, ID.granted]) {
        const res = await api("POST", `/workspaces/${WS}/cards/${cardId}/grants`, "a", {
          principal: { kind: "user", id: "b" },
          role: "viewer",
        });
        if (!res.ok) throw new Error(`grant on ${cardId}: ${res.status}`);
      }
      const B = await profile(app, "b", `#/c/${ID.scoped}`);
      const ready = await until(
        () => B.page.evaluate((q) => !!window.__fxdq?.[q], ID.scoped),
        10000,
        100,
      );
      const reads = () =>
        onCtx(
          B.page,
          ID.scoped,
          (ctx, [g, h]) => ({
            granted: ctx.read(g).meta?.id ?? ctx.read(g).code,
            hidden: ctx.read(h).code,
            resolveHidden: ctx.resolve({ ref: h }).state,
          }),
          [ID.granted, ID.hidden],
        );
      let last = null;
      const r = ready
        ? await until(
            async () => {
              last = await reads();
              return last.granted === ID.granted && last.resolveHidden === "noAccess" ? last : null;
            },
            8000,
            250,
          )
        : null;
      await R.check(
        "C6b at L4 (fake) a read through a reference outside the scope succeeds with a grant on the target and is refused outsideScope without one (resolve: noAccess)",
        () => ({
          ok:
            r?.granted === ID.granted &&
            r?.hidden === "outsideScope" &&
            r?.resolveHidden === "noAccess",
          detail: J({ ready, r: r ?? last }),
        }),
      );
      await B.context.close();
    }
  } catch (e) {
    R.record("backend setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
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
      !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12)|function secret is not allowed here/.test(
        l.text,
      ),
  ),
);
if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
await browser.close();
R.finish();
