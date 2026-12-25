/**
 * Phase 4 — Path context and rollups: exit criteria of
 * plan phase 4, plus scope checks.
 * IDs: C<n><letter> = plan criterion n; S* = scope checks (provideContext limits, ctx fields per
 * size, card-type registration refresh, resources, no scrollbar in a container thumbnail, S3
 * non-sum rollups through nested containers (decision 302); the
 * rollup count's place in the tile's bar is naming-search-palette-criteria F10).
 * Criterion 2 is checked against spec 02-card-types §4/04-facts-query §1.2 ("N cards" = direct
 * children): A with two notes and a nested container B has 3 direct children, so A reads "3 cards".
 * Criterion 3's dev counters live in this script (wrapped `summarize`, counting test views), not in
 * the app. Target: BASE_URL, the dev server started by setup.mjs (dev-only window.__chlorofil, the
 * dev-probe type, /src/core/index.ts served as a module).
 * Usage: npm run test:e2e -- path-context-rollups-criteria   (env: ONLY=C1,C2,...)
 */
import { join } from "node:path";
import {
  BASE_URL,
  OUT,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  waitStage,
  J,
  printsNothing,
  registryCall,
  untilWith,
} from "./lib.mjs";

/* ------------------------------------------------------------------ seed */
let k = 0;
const uid = () => `00000000-0000-4000-8000-${(++k).toString(16).padStart(12, "0")}`;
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
const typed = (title, type, data, children = []) => card(title, children, { type, data });
const ROOT = (children) => ({
  id: "root",
  title: "Workspace",
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: { canDelete: false, canResize: false, canMove: false },
  children,
});
const UI = (ui = {}) => ({
  focusId: "root",
  expandedRows: ["root"],
  recent: [],
  pinned: [],
  theme: "dark",
  ...ui,
});
const seedOf = (children, ui) => JSON.stringify({ tree: ROOT(children), ui: UI(ui) });

const R = createReporter("path-context-rollups-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
async function open({ seedJson = null, hash = "", viewport = { width: 1280, height: 800 } } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await context.addInitScript(
    ({ key, value, origin }) => {
      if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
      if (value !== null) localStorage.setItem(key, value);
      localStorage.setItem("__pw_seeded__", "1");
    },
    { key: V3_KEY, value: seedJson, origin: new URL(BASE_URL).origin },
  );
  const page = await context.newPage();
  captureConsole(page, log, `[p${++pageN}] `);
  await page.goto(BASE_URL + hash, { waitUntil: "load" });
  await settleStage(page);
  await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
  await frames(page, 2);
  return { context, page };
}
async function block(id, opts, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await open(opts);
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}
const call = registryCall({ key: "structured", argsDefault: false });
const resource = (page, uri) =>
  page.evaluate(
    async (u) =>
      JSON.parse((await window.__chlorofil.registry.readResource(u, "assistant")).contents[0].text),
    uri,
  );
const thumbSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const probePath = (page) =>
  page.locator('main [data-probe="path"] > li').evaluateAll((els) => els.map((e) => e.textContent));
const until = untilWith({ timeout: 3000, step: 25, swallow: false });
/** Counts mutations under `sel` from now on (window.__pwMut[name]). */
const observe = (page, name, sel) =>
  page.evaluate(
    ([name, sel]) => {
      window.__pwMut ??= {};
      window.__pwMut[name] = 0;
      new MutationObserver((m) => {
        window.__pwMut[name] += m.length;
      }).observe(document.querySelector(sel), {
        subtree: true,
        childList: true,
        characterData: true,
      });
    },
    [name, sel],
  );
const mutations = (page, name) => page.evaluate((n) => window.__pwMut[n], name);

/**
 * Registers the test types (dev hook): `pw-box` (any children; text "N items", facts summed,
 * provideContext { tag } or a 3KB blob when data.big) and `pw-leaf` (text = data.text,
 * facts { "pw.len": data.len }). `summarize` counts calls per data.name in __pw.sum; the views
 * count mounts and updates per card id and record what their ctx carries.
 */
const registerPwTypes = (page) =>
  page.evaluate(() => {
    const w = window;
    w.__pw = { sum: {}, upd: {}, mount: {}, ctx: {} };
    const bump = (o, key) => {
      o[key] = (o[key] ?? 0) + 1;
    };
    const isObj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
    const sumFacts = (children) => {
      const f = {};
      for (const c of children)
        for (const [key, v] of Object.entries(c.summary.facts ?? {})) f[key] = (f[key] ?? 0) + v;
      return f;
    };
    const view = (size) => ({
      mount(container, ctx) {
        const p = document.createElement("p");
        p.setAttribute("data-pw", size);
        const render = (c) => {
          w.__pw.ctx[`${size}:${c.id}`] = {
            keys: Object.keys(c).sort(),
            children: c.children.map((x) => x.meta.title),
            facts: c.summary.facts ?? null,
            text: c.summary.text ?? null,
            path: "path" in c ? c.path : null,
          };
          p.textContent = `${c.summary.text} · children ${c.children.length} · facts ${JSON.stringify(c.summary.facts ?? {})}`;
        };
        bump(w.__pw.mount, `${size}:${ctx.id}`);
        render(ctx);
        container.append(p);
        return {
          update(c) {
            bump(w.__pw.upd, `${size}:${c.id}`);
            render(c);
          },
          unmount() {
            p.remove();
          },
        };
      },
    });
    const reg = w.__chlorofil.registerCardType;
    reg({
      type: "pw-box",
      label: "Box",
      icon: { name: "folder" },
      defaultData: () => ({ name: "box" }),
      isValid: isObj,
      acceptsChildren: "any",
      summarize: (d, children) => {
        bump(w.__pw.sum, d.name);
        const facts = sumFacts(children);
        return {
          text: `${children.length} items`,
          ...(Object.keys(facts).length ? { facts } : {}),
        };
      },
      provideContext: (d) => (d.big ? { blob: "x".repeat(3000) } : { tag: d.tag ?? null }),
      views: { thumbnail: view("thumbnail"), full: view("full") },
    });
    reg({
      type: "pw-leaf",
      label: "Leaf",
      icon: { name: "file-text" },
      defaultData: () => ({ name: "leaf", text: "", len: 0 }),
      isValid: isObj,
      acceptsChildren: false,
      summarize: (d) => {
        bump(w.__pw.sum, d.name);
        return { text: d.text, facts: { "pw.len": d.len } };
      },
      views: { thumbnail: view("thumbnail"), full: view("full") },
    });
  });
const pw = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__pw)));
const resetCounts = (page) =>
  page.evaluate(() => {
    window.__pw.sum = {};
    window.__pw.upd = {};
    window.__pw.mount = {};
  });

{
  const A = card("A");
  const B = typed("B", "pw-box", { name: "B", tag: "t1", other: 0 });
  const C = card("C");
  const P = typed("Probe", "dev-probe", { count: 0 });
  const S = card("Sibling");
  C.children = [P];
  B.children = [C];
  A.children = [B];
  await block(
    "C1",
    {
      seedJson: seedOf([A, S], { focusId: P.id, expandedRows: ["root", A.id, B.id, C.id] }),
      hash: `#/c/${P.id}`,
    },
    async ({ page }) => {
      await waitStage(page, P.id);
      await page.locator('main [data-probe="path"]').waitFor({ timeout: 3000 });
      const want0 = [
        `root "Workspace" container root`,
        `1 "A" container ${A.id}`,
        `1.1 "B" pw-box ${B.id}`,
        `1.1.1 "C" container ${C.id}`,
      ];
      const p0 = await probePath(page);
      await R.check(
        "C1a probe nested 3 levels below root (root › A › B › C › Probe): ctx.path lists root..parent with numbers, titles, types, ids (B is an Unknown type here: no context)",
        () => ({ ok: J(p0) === J(want0), detail: J(p0) }),
      );

      await page.evaluate(() => {
        document.querySelector('main [data-chlorofil-card][data-size="full"]').__pwMark = 1;
      });
      await call(page, "workspace.card.rename", { cardId: B.id, title: "B renamed" });
      const p1 =
        (await until(async () => {
          const p = await probePath(page);
          return p[2]?.includes("B renamed") ? p : null;
        }, 2000)) ?? (await probePath(page));
      const same = await page.evaluate(
        () =>
          document.querySelector('main [data-chlorofil-card][data-size="full"]')?.__pwMark === 1,
      );
      const stage1 = await page.locator("main").getAttribute("data-chlorofil-card");
      await R.check(
        "C1b rename ancestor B (workspace.card.rename, caller ui, the call a panel rename makes): the probe list updates in place (same view container, stage still the probe, no zoom)",
        () => ({
          ok: p1[2] === `1.1 "B renamed" pw-box ${B.id}` && same && stage1 === P.id,
          detail: J({ p1, sameContainer: same, stage1 }),
        }),
      );

      await registerPwTypes(page);
      const p2 =
        (await until(async () => {
          const p = await probePath(page);
          return p[2]?.endsWith('{"tag":"t1"}') ? p : null;
        }, 2000)) ?? (await probePath(page));
      await R.check(
        'S1a registering B\'s type refreshes the mounted probe: B\'s entry gains provideContext output {"tag":"t1"}',
        () => ({ ok: p2[2] === `1.1 "B renamed" pw-box ${B.id} {"tag":"t1"}`, detail: J(p2[2]) }),
      );

      await observe(page, "path", 'main [data-probe="path"]');
      await call(page, "workspace.card.setData", {
        cardId: B.id,
        data: { name: "B", tag: "t1", other: 1 },
      });
      await call(page, "workspace.card.create", { parentId: S.id });
      await call(page, "workspace.card.rename", { cardId: S.id, title: "Sibling 2" });
      await page.waitForTimeout(300);
      const m1 = await mutations(page, "path");
      await R.check(
        "S1b edits that leave the path equal (B data outside its context, a sibling subtree, a sibling title): the probe gets no update (list not re-rendered)",
        () => ({ ok: m1 === 0, detail: `mutations ${m1}` }),
      );
      await call(page, "workspace.card.setData", {
        cardId: B.id,
        data: { name: "B", tag: "t2", other: 1 },
      });
      const p3 =
        (await until(async () => {
          const p = await probePath(page);
          return p[2]?.endsWith('{"tag":"t2"}') ? p : null;
        }, 2000)) ?? (await probePath(page));
      await R.check(
        "S1c B's provideContext output changes (tag t2): the probe list updates",
        () => ({ ok: !!p3[2]?.endsWith('{"tag":"t2"}'), detail: J(p3[2]) }),
      );
      await call(page, "workspace.card.create", { parentId: "root", index: 0, title: "First" });
      const p4 =
        (await until(async () => {
          const p = await probePath(page);
          return p[1]?.startsWith("2 ") ? p : null;
        }, 2000)) ?? (await probePath(page));
      await R.check(
        "S1d a card inserted before A renumbers the path: entries read 2, 2.1, 2.1.1",
        () => ({
          ok:
            p4[1]?.startsWith('2 "A"') && p4[2]?.startsWith("2.1 ") && p4[3]?.startsWith("2.1.1 "),
          detail: J(p4),
        }),
      );

      const viaRes = await resource(page, `chlorofil://card/${P.id}/path`);
      const got = await call(page, "workspace.card.get", { cardId: P.id }, "assistant");
      const near = await page.evaluate(
        async ([path]) => {
          const core = await import("/src/core/index.ts");
          return {
            box: core.nearestAncestor(path, "pw-box")?.id ?? null,
            container: core.nearestAncestor(path, "container")?.id ?? null,
            none: core.nearestAncestor(path, "nope") ?? null,
          };
        },
        [viaRes],
      );
      await R.check(
        "S1e resource chlorofil://card/<probe>/path and workspace.card.get return the same entries, B with context",
        () => ({
          ok:
            viaRes.length === 4 &&
            J(viaRes[2]) ===
              J({
                id: B.id,
                title: "B renamed",
                type: "pw-box",
                number: "2.1",
                context: { tag: "t2" },
              }) &&
            J(got.structured?.path) === J(viaRes),
          detail: J({ viaRes, getPath: got.structured?.path }),
        }),
      );
      await R.check(
        "S1f nearestAncestor(path, type): pw-box → B, container → C (closest), unknown type → undefined",
        () => ({
          ok: near.box === B.id && near.container === C.id && near.none === null,
          detail: J(near),
        }),
      );
      await call(page, "workspace.card.setData", { cardId: B.id, data: { name: "B", big: true } });
      const p5 =
        (await until(async () => {
          const p = await probePath(page);
          return p[2] && !p[2].includes("{") ? p : null;
        }, 2000)) ?? (await probePath(page));
      await R.check(
        "S1g provideContext output over 2KB serialised is left out of the entry (and logged)",
        () => ({ ok: p5[2] === `2.1 "B renamed" pw-box ${B.id}`, detail: J(p5[2]) }),
      );
      await page.screenshot({ path: join(OUT, "fxpc-probe-path.png") });
    },
  );
}

{
  const N1 = typed("N1", "note", { text: "one" });
  const N2 = typed("N2", "note", { text: "two" });
  const N3 = typed("N3", "note", { text: "three" });
  const B = card("B", [N3]);
  const A = card("A", [N1, N2, B]);
  const P1 = typed("P1", "dev-probe", { count: 2 });
  const P2 = typed("P2", "dev-probe", { count: 5 });
  const Bx = card("Bx", [P2]);
  const A2 = card("A2", [P1, Bx]);
  const Pw = typed("Pw", "pw-box", { name: "Pw" }, [
    typed("L1", "pw-leaf", { name: "L1", text: "l1", len: 4 }),
    card("Inner", [typed("P3", "dev-probe", { count: 1 })]),
  ]);
  await block("C2", { seedJson: seedOf([A, A2, Pw]) }, async ({ page }) => {
    const lineOf = (id) =>
      page
        .locator(`${thumbSel(id)} [data-tile-count]`)
        .first()
        .getAttribute("title");
    const a = await lineOf(A.id);
    await R.check(
      'C2a container A (notes N1, N2 and container B holding N3): its thumbnail reads "3 cards" (direct children)',
      () => ({ ok: a?.trim() === "3 cards", detail: J(a) }),
    );
    const [sA, sA2, sBx, sRoot] = await Promise.all(
      [A.id, A2.id, Bx.id, "root"].map((id) => resource(page, `chlorofil://card/${id}/summary`)),
    );
    await R.check(
      "C2b facts pass through containers: Bx {probe.count:5}, A2 {probe.count:7}; A (notes only) has no facts; root 7 (P3 sits under Pw, an Unknown type until registered: no facts)",
      () => ({
        ok:
          J(sBx.facts) === J({ "probe.count": 5 }) &&
          J(sA2.facts) === J({ "probe.count": 7 }) &&
          sA.facts === undefined &&
          sRoot.facts?.["probe.count"] === 7,
        detail: J({ A: sA, A2: sA2, Bx: sBx, root: sRoot }),
      }),
    );
    await call(page, "card.dev-probe.increment", { cardId: P2.id, by: 3 }, "assistant");
    const [tA2, tBx, tRoot] = await Promise.all(
      [A2.id, Bx.id, "root"].map((id) => resource(page, `chlorofil://card/${id}/summary`)),
    );
    const a2line = await lineOf(A2.id);
    await R.check(
      'C2c probe P2 +3 (card action, no view mounted): Bx 8, A2 10, root 10; A2 still reads "2 cards"',
      () => ({
        ok:
          tBx.facts["probe.count"] === 8 &&
          tA2.facts["probe.count"] === 10 &&
          tRoot.facts["probe.count"] === 10 &&
          a2line?.trim() === "2 cards",
        detail: J({ Bx: tBx.facts, A2: tA2.facts, root: tRoot.facts, a2line }),
      }),
    );
    await registerPwTypes(page);
    const tctx = await until(
      () => page.evaluate((id) => window.__pw?.ctx[`thumbnail:${id}`] ?? null, Pw.id),
      2000,
    );
    await R.check(
      "C2d ThumbnailContext.children populated (Pw box: L1, Inner) and facts summed from a leaf and a nested container (pw.len 4 + probe.count 1); no data, setData or path",
      () => ({
        ok:
          J(tctx?.children) === J(["L1", "Inner"]) &&
          J(tctx?.facts) === J({ "pw.len": 4, "probe.count": 1 }) &&
          tctx?.path === null &&
          !tctx?.keys.includes("data") &&
          !tctx?.keys.includes("setData"),
        detail: J(tctx),
      }),
    );
    const shown = await page.locator(`${thumbSel(Pw.id)} [data-pw="thumbnail"]`).textContent();
    await R.check(
      'C2e the Pw thumbnail view renders from ctx: "2 items · children 2 · facts …"',
      () => ({ ok: shown?.startsWith("2 items · children 2 · facts"), detail: J(shown) }),
    );
    await page.locator(`${thumbSel(Pw.id)} button[aria-label="Open"]`).click();
    await waitStage(page, Pw.id);
    const fctx = await until(
      () => page.evaluate((id) => window.__pw?.ctx[`full:${id}`] ?? null, Pw.id),
      2000,
    );
    await R.check(
      "C2f FullContext.children populated (L1, Inner) and path = [root] with root's entry",
      () => ({
        ok:
          J(fctx?.children) === J(["L1", "Inner"]) &&
          fctx?.path?.length === 1 &&
          fctx.path[0].id === "root" &&
          fctx.path[0].number === "",
        detail: J(fctx),
      }),
    );
    await page.screenshot({ path: join(OUT, "fxpc-rollups.png") });
  });
}

{
  const leaf = (name, len = 1) => typed(name, "pw-leaf", { name, text: name, len });
  const X1 = typed("X1", "pw-box", { name: "X1" }, [leaf("LA"), leaf("LB")]);
  const X2 = typed("X2", "pw-box", { name: "X2" }, [leaf("LC")]);
  const X = typed("X", "pw-box", { name: "X" }, [X1, X2]);
  const Y = typed("Y", "pw-box", { name: "Y" }, [leaf("LD")]);
  const LA = X1.children[0];
  await block("C3", { seedJson: seedOf([X, Y]) }, async ({ page }) => {
    await registerPwTypes(page);
    await until(
      () =>
        page.evaluate(
          ([x, y]) => !!window.__pw?.ctx[`thumbnail:${x}`] && !!window.__pw?.ctx[`thumbnail:${y}`],
          [X.id, Y.id],
        ),
      2000,
    );
    await page.waitForTimeout(200);
    await resetCounts(page);
    await call(page, "workspace.card.setData", {
      cardId: LA.id,
      data: { name: "LA", text: "LA edited", len: 1 },
    });
    await page.waitForTimeout(300);
    const c1 = await pw(page);
    await R.check(
      "C3a deep leaf LA (X › X1 › LA) text edited, facts unchanged: summarize runs for LA and X1 only (X1 equal → X not re-run); none for LB, X2, LC, Y, LD",
      () => ({
        ok: J(c1.sum) === J({ LA: 1, X1: 1 }),
        detail: J(c1.sum),
      }),
    );
    await R.check(
      "C3b … and no update on any thumbnail (X's summary and children keep their references; Y untouched)",
      () => ({
        ok: J(c1.upd) === "{}" && J(c1.mount) === "{}",
        detail: J({ upd: c1.upd, mount: c1.mount }),
      }),
    );
    await resetCounts(page);
    await call(page, "workspace.card.setData", {
      cardId: LA.id,
      data: { name: "LA", text: "LA edited", len: 9 },
    });
    await page.waitForTimeout(300);
    const c2 = await pw(page);
    await R.check(
      "C3c LA's facts change: summarize LA, X1, X (rollup up to the stage's root); none for siblings LB, X2, LC, Y, LD",
      () => ({
        ok:
          c2.sum.LA === 1 &&
          c2.sum.X1 === 1 &&
          c2.sum.X === 1 &&
          !["LB", "X2", "LC", "Y", "LD"].some((n) => c2.sum[n]),
        detail: J(c2.sum),
      }),
    );
    await R.check(
      "C3d … X's thumbnail gets exactly one update; sibling Y's thumbnail none; no remounts",
      () => ({
        ok: J(c2.upd) === J({ [`thumbnail:${X.id}`]: 1 }) && J(c2.mount) === "{}",
        detail: J({ upd: c2.upd, mount: c2.mount }),
      }),
    );
    const xText = await page.locator(`${thumbSel(X.id)} [data-pw="thumbnail"]`).textContent();
    await R.check(
      "C3e X's thumbnail shows the new rolled-up facts (pw.len 1 → 9 for LA: total 11)",
      () => ({ ok: xText?.includes('"pw.len":11'), detail: J(xText) }),
    );
  });
}
{
  const note = typed("Deep note", "note", { text: "start" });
  const D1 = card("D1", [note]);
  const D = card("D", [D1, card("D2", [typed("Other note", "note", { text: "o" })])]);
  const E = card("E", [card("E1"), typed("E note", "note", { text: "e" })]);
  await block("C3", { seedJson: seedOf([D, E]) }, async ({ page }) => {
    await page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      window.__pwCalls = { container: 0, note: 0 };
      for (const t of ["container", "note"]) {
        const def = core.getCardType(t);
        const orig = def.summarize;
        def.__pwOrig = orig;
        def.summarize = function (...args) {
          window.__pwCalls[t] += 1;
          return orig.apply(this, args);
        };
      }
    });
    await call(page, "workspace.card.setData", {
      cardId: note.id,
      data: { text: "start and more" },
    });
    await page.waitForTimeout(300);
    const calls = await page.evaluate(() => window.__pwCalls);
    await page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      for (const t of ["container", "note"]) {
        const def = core.getCardType(t);
        def.summarize = def.__pwOrig;
        delete def.__pwOrig;
      }
    });
    await R.check(
      "C3f built-in types: editing a note under D › D1 runs note summarize once and container summarize once (D1; D keeps its summary, root not re-run); D2, E subtrees not re-run (counter removed after)",
      () => ({
        ok: calls.note === 1 && calls.container === 1,
        detail: J(calls),
      }),
    );
  });
}

{
  const kids = (n, t) =>
    Array.from({ length: n }, (_, i) => card(`${t} ${i + 1} with a long wrapping title`));
  const F = card("Eight", kids(8, "Child"));
  const G = card("Six", kids(6, "Six"));
  const H = card("Three", kids(3, "Three"));
  await block("S2", { seedJson: seedOf([F, G, H]) }, async ({ page }) => {
    for (const [id, n] of [
      [F.id, 8],
      [G.id, 6],
      [H.id, 3],
    ]) {
      const m = await page.evaluate((sel) => {
        const a = document.querySelector(sel);
        const scroll = [...a.querySelectorAll("*")].filter((e) => {
          const cs = getComputedStyle(e);
          return (
            (cs.overflowY === "auto" || cs.overflowY === "scroll") &&
            e.scrollHeight > e.clientHeight
          );
        }).length;
        return {
          cells: a.querySelectorAll('[data-size="thumbnail"] .grid > *').length,
          scroll,
        };
      }, thumbSel(id));
      await R.check(
        `S2${{ 8: "a", 6: "b", 3: "c" }[n]} ${n} children (long titles): the tile draws its icon cells with no scrollbar`,
        () => ({ ok: m.cells > 0 && m.scroll === 0, detail: J(m) }),
      );
    }
    await page.screenshot({ path: join(OUT, "fxpc-thumbnail-line.png") });
  });
}

await block("S3", { seedJson: seedOf([card("Book")]) }, async ({ page }) => {
  await page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    if (core.getCardType("pw-quote")) return;
    core.registerCardType({
      type: "pw-quote",
      label: "Quote",
      icon: { name: "receipt" },
      defaultData: () => ({}),
      isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
      acceptsChildren: false,
      rollupFacts: [
        { fact: "pw.premium", op: "min" },
        { fact: "pw.expiry", op: "min" },
        { fact: "pw.cover", op: "max" },
        "pw.count",
      ],
      summarize: (data) => ({ facts: data }),
      views: {
        thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
        full: { mount: () => ({ update() {}, unmount() {} }) },
      },
    });
  });
  const book = (await call(page, "workspace.card.list", { parentId: "root" })).structured.cards[0]
    .meta.id;
  const make = async (parentId, type, data) =>
    (
      await call(page, "workspace.card.create", {
        parentId,
        ...(type ? { type } : {}),
        ...(data ? { data } : {}),
      })
    ).structured?.id;
  const client = await make(book);
  const policy = await make(client);
  await make(policy, "pw-quote", {
    "pw.premium": 300,
    "pw.expiry": "2027-06-30",
    "pw.cover": 50000,
    "pw.count": 1,
    "pw.rank": 2,
  });
  await make(policy, "pw-quote", {
    "pw.premium": 210,
    "pw.expiry": "2027-09-01",
    "pw.cover": 80000,
    "pw.count": 1,
  });
  await make(client, "pw-quote", {
    "pw.premium": 260,
    "pw.expiry": "2027-02-14",
    "pw.cover": 40000,
    "pw.count": 1,
  });
  const facts = async (cardId) =>
    until(async () => {
      const got = (await call(page, "workspace.card.get", { cardId })).structured?.summary?.facts;
      return got && got["pw.count"] === (cardId === policy ? 2 : 3) ? got : null;
    }).catch(() => null);
  const atPolicy = await facts(policy);
  const atBook = await facts(book);
  const atRoot = await facts("root");
  const expected = {
    "pw.premium": 210,
    "pw.expiry": "2027-02-14",
    "pw.cover": 80000,
    "pw.count": 3,
  };
  await R.check(
    "S3 rollupFacts { fact, op } (decision 302): min premium, earliest expiry and max cover roll up through two nested containers to the root; pw.count sums; pw.rank (unlisted) stays out",
    () => ({
      ok:
        J(atPolicy) ===
          J({ "pw.premium": 210, "pw.expiry": "2027-06-30", "pw.cover": 80000, "pw.count": 2 }) &&
        J(atBook) === J(expected) &&
        J(atRoot) === J(expected),
      detail: J({ atPolicy, atBook, atRoot }),
    }),
  );
});

if (want("C4")) {
  await R.check(
    'C4b grep -rn "createContext" chlorofil-os/src/core chlorofil-os/src/shell prints nothing',
    () => printsNothing('grep -rn "createContext" chlorofil-os/src/core chlorofil-os/src/shell'),
  );
}

consoleCheck(
  R,
  log.filter((l) => !/provideContext of pw-box: not JSON or over 2KB/.test(l.text)),
);
await browser.close();
R.finish();
