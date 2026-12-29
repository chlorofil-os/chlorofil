/**
 * Phase 7 — Intelligence: auto-naming, content search, command palette. Exit criteria of
 * plan phase 7, plus scope checks.
 * IDs: C<n><letter> = plan criterion n; S* = scope checks (search tool output, describe beyond 2KB,
 * form errors, `>` via ui.switcher.open, card-type commands per focused type, layout entries and
 * the locked layout, naming fallbacks).
 * Criterion 6 (Phase 1c criteria 4 and 10) is navigation-criteria.
 * Target: BASE_URL, the dev server started by setup.mjs (dev-only window.__chlorofil).
 * The locked-layout check serves the lock-cards variant build that setup.mjs makes.
 * Usage: npm run test:e2e -- naming-search-palette-criteria   (env: ONLY=C1,C2,..., E2E_SHELL=<host>)
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  BUILDS,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  serveDist,
  settleStage,
  waitStage,
  J,
  sleep,
  registryCall,
  untilWith,
  appUrl,
  cardHash,
  suiteShell,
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
const note = (title, text) => card(title, [], { type: "note", data: { text } });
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
/**
 * The built-in "Add card" entries in Plus order: Link, Trash (5b), App (8a), Filtered
 * view (12), then the dev types: Probe and the framework counters (9c). Assistant (6b) only while a
 * model provider resolves (decision 116): none on the dev server. Never Keyboard shortcuts,
 * Activity or Templates (singleton system cards the workspace menu opens, decisions 187, 204).
 */
const BUILT_IN_PLUS = [
  "Card",
  "Note",
  "Link to existing card…",
  "Trash",
  "App",
  "Filtered view",
  "Probe",
  "Vue counter",
  "Svelte counter",
  "Solid counter",
  "Lit counter",
];

await suiteShell();
const R = createReporter("naming-search-palette-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/* ------------------------------------------------------------------ helpers */
let pageN = 0;
async function open({ seedJson = null, hash = "", setup, dev = true } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
  });
  if (setup) await setup(context);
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
  await page.goto(appUrl(hash), { waitUntil: "load" });
  await settleStage(page);
  if (dev)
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
const stored = (page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), V3_KEY);
const findIn = (node, id) =>
  node.id === id ? node : (node.children.map((c) => findIn(c, id)).find(Boolean) ?? null);
/** Children of `id` as { title, type }, read through workspace.card.list. */
const nodeOf = (page, id) =>
  page.evaluate(async (id) => {
    const r = await window.__chlorofil.registry.callTool(
      "workspace.card.list",
      { parentId: id },
      "ui",
    );
    return r.structuredContent.cards.map((c) => ({ title: c.meta.title, type: c.meta.type }));
  }, id);
const titleBar = (page) => page.locator("main > header");
const switcher = (page) => page.getByRole("dialog", { name: "Jump to card" });
/**
 * The switcher's own live region. The toast stack joins an open modal dialog (decision 196) and is
 * a live region too, so a bare [aria-live] inside the dialog matches both.
 */
const switcherLive = (page) => switcher(page).locator("[aria-live]:not([data-toast-stack])");
const until = untilWith({ timeout: 3000, step: 25, swallow: false });
async function openPalette(page) {
  await page
    .locator("main h1")
    .focus()
    .catch(() => {});
  await page.keyboard.press("Control+k");
  await switcher(page).waitFor({ state: "visible", timeout: 2000 });
}
/** Every option in DOM order: its group ("" = title matches), accessible name and visible text. */
const optionsOf = (page) =>
  switcher(page)
    .getByRole("option")
    .evaluateAll((els) =>
      els.map((e) => ({
        group: e.closest('[role="group"]')?.getAttribute("aria-label") ?? "",
        name: e.getAttribute("aria-label"),
        text: e.innerText.replace(/\s+/g, " ").trim(),
        bold: [...e.querySelectorAll(".font-semibold")].map((b) => b.textContent),
      })),
    );
async function typeQuery(page, q, settleFor = (opts) => opts.length > 0) {
  await page.keyboard.type(q);
  await until(async () => settleFor(await optionsOf(page)), 2000);
  await frames(page, 2);
  return optionsOf(page);
}
/**
 * Plus in `scope` (spec 05-shell §4.2): with more than one addable type it opens the "Add card"
 * menu, where `label` is chosen. Returns the menu's item labels (null when Plus added directly).
 */
/**
 * `button`: Plus's name; Phase 4b names it after the type's defaultChildType ("Add note").
 */
async function plus(page, scope, label = "Card", button = "Add card") {
  await scope.getByRole("button", { name: button, exact: true }).click();
  const menu = page.getByRole("menu", { name: button });
  if (
    !(await menu.waitFor({ timeout: 800 }).then(
      () => true,
      () => false,
    ))
  ) {
    await editing(page);
    return null;
  }
  const items = await menu.getByRole("menuitem").allInnerTexts();
  await menu.getByRole("menuitem", { name: label, exact: true }).click();
  await editing(page);
  return items.map((t) => t.trim());
}
/**
 * Waits until a title input has focus (spec 05-shell §4.2: a new tile's title enters edit mode).
 */
const editing = (page) =>
  until(
    () => page.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Card title"),
    1500,
  );

/** Moves the active option to the first whose name satisfies `pred`, then presses Enter. */
async function chooseOption(page, pred) {
  const opts = await optionsOf(page);
  const at = opts.findIndex(pred);
  if (at < 0) throw new Error(`no option matches in ${J(opts.map((o) => o.name))}`);
  for (let i = 0; i < at; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
}

{
  const F = card("Finances");
  await block(
    "C1",
    { seedJson: seedOf([F], { focusId: F.id }), hash: `#/c/${F.id}` },
    async ({ page }) => {
      await waitStage(page, F.id);
      await page.getByRole("button", { name: "Add note", exact: true }).click();
      await until(async () => (await nodeOf(page, F.id)).length === 1, 2000);
      await editing(page);
      await page.keyboard.press("Escape");
      await plus(page, titleBar(page));
      await until(async () => (await nodeOf(page, F.id)).length === 2, 2000);
      await page.keyboard.press("Escape");
      await plus(page, titleBar(page));
      await until(async () => (await nodeOf(page, F.id)).length === 3, 2000);
      await page.keyboard.press("Escape");
      const kids = await nodeOf(page, F.id);
      await R.check(
        'C1a under "Finances": "Add note" (recommended action, empty container) → "Note 1"; Plus twice → "Finances 1", "Finances 2" (k counts siblings of the same type)',
        () => ({
          ok: J(kids.map((c) => c.title)) === J(["Note 1", "Finances 1", "Finances 2"]),
          detail: J(kids),
        }),
      );
      const r2 = await call(page, "workspace.card.create", { parentId: F.id, type: "note" });
      const kids2 = await nodeOf(page, F.id);
      await R.check(
        'C1b "Add note" again (workspace.card.create type note, the call ctx.addChild makes) → "Note 2"',
        () => ({
          ok: !r2.isError && kids2.at(-1)?.title === "Note 2",
          detail: J(kids2.map((c) => c.title)),
        }),
      );
      const s0 = await until(async () => {
        const s = await stored(page);
        return findIn(s.tree, F.id).children.length === 4 ? s : null;
      }, 3000);
      const f2 = s0 && findIn(s0.tree, F.id).children[2];
      await R.check("C1c new cards are stored with autoTitle true", () => ({
        ok:
          !!f2 &&
          f2.autoTitle === true &&
          findIn(s0.tree, F.id).children.every((c) => c.autoTitle === true),
        detail: J(f2),
      }));
      const rn = await call(page, "workspace.card.rename", { cardId: f2.id, title: "Rent" });
      await until(async () => {
        const s = await stored(page);
        return findIn(s.tree, f2.id)?.title === "Rent";
      }, 3000);
      await page.reload({ waitUntil: "load" });
      await settleStage(page);
      await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
      const after = findIn((await stored(page)).tree, f2.id);
      const shown = await page
        .locator(`main article[data-chlorofil-card="${f2.id}"] [data-tile-title]`)
        .innerText();
      await R.check(
        'C1d rename "Finances 2" to "Rent", reload: "Rent" is kept (autoTitle false, shown on its tile)',
        () => ({
          ok:
            !rn.isError &&
            after?.title === "Rent" &&
            after.autoTitle === false &&
            /Rent$/.test(shown.trim()),
          detail: J({ after, shown }),
        }),
      );
      await plus(page, titleBar(page));
      await page.keyboard.press("Escape");
      const kids3 = await until(async () => {
        const c = await nodeOf(page, F.id);
        return c.length === 5 ? c : null;
      }, 2000);
      await R.check(
        'S1a Plus again → "Finances 3" (two container siblings exist, one renamed; no renumbering)',
        () => ({
          ok: kids3?.at(-1)?.title === "Finances 3",
          detail: J(kids3?.map((c) => c.title)),
        }),
      );
      await call(page, "workspace.nav.focus", { cardId: "root" });
      await waitStage(page, "root");
      await plus(page, titleBar(page));
      await page.keyboard.press("Escape");
      const top = await until(async () => {
        const c = await nodeOf(page, "root");
        return c.length === 2 ? c : null;
      }, 2000);
      await R.check('S1b Plus on the root (one container child) → "Card 2"', () => ({
        ok: top?.[1]?.title === "Card 2",
        detail: J(top),
      }));
      const fallback = await page.evaluate(async () => {
        const w = window;
        const base = {
          icon: { name: "file-text" },
          defaultData: () => ({}),
          isValid: (d) => typeof d === "object" && d !== null,
          acceptsChildren: false,
          summarize: () => ({}),
          views: {
            thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
            full: { mount: () => ({ update() {}, unmount() {} }) },
          },
        };
        w.__chlorofil.registerCardType({
          ...base,
          type: "fxns-throw",
          label: "Thrower",
          suggestTitle: () => {
            throw new Error("naming failure");
          },
        });
        w.__chlorofil.registerCardType({
          ...base,
          type: "fxns-blank",
          label: "Blank",
          suggestTitle: () => "   ",
        });
        w.__chlorofil.registerCardType({
          ...base,
          type: "fxns-ctx",
          label: "Ctx",
          suggestTitle: (ctx) =>
            `${ctx.ancestors.map((a) => `${a.number}:${a.title}`).join("/")} | ${ctx.siblings.map((s) => s.type).join(",")}`,
        });
        const titles = [];
        for (const type of ["fxns-throw", "fxns-blank", "fxns-ctx", "dev-probe"]) {
          const r = await w.__chlorofil.registry.callTool(
            "workspace.card.create",
            { parentId: "root", type },
            "ui",
          );
          const got = await w.__chlorofil.registry.callTool(
            "workspace.card.get",
            { cardId: r.structuredContent.id },
            "ui",
          );
          titles.push(got.structuredContent.meta.title);
        }
        return titles;
      });
      const expectCtx = `:Workspace | container,container,fxns-throw,fxns-blank`;
      await R.check(
        'S1c naming fallbacks: suggestTitle throws → "New Thrower" (logged), blank → "New Blank"; ctx.ancestors = root..parent entries, ctx.siblings = metas of the siblings; no suggestTitle (dev-probe) → "New Probe"',
        () => ({
          ok: J(fallback) === J(["New Thrower", "New Blank", expectCtx, "New Probe"]),
          detail: J(fallback),
        }),
      );
      const thrown = log.findIndex((l) => l.text.includes("naming failure"));
      if (thrown >= 0) log.splice(thrown, 1);
    },
  );
}

{
  const Misc = note("Misc", "Reminder: the March invoice overdue since Friday, chase the client.");
  const B = card("B", [Misc]);
  const A = card("A", [B]);
  const Ov = note("Overdue", "invoice overdue as well");
  const Other = card("Other");
  await block(
    "C2",
    { seedJson: seedOf([A, Ov, Other], { focusId: Other.id }), hash: `#/c/${Other.id}` },
    async ({ page }) => {
      await waitStage(page, Other.id);
      await openPalette(page);
      const switcherSpellcheck = await page
        .locator('[role="dialog"] input[role="combobox"]')
        .evaluate((el) => ({
          prop: el.spellcheck,
          attr: el.getAttribute("spellcheck"),
        }));
      await R.check("C2c Quick Switcher combobox input disables browser spellcheck", () => ({
        ok: switcherSpellcheck.prop === false && switcherSpellcheck.attr === "false",
        detail: J(switcherSpellcheck),
      }));
      const opts = await typeQuery(page, "overdue", (o) => o.some((x) => x.group === "In content"));
      const titleHits = opts.filter((o) => o.group === "Cards");
      const content = opts.filter((o) => o.group === "In content");
      const misc = content.find((o) => o.name?.startsWith("Misc"));
      await R.check(
        'C2a Ctrl+K "overdue": group "In content" lists "Misc" with its location (Workspace › A › B) and a snippet containing "overdue" (bold)',
        () => ({
          ok:
            !!misc &&
            misc.name.startsWith("Misc, in Workspace › A › B") &&
            /overdue/i.test(misc.text) &&
            misc.bold.map((b) => b.toLowerCase()).includes("overdue") &&
            misc.text.includes("Workspace › A › B"),
          detail: J({ misc }),
        }),
      );
      await R.check(
        'C2b "Overdue" (title and content match) is listed once, under the title matches (the match bold), not under "In content"',
        () => ({
          ok:
            titleHits.length === 1 &&
            titleHits[0].name.startsWith("Overdue") &&
            titleHits[0].bold.join() === "Overdue" &&
            !content.some((o) => o.name?.startsWith("Overdue")),
          detail: J({
            titleHits: titleHits.map((o) => o.name),
            content: content.map((o) => o.name),
          }),
        }),
      );
      await chooseOption(page, (o) => o.group === "In content" && o.name?.startsWith("Misc"));
      const s = await waitStage(page, Misc.id);
      const closed = (await switcher(page).count()) === 0;
      const h1 = await page.evaluate(() => document.activeElement?.tagName);
      await R.check(
        'C2c Enter on the content match shows "Misc" (on the stage), the dialog closes, focus on the H1',
        () => ({ ok: s === Misc.id && closed && h1 === "H1", detail: J({ s, closed, h1 }) }),
      );

      const r = await call(page, "workspace.search", { query: "overdue", content: true });
      const rOff = await call(page, "workspace.search", { query: "overdue" });
      const c0 = r.structured?.content?.[0];
      await R.check(
        "S2a workspace.search content:true returns `content` (snippet ≤ 80 chars, match offsets into the snippet, title matches excluded); without it there is no `content`",
        () => ({
          ok:
            !r.isError &&
            r.structured.results.length === 1 &&
            r.structured.content.length === 1 &&
            c0.id === Misc.id &&
            c0.snippet.length <= 80 &&
            c0.snippet.slice(c0.matchStart, c0.matchStart + c0.matchLength).toLowerCase() ===
              "overdue" &&
            !("content" in rOff.structured),
          detail: J({ r: r.structured, off: rOff.structured }),
        }),
      );
      const long = `${"lorem ipsum dolor ".repeat(200)}zebra crossing ${"tail text ".repeat(20)}`;
      await call(page, "workspace.card.setData", { cardId: Misc.id, data: { text: long } });
      const z = await call(page, "workspace.search", { query: "zebra", content: true });
      const zc = z.structured?.content?.[0];
      await R.check(
        'S2b content past describe()\'s 2KB cut (char 3600 of a note) is found; the snippet is cut on both sides with "…" and stays ≤ 80',
        () => ({
          ok:
            zc?.id === Misc.id &&
            zc.snippet.startsWith("…") &&
            zc.snippet.endsWith("…") &&
            zc.snippet.length <= 80 &&
            zc.snippet.includes("zebra"),
          detail: J(zc),
        }),
      );
      const scoped = await call(
        page,
        "workspace.search",
        { query: "overdue", content: true },
        "assistant",
      );
      const inside = await call(
        page,
        "workspace.search",
        { query: "zebra", content: true },
        "assistant",
      );
      await R.check(
        'S2c an assistant scoped to "Misc" gets content matches inside its scope only ("zebra" in Misc found; "overdue", outside it, not)',
        () => ({
          ok:
            !scoped.isError &&
            scoped.structured.content.length === 0 &&
            scoped.structured.results.length === 0 &&
            !inside.isError &&
            inside.structured.content.length === 1 &&
            inside.structured.content[0].id === Misc.id,
          detail: J({ outside: scoped.structured, inside: inside.structured }),
        }),
      );
    },
  );
}

{
  const Misc = note("Misc", "invoice overdue");
  const B = card("B", [Misc]);
  const A = card("A", [B]);
  await block(
    "C3",
    { seedJson: seedOf([A], { focusId: Misc.id }), hash: `#/c/${Misc.id}` },
    async ({ page }) => {
      await waitStage(page, Misc.id);
      await openPalette(page);
      const opts = await typeQuery(page, ">append");
      await R.check(
        'C3a on a note: Ctrl+K ">append" lists "Append to note · 1.1.1 Misc" (commands only)',
        () => ({
          ok:
            opts.length === 1 &&
            opts[0].name === "Append to note · 1.1.1 Misc" &&
            opts[0].group === "Commands" &&
            opts[0].text === "Append to note · 1.1.1 Misc",
          detail: J(opts),
        }),
      );
      await page.keyboard.press("Enter");
      const field = switcher(page).getByLabel("Text", { exact: true });
      await field.waitFor({ timeout: 2000 });
      const focused = await field.evaluate((el) => el === document.activeElement);
      await R.check('C3b Enter shows a form with a "Text" field (focused)', () => ({
        ok: focused,
        detail: J({ focused }),
      }));
      await page.keyboard.press("Enter");
      const err = await switcher(page)
        .getByRole("alert")
        .innerText()
        .catch(() => "");
      const stillOpen = (await switcher(page).count()) === 1;
      const fieldMsg = await switcher(page)
        .locator('input[aria-invalid="true"]')
        .evaluate(
          (el) => document.getElementById(el.getAttribute("aria-describedby"))?.textContent ?? "",
        )
        .catch(() => "");
      const msgFocused = await switcher(page)
        .getByLabel("Text", { exact: true })
        .evaluate((el) => el === document.activeElement);
      await R.check(
        'S3a Enter with the field empty: field-level "Text is required" (aria-invalid, described by the message, focused); no raw tool error; the dialog stays open',
        () => ({
          ok: fieldMsg === "Text is required" && err === "" && msgFocused && stillOpen,
          detail: J({ fieldMsg, err, msgFocused }),
        }),
      );
      await page.keyboard.type(" paid");
      await page.keyboard.press("Enter");
      await switcher(page).waitFor({ state: "detached", timeout: 2000 });
      const value =
        (await until(async () => {
          const v = await page.locator("main textarea").inputValue();
          return v.endsWith("paid") ? v : null;
        }, 2000)) ?? (await page.locator("main textarea").inputValue());
      await R.check(
        'C3c Enter appends: the dialog closes; the note\'s textarea shows "invoice overdue paid"',
        () => ({ ok: value === "invoice overdue paid", detail: J(value) }),
      );

      await openPalette(page);
      await typeQuery(page, ">append");
      await page.keyboard.press("Enter");
      await switcher(page).getByLabel("Text", { exact: true }).waitFor({ timeout: 2000 });
      await page.keyboard.press("Escape");
      const gone = await until(async () => (await switcher(page).count()) === 0, 1000);
      const v2 = await page.locator("main textarea").inputValue();
      const stage = await page.locator("main").getAttribute("data-chlorofil-card");
      await R.check(
        "S3b Escape on the form closes the dialog (consumed: the stage stays on the note, nothing appended)",
        () => ({
          ok: gone && v2 === "invoice overdue paid" && stage === Misc.id,
          detail: J({ gone, v2, stage }),
        }),
      );

      await call(page, "workspace.nav.focus", { cardId: B.id });
      await waitStage(page, B.id);
      await openPalette(page);
      const onContainer = await typeQuery(page, ">append", () => true);
      await sleep(200);
      const none = await switcher(page).getByText("No commands match.").count();
      await page.keyboard.press("Escape");
      await R.check(
        'S3c on a container: ">append" lists nothing (card.note.* only for a focused note)',
        () => ({ ok: onContainer.length === 0 && none === 1, detail: J(onContainer) }),
      );

      await call(page, "ui.switcher.open", { query: ">" });
      await switcher(page).waitFor({ state: "visible", timeout: 2000 });
      const all =
        (await until(async () => {
          const o = await optionsOf(page);
          return o.length ? o : null;
        }, 2000)) ?? [];
      const names = all.map((o) => o.name);
      await R.check(
        'S3d ui.switcher.open {query: ">"}: command mode, commands only, ≤ 30, group "Commands"; not listed: read tools, Open card, shell plumbing (panel sections, tree rows, card menu, Start renaming), Forward with no forward entry, the theme and layout in effect; one Rename entry',
        () => ({
          ok:
            all.length > 5 &&
            all.length <= 30 &&
            all.every((o) => o.group === "Commands") &&
            !names.some((n) =>
              /^(Search cards|Get card|List cards|List history|Jump to card|Start renaming|Card actions|Collapse or expand|Expand or collapse|Open card|Forward)/.test(
                n,
              ),
            ) &&
            names.filter((n) => n.startsWith("Rename")).length === 1 &&
            names.includes("Rename card · 1.1 B") &&
            !names.includes("Theme: Dark") &&
            names.includes("Theme: Light") &&
            !names.includes("Layout: Cards") &&
            names.includes("Layout: Classic"),
          detail: J(names),
        }),
      );
      await page.keyboard.press("Escape");
    },
  );
}

{
  const A1 = card("A1");
  const A2 = note("A2", "x");
  const A = card("A", [A1, A2]);
  const L = card("Leaf");
  await block(
    "C4",
    { seedJson: seedOf([A, L], { focusId: A.id }), hash: `#/c/${A.id}` },
    async ({ page }) => {
      await waitStage(page, A.id);
      await titleBar(page).getByRole("button", { name: "Card actions", exact: true }).click();
      await page.getByRole("menu").getByRole("menuitem", { name: "Delete", exact: true }).click();
      const menuDlg = page.getByRole("dialog", { name: "Delete card?" });
      await menuDlg.waitFor({ timeout: 2000 });
      const menuText = (await menuDlg.innerText()).replace(/\s+/g, " ");
      await menuDlg.getByRole("button", { name: "Cancel" }).click();
      await menuDlg.waitFor({ state: "detached", timeout: 2000 });

      await openPalette(page);
      const opts = await typeQuery(page, ">delete");
      await page.keyboard.press("Enter");
      const dlg = page.getByRole("dialog", { name: "Delete card?" });
      const shown = await dlg.waitFor({ timeout: 2000 }).then(
        () => true,
        () => false,
      );
      const text = shown ? (await dlg.innerText()).replace(/\s+/g, " ") : "";
      const switcherGone = (await switcher(page).count()) === 0;
      const focusIn = await page.evaluate(
        () => !!document.activeElement?.closest('[role="dialog"]'),
      );
      await R.check(
        'C4a Ctrl+K ">delete" on a card with children: "Delete card · 1 A" listed; Enter opens the same confirmation as the card menu\'s Delete (same text), focus inside it',
        () => ({
          ok:
            opts.length === 1 &&
            opts[0].name === "Delete card · 1 A" &&
            shown &&
            text === menuText &&
            switcherGone &&
            focusIn,
          detail: J({ opts: opts.map((o) => o.name), text, menuText, switcherGone, focusIn }),
        }),
      );
      if (shown) {
        await dlg.getByRole("button", { name: "Cancel" }).click();
        await dlg.waitFor({ state: "detached", timeout: 2000 });
      }
      const kept = await nodeOf(page, A.id).catch(() => null);
      const stageKept = await page.locator("main").getAttribute("data-chlorofil-card");
      await R.check("C4b Cancel closes the confirmation and keeps the card on the stage", () => ({
        ok: shown && kept?.length === 2 && stageKept === A.id,
        detail: J({ shown, kept, stageKept }),
      }));

      await call(page, "workspace.nav.focus", { cardId: "root" });
      await waitStage(page, "root");
      await openPalette(page);
      const rootOpts = await typeQuery(page, ">delete", () => true);
      await sleep(200);
      const empty = await switcher(page).getByText("No commands match.").count();
      await page.keyboard.press("Escape");
      await R.check('C4c on the root ">delete" lists nothing (canCall fails)', () => ({
        ok: rootOpts.length === 0 && empty === 1,
        detail: J(rootOpts),
      }));

      await call(page, "workspace.nav.focus", { cardId: L.id });
      await waitStage(page, L.id);
      await openPalette(page);
      await typeQuery(page, ">delete");
      await page.keyboard.press("Enter");
      const gone = await until(async () => {
        const s = await stored(page);
        return !findIn(s.tree, L.id);
      }, 3000);
      const noDialog = (await page.getByRole("dialog").count()) === 0;
      const stage = await page.locator("main").getAttribute("data-chlorofil-card");
      await R.check(
        'S4 ">delete" on a leaf deletes without confirmation, as the card menu does (spec 05-shell §4.6); the stage falls back to the root',
        () => ({ ok: gone && noDialog && stage === "root", detail: J({ gone, noDialog, stage }) }),
      );
    },
  );
}

{
  const Rn = card("Rename plans");
  const N = note("Notes", "we should rename the project");
  await block("C5", { seedJson: seedOf([Rn, N]) }, async ({ page }) => {
    await openPalette(page);
    const opts = await typeQuery(
      page,
      "rename",
      (o) => o.some((x) => x.group === "Commands") && o.some((x) => x.group === "In content"),
    );
    const groups = opts.map((o) => o.group);
    const order = groups.filter((g, i) => g !== groups[i - 1]);
    await R.check(
      'C5 plain "rename" (a card title, a note\'s content, the Rename command): title matches, then "In content", then "Commands"',
      () => ({
        ok:
          J(order) === J(["Cards", "In content", "Commands"]) &&
          opts[0].name.startsWith("Rename plans") &&
          opts.some((o) => o.group === "In content" && o.name.startsWith("Notes")) &&
          opts.some((o) => o.group === "Commands" && o.name === "Rename card · Workspace") &&
          groups.filter((g) => g === "Commands").length <= 10,
        detail: J(opts.map((o) => `${o.group}|${o.name}`)),
      }),
    );
    await page.keyboard.press("Escape");
    await openPalette(page);
    const layout = await typeQuery(page, ">layout");
    await R.check(
      'S5a ">layout" in the cards layout: only "Layout: Classic" (ui.layout.set, one entry per value; the layout in effect is hidden)',
      () => ({ ok: J(layout.map((o) => o.name)) === J(["Layout: Classic"]), detail: J(layout) }),
    );
    await chooseOption(page, (o) => o.name === "Layout: Classic");
    const classic = await until(
      () =>
        page.evaluate(
          () =>
            document.querySelector("[data-shell-layout]")?.getAttribute("data-shell-layout") ===
            "classic",
        ),
      2000,
    );
    await R.check('S5b Enter on "Layout: Classic" switches the layout', () => ({ ok: !!classic }));
    await call(page, "ui.layout.set", { layout: "cards" });
  });
}

{
  const B1 = card("B1");
  const B2 = card("B2");
  const P = card("Parent", [B1, B2]);
  const Fin3 = card("Finances 3");
  const Fin = card("Finances");
  const N = note("Client note", "client.");
  const Empty = card("Empty");
  await block(
    "F",
    { seedJson: seedOf([P, Fin3, Fin, N, Empty], { focusId: B2.id }), hash: `#/c/${B2.id}` },
    async ({ page }) => {
      await waitStage(page, B2.id);
      await openPalette(page);
      await typeQuery(page, ">sibling");
      await page.keyboard.press("Enter");
      const offset = switcher(page).getByLabel("Offset", { exact: true });
      await offset.waitFor({ timeout: 2000 });
      const shown = await offset.evaluate((el) => el.options[el.selectedIndex]?.textContent);
      await page.keyboard.press("Enter");
      const s1 = await waitStage(page, B1.id);
      await R.check(
        'F1 ">sibling" form: the Offset select shows -1 and Enter passes it untouched → the previous sibling (B1) is on the stage',
        () => ({ ok: shown === "-1" && s1 === B1.id, detail: J({ shown, s1 }) }),
      );

      await openPalette(page);
      await page.keyboard.type("B2");
      await until(async () => (await optionsOf(page)).some((o) => o.name?.startsWith("B2")), 2000);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Control+k");
      await switcher(page).waitFor({ timeout: 2000 });
      await page.keyboard.type(">rename card");
      await until(async () => (await optionsOf(page)).length > 0, 2000);
      await page.keyboard.press("Enter");
      const renaming = await until(
        () =>
          page.evaluate(
            () =>
              !document.querySelector('[role="dialog"]') &&
              document.activeElement?.matches("main h1 input") === true,
          ),
        2000,
      );
      if (renaming) await page.keyboard.press("Escape");
      const stage2 = await page.locator("main").getAttribute("data-chlorofil-card");
      await R.check(
        'F2a open a card from the switcher, Ctrl+K at once, ">rename card", Enter: the dialog closes and the stage title is in edit mode (the card menu\'s Rename path)',
        () => ({ ok: !!renaming && stage2 === B2.id, detail: J({ renaming, stage2 }) }),
      );
      await openPalette(page);
      await page.evaluate(() => document.getElementById("chlorofil-stage-title")?.focus());
      await frames(page, 2);
      const inDialog = await page.evaluate(
        () => !!document.activeElement?.closest('[role="dialog"]'),
      );
      await page.keyboard.press("Escape");
      const closed = await until(async () => (await switcher(page).count()) === 0, 1000);
      await R.check(
        "F2b with the palette open, focus moved to the stage H1 (a late navigation effect) comes back into the dialog; Escape still closes it",
        () => ({ ok: inDialog && !!closed, detail: J({ inDialog, closed }) }),
      );

      await call(page, "workspace.nav.focus", { cardId: Empty.id });
      await waitStage(page, Empty.id);
      await page.getByRole("button", { name: "Add note", exact: true }).click();
      const a3 = await until(
        () =>
          page.evaluate(() => {
            const el = document.activeElement;
            const tile = el?.closest("main article[data-chlorofil-card]");
            return el?.tagName === "INPUT" && tile
              ? { tile: tile.getAttribute("data-chlorofil-card"), value: el.value }
              : null;
          }),
        2000,
      );
      await page.keyboard.press("Escape");
      await R.check(
        'F3a "Add note" from the empty-state strip: focus on the new note\'s tile with its title in edit mode ("Note 1"), not <body>',
        () => ({ ok: a3?.value === "Note 1", detail: J(a3) }),
      );
      const items = await plus(page, titleBar(page), "Card");
      const a3b = await until(
        () =>
          page.evaluate(() =>
            document.activeElement?.tagName === "INPUT" ? document.activeElement.value : null,
          ),
        2000,
      );
      await page.keyboard.press("Escape");
      const tileFocus = await page.evaluate(() =>
        document.activeElement?.matches("main article[data-chlorofil-card]"),
      );
      await R.check(
        'F9a Plus on a container with children: menu "Add card" lists Card, Note, Link to existing card…, Trash, App, Filtered view, no Keyboard shortcuts (decision 204), no Assistant without a provider (decision 116), Probe and the Vue / Svelte / Solid / Lit counters (dev); "Card" adds "Empty 1" with its tile focused and title in edit mode; Escape leaves focus on the tile',
        () => ({
          ok:
            J(items) === J([...BUILT_IN_PLUS]) &&
            !items.includes("Keyboard shortcuts") &&
            a3b === "Empty 1" &&
            tileFocus,
          detail: J({ items, a3b, tileFocus }),
        }),
      );
      await plus(page, titleBar(page), "Note");
      await page.keyboard.press("Escape");
      const kids = (await nodeOf(page, Empty.id)).map((c) => `${c.type}:${c.title}`);
      await R.check(
        'F9b Plus → "Note" on a container that has children adds a note ("Note 2")',
        () => ({
          ok: J(kids) === J(["note:Note 1", "container:Empty 1", "note:Note 2"]),
          detail: J(kids),
        }),
      );
      await page.evaluate(() => {
        const view = {
          mount: (el, ctx) => {
            const p = document.createElement("p");
            p.textContent = ctx.meta.title;
            el.append(p);
            return {
              update() {},
              unmount() {
                p.remove();
              },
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
          type: "fxns-custom",
          label: "Custom",
          acceptsChildren: false,
        });
        window.__chlorofil.registerCardType({
          ...base,
          type: "fxns-notes",
          label: "Notebook",
          acceptsChildren: ["note"],
          defaultChildType: "note",
        });
      });
      await frames(page, 2);
      const items2 = await plus(page, titleBar(page), "Custom");
      await page.keyboard.press("Escape");
      const last = (await nodeOf(page, Empty.id)).at(-1);
      await R.check(
        'F9c registered third-party types are offered by Plus (Custom, Notebook, after the built-ins) and added ("Custom" → a fxns-custom card)',
        () => ({
          ok:
            J(items2) === J([...BUILT_IN_PLUS, "Custom", "Notebook"]) &&
            last?.type === "fxns-custom",
          detail: J({ items2, last }),
        }),
      );
      const nb = await call(page, "workspace.card.create", {
        parentId: Empty.id,
        type: "fxns-notes",
      });
      const nbTile = page.locator(`main article[data-chlorofil-card="${nb.structured.id}"]`);
      const direct = await plus(page, nbTile, "Card", "Add note");
      const nbKids = await nodeOf(page, nb.structured.id);
      await page.keyboard.press("Escape");
      await waitStage(page, "root");
      await until(
        () =>
          page.evaluate(() =>
            document
              .getAnimations()
              .every((a) => !a.effect?.pseudoElement?.startsWith("::view-transition")),
          ),
        1000,
      );
      await R.check(
        "F9d a type that accepts one addable type (notes only): Plus adds it directly, no menu",
        () => ({
          ok: direct === null && nbKids.length === 1 && nbKids[0].type === "note",
          detail: J({ direct, nbKids }),
        }),
      );
      const addBtn = titleBar(page).getByRole("button", { name: "Add card", exact: true });
      await addBtn.focus();
      await page.keyboard.press("ArrowDown");
      const kb = await until(
        () =>
          page.evaluate(() =>
            document.activeElement?.getAttribute("role") === "menuitem"
              ? document.activeElement.textContent.trim()
              : null,
          ),
        1000,
      );
      const expanded = await addBtn.getAttribute("aria-expanded");
      await page.keyboard.press("Escape");
      const back = await addBtn.evaluate((el) => el === document.activeElement);
      await R.check(
        'F9e keyboard: Down on Plus opens the menu on its first item ("Card", aria-expanded true); Escape closes it and returns focus to Plus',
        () => ({
          ok: kb === "Card" && expanded === "true" && back,
          detail: J({ kb, expanded, back }),
        }),
      );

      await call(page, "workspace.nav.focus", { cardId: "root" });
      await waitStage(page, "root");
      await openPalette(page);
      const fin = await typeQuery(page, "finances");
      await page.keyboard.press("Escape");
      await R.check(
        'F7 "finances": the exact title "Finances" ranks before "Finances 3"; the title group has the heading "Cards"',
        () => ({
          ok:
            fin[0]?.name.startsWith("Finances,") &&
            fin[1]?.name.startsWith("Finances 3") &&
            fin[0].group === "Cards",
          detail: J(fin.map((o) => `${o.group}|${o.name}`)),
        }),
      );

      const ap = await call(page, "card.note.append", { cardId: N.id, text: "Appended" });
      const ap2 = await call(page, "card.note.append", { cardId: N.id, text: " tail" });
      const txt = (await call(page, "workspace.card.get", { cardId: N.id })).structured.data.text;
      await R.check(
        'F8 card.note.append: "client." + "Appended" → "client.\\nAppended"; text starting with whitespace is joined as is',
        () => ({
          ok: !ap.isError && !ap2.isError && txt === "client.\nAppended tail",
          detail: J(txt),
        }),
      );

      await call(page, "workspace.nav.focus", { cardId: N.id });
      await waitStage(page, N.id);
      await openPalette(page);
      await page.keyboard.type(">append");
      await until(async () => (await optionsOf(page)).length === 1, 2000);
      await sleep(700);
      const before = await switcherLive(page).textContent();
      await page.keyboard.press("Enter");
      await switcher(page).getByLabel("Text", { exact: true }).waitFor({ timeout: 2000 });
      await sleep(700);
      const after = await switcherLive(page).textContent();
      await page.keyboard.press("Escape");
      await R.check(
        'F11 the form replaces the list: the "1 result" live-region text is cleared',
        () => ({ ok: before === "1 result" && after === "", detail: J({ before, after }) }),
      );
    },
  );
}

{
  const X = card("X");
  const Y = card("Y");
  await block("F5", { seedJson: seedOf([X, Y]) }, async ({ page }) => {
    const names = async () => {
      await call(page, "ui.switcher.open", { query: ">" });
      await switcher(page).waitFor({ timeout: 2000 });
      await until(async () => (await optionsOf(page)).length > 0, 2000);
      const n = (await optionsOf(page)).map((o) => o.name);
      await page.keyboard.press("Escape");
      await switcher(page).waitFor({ state: "detached", timeout: 2000 });
      return n;
    };
    const has = (list, n) => list.includes(n);
    const n0 = await names();
    await call(page, "workspace.nav.focus", { cardId: X.id });
    await waitStage(page, X.id);
    const n1 = await names();
    await page.evaluate(() => history.back());
    await waitStage(page, "root");
    const n2 = await names();
    await call(page, "workspace.card.rename", { cardId: Y.id, title: "Y2" });
    const n3 = await names();
    await until(
      () =>
        page.evaluate(
          ([k, y]) =>
            JSON.parse(localStorage.getItem(k) ?? "null")?.tree.children.find((c) => c.id === y)
              ?.title === "Y2",
          [V3_KEY, Y.id],
        ),
      3000,
    );
    await page.evaluate(
      ([k, y]) => {
        const s = JSON.parse(localStorage.getItem(k));
        s.tree.children.find((c) => c.id === y).title = "Y3";
        localStorage.setItem(k, JSON.stringify(s));
        window.dispatchEvent(
          new StorageEvent("storage", {
            key: k,
            newValue: JSON.stringify(s),
            storageArea: localStorage,
          }),
        );
      },
      [V3_KEY, Y.id],
    );
    const titleOfY = async () =>
      (await call(page, "workspace.card.get", { cardId: Y.id })).structured.meta.title;
    await until(async () => (await titleOfY()) === "Y3", 3000);
    const changed = await titleOfY();
    const n4 = await names();
    await R.check(
      "F5a fresh tab: no Back, Forward or Undo; after a navigation Back appears; after Back, Forward appears",
      () => ({
        ok:
          !has(n0, "Back") &&
          !has(n0, "Forward") &&
          !has(n0, "Undo") &&
          has(n1, "Back") &&
          !has(n1, "Forward") &&
          has(n2, "Forward"),
        detail: J({
          n0: n0.filter((n) => /Back|Forward|Undo/.test(n)),
          n1: n1.filter((n) => /Back|Forward|Undo/.test(n)),
          n2: n2.filter((n) => /Back|Forward|Undo/.test(n)),
        }),
      }),
    );
    await R.check(
      "F5b Undo listed after a change; hidden once the card changed since (another tab's save), where undo would refuse",
      () => ({
        ok: has(n3, "Undo") && changed === "Y3" && !has(n4, "Undo"),
        detail: J({ n3: has(n3, "Undo"), changed, n4: has(n4, "Undo") }),
      }),
    );
  });
}

{
  const counts = [1, 2, 3, 4, 5, 6, 7, 8, 13];
  const cards = counts.map((n) =>
    card(
      `C${n}`,
      Array.from({ length: n }, (_, i) => card(`c${n}.${i + 1} with a longer title`)),
    ),
  );
  await block("F10", { seedJson: seedOf(cards) }, async ({ page }) => {
    const r = [];
    for (const [i, c] of cards.entries()) {
      await page.locator(`main article[data-chlorofil-card="${c.id}"]`).scrollIntoViewIfNeeded();
      r.push(
        await page.evaluate(
          ([id, n]) => {
            const tile = document.querySelector(`main article[data-chlorofil-card="${id}"]`);
            const body = tile.querySelector(":scope > div");
            const bar = tile.querySelector(":scope > header");
            const count = bar.querySelector("[data-tile-count]");
            const h = bar.getBoundingClientRect(),
              l = count?.getBoundingClientRect();
            const grid = body.querySelector(".grid")?.getBoundingClientRect();
            const cut = [...body.querySelectorAll(".grid > *")].filter(
              (c) => c.getBoundingClientRect().bottom > grid.bottom + 0.5,
            ).length;
            return {
              n,
              text: count?.getAttribute("title"),
              cut,
              ok:
                !!l &&
                l.height > 0 &&
                l.bottom <= h.bottom &&
                l.top >= h.top &&
                l.right <= h.right &&
                cut === 0,
            };
          },
          [c.id, counts[i]],
        ),
      );
    }
    await R.check(
      'F10 container thumbnails with 1–8 and 13 children (long titles): the "N cards" rollup count is fully inside the tile\'s bar (decision 181) and no icon cell is clipped',
      () => ({
        ok: r.every((x) => x.ok && x.text === `${x.n} ${x.n === 1 ? "card" : "cards"}`),
        detail: J(r.filter((x) => !x.ok)),
      }),
    );
  });
}

for (const [label, hash] of [
  ["malformed", "#/c/1234-not-a-uuid"],
  ["unknown", "#/c/00000000-0000-4000-8000-00000000abcd"],
  ["bad escape", "#/c/%E0%A4%A"],
]) {
  await block(`F12 ${label}`, { seedJson: seedOf([card("Z")]), hash }, async ({ page }) => {
    await frames(page, 3);
    const r = await page.evaluate(() => ({
      hash: location.hash,
      notice: document.body.innerText.includes("Card not found"),
      stage: document.querySelector("main")?.getAttribute("data-chlorofil-card"),
    }));
    await R.check(
      `F12 ${label} deep link ${hash}: "Card not found", stage root, URL repaired to #/w/<ws>`,
      () => ({ ok: r.notice && r.stage === "root" && r.hash === cardHash("root"), detail: J(r) }),
    );
  });
}
await block(
  "F12 root alias",
  { seedJson: seedOf([card("Z")]), hash: "#/c/root" },
  async ({ page }) => {
    const r = await page.evaluate(() => ({
      hash: location.hash,
      notice: document.body.innerText.includes("Card not found"),
    }));
    await R.check(
      "F12 #/c/root opens the root without a notice and is rewritten to #/w/<ws>",
      () => ({
        ok: r.hash === cardHash("root") && !r.notice,
        detail: J(r),
      }),
    );
  },
);

{
  const dist = join(BUILDS, "variants", "lock-cards");
  if (want("S6") && existsSync(join(dist, "index.html"))) {
    await block(
      "S6",
      { seedJson: seedOf([card("X")]), setup: serveDist(dist), dev: false },
      async ({ page }) => {
        await openPalette(page);
        const opts = await typeQuery(page, ">", (o) => o.length > 0);
        await sleep(200);
        const names = (await optionsOf(page)).map((o) => o.name);
        await R.check(
          'S6 production build, layout locked (userCanChange false): ">" lists commands, none of them a "Layout: …" entry',
          () => ({
            ok: names.length > 0 && !names.some((n) => n.startsWith("Layout")),
            detail: J({ names, n: opts.length }),
          }),
        );
        await page.keyboard.press("Escape");
      },
    );
  } else if (want("S6")) {
    R.record(
      "S6 locked layout",
      false,
      "no lock-cards variant build: run through npm run test:e2e",
    );
  }
}

consoleCheck(R, log);
await browser.close();
R.finish();
