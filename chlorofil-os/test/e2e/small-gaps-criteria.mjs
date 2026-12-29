/**
 * Phase 5e — small shell provisions (plan decision 100). Exit criteria of
 * plan phase 5e: E<n> = exit criterion n (E10 is `npm run check` and the
 * other suites). React checks run on the dev server's app (`window.__chlorofil.registry`), Web
 * Components checks on test/e2e/fixtures/host/elements.html (`<chlorofil-workspace>.commands`); the
 * fixture card types are test/e2e/fixtures/small-gaps/types.ts, registered from the page through the dev
 * server's own module URLs. E9 routes /src/main.tsx to a scenario module that mounts with
 * `onError`. The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and `wc`; E1,
 * E3–E5 run on each, E2, E7 and E11 (scoped templates, decision 303) on each other than `wc` (any native shell gives
 * `window.__chlorofil`), E6 too, the React E9 (the React mount's `onError`) on `react`, the other
 * E9 on `wc`.
 * Usage: npm run test:e2e -- small-gaps-criteria   (env: ONLY=E1,E2,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  FIXTURES,
  V3_KEY,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  waitStage,
  J,
  sleep,
  untilWith,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("small-gaps-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
const DEMO = hostPage("wc");
const TOAST = "[data-chlorofil-toast]";

/* ------------------------------------------------------------------ seeds */

let k = 0;
const uid = () => `00000000-0000-4000-8e5e-${(++k).toString(16).padStart(12, "0")}`;
const node = (title, type = "container", data = {}, children = [], extra = {}) => ({
  id: uid(),
  title,
  type,
  data,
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
const seedOf = (children) => ({ [V3_KEY]: J({ tree: ROOT(children), ui: UI }) });

/** A plain workspace: a trash and three cards. */
const TRASH = () =>
  node("Trash", "trash", { retentionDays: 30 }, [], {
    capabilities: {},
  });
const PLAIN = () => seedOf([node("Alpha"), node("Beta"), node("Gamma"), TRASH()]);

/* ------------------------------------------------------------------ helpers */

const REACT_REGISTRY = "window.__chlorofil.registry";
const WC_REGISTRY = `document.querySelector("chlorofil-workspace").commands`;
/**
 * The shells of this run, `shellHosts()` (E2E_SHELL, else `react` and `wc`), as
 * `[name, host page path, registry expression]`; `wc` is named `elements`.
 */
const SHELLS = shellHosts().map(({ id, path }) =>
  id === "wc" ? ["elements", DEMO, WC_REGISTRY] : [id, path, REACT_REGISTRY],
);
/** The shell names of this run (`shellHosts()` ids). */
const RUN = new Set(shellHosts().map(({ id }) => id));
/** The host page paths of the shells other than `wc` (the `native` blocks run on each). */
const NATIVE = SHELLS.filter(([name]) => name !== "elements").map(([, hash]) => hash);
const call = (page, expr, name, args = {}, caller = "ui") =>
  page.evaluate(
    async ([n, a, c, e]) => {
      const reg = (0, eval)(e);
      const r = await reg.callTool(n, a, c);
      return {
        isError: !!r.isError,
        text: r.content[0]?.text ?? "",
        code: r.structuredContent?.code ?? null,
        structured: r.structuredContent ?? null,
      };
    },
    [name, args, caller, expr],
  );
const until = untilWith({ timeout: 3000 });
const waitRegistry = (page, expr) =>
  page.waitForFunction((e) => !!(0, eval)(e), expr, { timeout: 15000 });
const toastTexts = (page) => page.locator(`${TOAST} p`).allInnerTexts();
const idOf = async (page, expr, title, parent = "root") => {
  const list = await call(page, expr, "workspace.card.list", { parentId: parent });
  return list.structured.cards.find((c) => c.meta.title === title)?.meta.id ?? null;
};
/** Registers the fixture types in the page, through the dev server's module URLs. */
const registerFixtures = (page) =>
  page.evaluate(async () => {
    const core = await import("/src/core/index.ts");
    const { P5E_TYPES } = await import("/test/e2e/fixtures/small-gaps/types.ts");
    for (const def of P5E_TYPES) if (!core.getCardType(def.type)) core.registerCardType(def);
  });

/**
 * Runs check `id` in a fresh stage context; with `native` once on each host page of `NATIVE`;
 * with `shell` only when the run includes that shell.
 */
async function block(id, opts, body) {
  if (!want(id) || (opts.shell && !RUN.has(opts.shell))) return;
  for (const hash of opts.native ? NATIVE : [opts.hash]) {
    let c;
    try {
      c = await openStage(browser, {
        consoleLog: log,
        ...(opts.setup ? { setup: opts.setup } : {}),
        ...(opts.seeds ? { seeds: opts.seeds } : {}),
        ...(hash ? { hash } : {}),
      });
      await body(c);
    } catch (e) {
      R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

for (const [shell, hash, expr] of SHELLS) {
  await block("E1", { seeds: PLAIN(), hash }, async ({ page }) => {
    await waitRegistry(page, expr);
    await registerFixtures(page);
    const posted = await call(page, expr, "ui.notify", { level: "info", text: "From the console" });
    const fromConsole = await until(async () =>
      (await toastTexts(page)).includes("From the console"),
    );
    const made = await call(page, expr, "workspace.card.create", {
      parentId: "root",
      type: "fxsg-notify",
      title: "Notifier",
    });
    await call(page, expr, "workspace.nav.focus", { cardId: made.structured?.id });
    const fromCard = await until(async () =>
      (await toastTexts(page)).includes("Hello from the card"),
    );
    const cardToast = await page
      .locator(`${TOAST}`, { hasText: "Hello from the card" })
      .count()
      .catch(() => 0);
    const info = page.locator(TOAST, { hasText: "From the console" });
    const polite = await info.evaluate((el) => {
      const stack = el.closest("[data-toast-stack]");
      return (
        el.dataset.level === "info" &&
        !el.hasAttribute("role") &&
        stack?.getAttribute("aria-live") === "polite" &&
        stack.matches(":popover-open")
      );
    });
    await info.getByRole("button", { name: "Dismiss", exact: true }).click();
    const dismissed = await until(async () => (await info.count()) === 0);
    for (const t of await page
      .locator(TOAST)
      .evaluateAll((els) => els.map((e) => e.dataset.chlorofilToast)))
      await call(page, expr, "ui.notify.dismiss", { id: t });
    await call(page, expr, "ui.notify", { level: "error", text: "Broken", sticky: true });
    const alert = await until(() =>
      page.locator(`${TOAST}[role=alert]`, { hasText: "Broken" }).count(),
    );
    for (const n of [1, 2, 3, 4]) {
      await call(page, expr, "ui.notify", { level: "info", text: `Rapid ${n}`, sticky: true });
    }
    await frames(page, 2);
    const rapid = await toastTexts(page);
    R.record(
      `E1 ${shell}: ui.notify from the console and ctx.notify from a card show toasts (an info toast in the polite, open stack, no role; Dismiss removes it); an error toast is role=alert; four rapid notices show three`,
      !posted.isError &&
        !!fromConsole &&
        !!fromCard &&
        cardToast === 1 &&
        polite &&
        !!dismissed &&
        !!alert &&
        J(rapid) === J(["Rapid 2", "Rapid 3", "Rapid 4"]),
      J({ posted: posted.isError, fromConsole, fromCard, polite, dismissed, alert, rapid }),
    );

    for (const t of await page
      .locator(TOAST)
      .evaluateAll((els) => els.map((e) => e.dataset.chlorofilToast)))
      await call(page, expr, "ui.notify.dismiss", { id: t });
    await call(page, expr, "ui.notify", { level: "info", text: "Short lived" });
    await call(page, expr, "ui.notify", { level: "info", text: "Hovered" });
    await page.locator(TOAST, { hasText: "Hovered" }).hover();
    await sleep(5700);
    const after = await toastTexts(page);
    await page.mouse.move(5, 5);
    const leaves = await until(async () => !(await toastTexts(page)).includes("Hovered"), 6500);
    R.record(
      `E1 ${shell}: a non-sticky toast is gone after 5s; one hovered stays, and clears once the pointer leaves`,
      !after.includes("Short lived") && after.includes("Hovered") && !!leaves,
      J({ after, leaves }),
    );
  });
}

await block("E2", { seeds: PLAIN(), native: true }, async ({ page }) => {
  const expr = REACT_REGISTRY;
  await waitRegistry(page, expr);
  const alpha = await idOf(page, expr, "Alpha");
  const trashFromMenu = async (id) => {
    await page.locator(`[data-card-menu-button="${id}"]`).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  };
  await trashFromMenu(alpha);
  const toast = page.locator(TOAST, { hasText: "Moved Alpha to the trash" });
  const shown = await until(() => toast.count());
  const undo = toast.locator("[data-toast-action]");
  const label = shown ? await undo.innerText() : "";
  await undo.click();
  const restored = await until(async () => (await idOf(page, expr, "Alpha")) === alpha);
  const gone = await until(async () => (await toast.count()) === 0);

  const beta = await idOf(page, expr, "Beta");
  await trashFromMenu(beta);
  const second = page.locator(TOAST, { hasText: "Moved Beta to the trash" });
  await until(() => second.count());
  const before = await second.locator("[data-toast-action]").getAttribute("aria-disabled");
  const gamma = await idOf(page, expr, "Gamma");
  await call(page, expr, "workspace.card.rename", { cardId: gamma, title: "Gamma 2" });
  const disabled = await until(
    async () =>
      (await second.locator("[data-toast-action]").getAttribute("aria-disabled")) === "true",
  );
  R.record(
    'E2 trashing from the card menu shows "Moved … to the trash" with Undo; Undo restores it and removes the toast; after another undoable change the old toast\'s Undo is disabled',
    !!shown && label === "Undo" && !!restored && !!gone && before === null && !!disabled,
    J({ shown, label, restored, gone, before, disabled }),
  );
});

for (const [shell, hash, expr] of SHELLS) {
  await block("E3", { seeds: PLAIN(), hash: `${hash}#/c/not-a-real-id` }, async ({ page }) => {
    await waitRegistry(page, expr);
    const notFound = await until(async () => (await toastTexts(page)).includes("Card not found"));
    const stageNotice = await page.locator("main [role=status]").count();
    let rejected = true;
    if (shell === "elements") {
      await page.evaluate(() => {
        const store = document.querySelector("chlorofil-workspace").store;
        store.dispatch({
          type: "setSyncStatus",
          status: {
            state: "saved",
            pending: 0,
            conflicts: [],
            rejected: [{ id: "x", title: "Alpha", code: "move-cycle", message: "Cycle" }],
          },
        });
      });
      rejected = await until(() =>
        page.locator(`${TOAST}[role=alert]`, { hasText: "Moved elsewhere: Alpha" }).count(),
      );
    }
    R.record(
      `E3 ${shell}: "Card not found" (bad deep link)${shell === "elements" ? " and a sync rejection (an error toast)" : ""} appear as toasts; no stage notice element`,
      !!notFound && stageNotice === 0 && !!rejected,
      J({ notFound, stageNotice, rejected }),
    );
  });
}

for (const [shell, hash, expr] of SHELLS) {
  await block("E4", { seeds: PLAIN(), hash }, async ({ page }) => {
    await waitRegistry(page, expr);
    const keymap = await page.evaluate(
      async () =>
        new Set((await import("/src/core/browser/keys.ts")).KEYMAP.map((b) => b.name)).size,
    );
    const list = page.locator("main [data-shortcuts-list]");
    const focused = () => page.locator("main").getAttribute("data-chlorofil-card");
    const shortcutCards = async () =>
      (await call(page, expr, "workspace.card.list", { parentId: "root" })).structured.cards.filter(
        (c) => c.meta.type === "shortcuts",
      ).length;
    await page
      .locator("body")
      .click({ position: { x: 400, y: 2 } })
      .catch(() => {});
    await page.keyboard.press("Shift+?");
    const byQuestion = await until(() => list.isVisible());
    const cardId = await focused();
    const rows = await page.locator('main [data-shortcut="keymap"]').count();
    const shellRows = await page.locator('main [data-shortcut="shell"]').count();
    await page.keyboard.press("Escape");
    const closed = await until(async () => (await focused()) === "root");
    await page.keyboard.press("Control+/");
    const bySlash = await until(
      async () => (await list.isVisible()) && (await focused()) === cardId,
    );
    await page.keyboard.press("Escape");
    await until(async () => (await focused()) === "root");
    const stayed = (await focused()) === "root" && (await shortcutCards()) === 1;
    const sheet = list;

    const made = await call(page, expr, "workspace.card.create", {
      parentId: "root",
      type: "note",
      title: "Typing",
    });
    await call(page, expr, "workspace.nav.focus", { cardId: made.structured?.id });
    await waitStage(page, made.structured?.id);
    const area = page.locator("main textarea").first();
    await area.click();
    await page.keyboard.type("Why?");
    await sleep(200);
    const typedOpens = await sheet.isVisible().catch(() => false);
    const value = await area.inputValue();
    R.record(
      `E4 ${shell}: ? creates the shortcuts card under the root and focuses it; it lists every KEYMAP binding name (rows = distinct KEYMAP names) and the shell chords; Escape zooms out; Ctrl+/ focuses the same card (one shortcuts card); ? typed in a note does not open it`,
      !!byQuestion &&
        !!bySlash &&
        rows === keymap &&
        shellRows > 0 &&
        !!closed &&
        stayed &&
        !typedOpens &&
        value.endsWith("Why?"),
      J({
        byQuestion,
        bySlash,
        keymap,
        rows,
        shellRows,
        closed,
        stayed,
        typedOpens,
        value,
      }),
    );
  });
}

for (const [shell, hash, expr] of SHELLS) {
  await block("E5", { seeds: PLAIN(), hash }, async ({ page }) => {
    await waitRegistry(page, expr);
    const alpha = await idOf(page, expr, "Alpha");
    await call(page, expr, "ui.activity.open");
    const dialog = page.locator("main [data-activity-list]");
    await until(() => dialog.count());
    await call(page, expr, "workspace.nav.focus", { cardId: "root" });
    await waitStage(page, "root");
    await call(page, expr, "workspace.card.rename", { cardId: alpha, title: "Alpha 2" });
    const made = await call(
      page,
      expr,
      "workspace.card.create",
      { parentId: "root", title: "Made by the assistant" },
      "assistant",
    );
    await call(page, expr, "ui.activity.open");
    await until(async () =>
      (await dialog.locator("[data-activity-entry]").first().innerText()).includes(
        "Made by the assistant",
      ),
    );
    const entries = await dialog.locator("[data-activity-entry]").evaluateAll((els) =>
      els.map((e) => ({
        actor: e.dataset.actor,
        text: e.innerText,
        cards: [...e.querySelectorAll("[data-activity-card]")].map((b) => b.dataset.activityCard),
        undo: !!e.querySelector("[data-activity-undo]"),
      })),
    );
    const [newest, older] = entries;
    await dialog.locator("[data-activity-undo]").first().click();
    const undone = await until(
      async () => (await idOf(page, expr, "Made by the assistant")) === null,
    );
    const now = await until(async () => {
      const undoable = dialog.locator("[data-activity-entry]", {
        has: page.locator("[data-activity-undo]"),
      });
      return (await undoable.count()) === 1 && (await undoable.innerText()).includes("Rename")
        ? true
        : undefined;
    });
    await dialog.locator(`[data-activity-card="${alpha}"]`).first().click();
    const opened = (await waitStage(page, alpha)) === alpha;
    R.record(
      `E5 ${shell}: the activity card (decision 187) lists the last changes with caller and card links (newest: assistant, "Made by the assistant", Undo); Undo on it works; a card link opens the card`,
      !made.isError &&
        newest?.actor === "assistant" &&
        newest.cards.includes(made.structured?.id) &&
        newest.undo &&
        older?.actor === "user" &&
        older.cards.includes(alpha) &&
        !older.undo &&
        !!undone &&
        !!now &&
        opened,
      J({ entries, undone, now, opened }),
    );
  });
}

/* ================================================================== E6 Markdown */

const mdSeed = () => {
  const beta = node("Beta Corp");
  const kickoff = node("Kickoff", "note", { text: "Agenda:\nscope\nbudget" });
  const acme = node("Acme & Co", "container", {}, [
    kickoff,
    node("Beta link", "link", { target: { ref: beta.id } }),
  ]);
  let deep = node("Deep 6", "container", {}, [node("Deep note", "note", { text: "bottom" })]);
  for (const n of [5, 4, 3, 2, 1]) deep = node(`Deep ${n}`, "container", {}, [deep]);
  const old = node("Old", "container", {}, [], {
    binned: { bin: "trash", from: "root", index: 0, at: "2026-10-01T00:00:00.000Z" },
  });
  return seedOf([
    node("Clients", "container", {}, [acme, beta]),
    node("Inbox", "note", { text: "Call back [Ann]" }),
    deep,
    node("Templates", "templates", {}, [node("Client")], { capabilities: { canMoveOut: false } }),
    node("Trash", "trash", { retentionDays: 30 }, [old]),
    node("Shortcut", "link", { target: { ref: kickoff.id } }),
  ]);
};

await block("E6", { seeds: mdSeed(), native: true }, async ({ page }) => {
  const expr = REACT_REGISTRY;
  await waitRegistry(page, expr);
  const r = await call(page, expr, "workspace.export.markdown", {}, "assistant");
  const expected = readFileSync(join(FIXTURES, "small-gaps", "workspace.md"), "utf8");
  const md = r.structured?.file?.text ?? "";
  R.record(
    "E6 Markdown export of the seeded workspace matches test/e2e/fixtures/small-gaps/workspace.md; trash and templates absent",
    md === expected && !md.includes("Old") && !md.includes("Client\n") && !md.includes("Templates"),
    md === expected ? r.structured?.file?.name : J(md),
  );
});

await block("E7", { seeds: PLAIN(), native: true }, async ({ page }) => {
  const expr = REACT_REGISTRY;
  await waitRegistry(page, expr);
  await registerFixtures(page);
  await page.locator("[data-workspace-menu-button]").first().click();
  await page.getByRole("menuitem", { name: "Templates" }).click();
  const templates = await until(() => idOf(page, expr, "Templates"));
  const onStage = (await waitStage(page, templates)) === templates;
  const client = await call(page, expr, "workspace.card.create", {
    parentId: templates,
    title: "Client",
  });
  const clientId = client.structured?.id;
  await call(page, expr, "workspace.card.create", { parentId: clientId, title: "Projects" });
  await call(page, expr, "workspace.card.create", {
    parentId: clientId,
    type: "fxsg-fact",
    title: "Hours",
  });
  const rootFacts = (await call(page, expr, "workspace.card.get", { cardId: "root" })).structured
    ?.summary?.facts;
  const search = await call(page, expr, "workspace.search", { query: "Projects" });
  const searchHits = J(search.structured);

  await call(page, expr, "workspace.nav.focus", { cardId: "root" });
  const beta = await idOf(page, expr, "Beta");
  await waitStage(page, "root");
  await page
    .locator(`main article[data-chlorofil-card="${beta}"] header button[aria-label="Add card"]`)
    .click();
  const item = page.getByRole("menuitem", { name: "New from template ▸ Client" });
  const listed = await until(() => item.count());
  await item.click();
  const copy = await until(() => idOf(page, expr, "Client", beta));
  const focusedIs = (selector) =>
    until(() => page.evaluate((sel) => !!document.activeElement?.matches(sel), selector));
  const plusFocus = await focusedIs(`main button[data-chlorofil-card="${copy}"]`);
  const kids = copy
    ? (await call(page, expr, "workspace.card.list", { parentId: copy })).structured.cards.map(
        (c) => c.meta.title,
      )
    : [];
  const factsAfter = (await call(page, expr, "workspace.card.get", { cardId: "root" })).structured
    ?.summary?.facts;

  const notesOnly = await call(page, expr, "workspace.card.create", {
    parentId: "root",
    type: "fxsg-notes-only",
    title: "Notes only",
  });
  const refused = await call(page, expr, "workspace.template.use", {
    templateId: clientId,
    parentId: notesOnly.structured?.id,
  });
  await call(page, expr, "workspace.nav.focus", { cardId: notesOnly.structured?.id });
  await page.keyboard.press("Control+k");
  await page.keyboard.type(">New from template");
  const palette = page.getByRole("dialog", { name: "Jump to card" });
  const paletteAnswered = await until(
    async () =>
      (await palette.getByRole("option").count()) > 0 ||
      (await palette.innerText()).includes("No commands match."),
  );
  const paletteRefused = await page.getByRole("option", { name: /New from template/ }).count();
  await page.keyboard.press("Escape");
  await call(page, expr, "workspace.nav.focus", { cardId: beta });
  await waitStage(page, beta);
  await page.keyboard.press("Control+k");
  await page.keyboard.type(">New from template");
  const paletteListed = await until(() =>
    page.getByRole("option", { name: /New from template ▸ Client/ }).count(),
  );
  await page.keyboard.press("Enter");
  const second = await until(async () => {
    const list = await call(page, expr, "workspace.card.list", { parentId: beta });
    return list.structured.cards.map((c) => c.meta.id).find((id) => id !== copy) ?? null;
  });
  const paletteFocus = await focusedIs(`main article[data-chlorofil-card="${second}"] input`);
  const toasts = await toastTexts(page);
  await page.keyboard.press("Escape");
  const notTemplate = await call(page, expr, "workspace.template.use", {
    templateId: beta,
    parentId: "root",
  });
  R.record(
    'E7 workspace menu "Templates" creates and opens the templates card; "New from template ▸ Client" on a card that accepts it copies it with both children and focuses the copy (Plus on a tile: its icon; the palette on the stage card: its tile with the title in edit mode, no "Copied" toast); a parent refusing the type does not list it (Plus, palette, tool refused); templates are not in search or rollups; a non-template is refused notATemplate',
    onStage &&
      !!listed &&
      J(kids) === J(["Projects", "Hours"]) &&
      rootFacts?.hours === undefined &&
      factsAfter?.hours === 5 &&
      !searchHits.includes("Projects") &&
      refused.isError &&
      !!paletteAnswered &&
      paletteRefused === 0 &&
      !!paletteListed &&
      plusFocus &&
      paletteFocus &&
      !toasts.some((t) => t.startsWith("Copied")) &&
      notTemplate.code === "notATemplate",
    J({
      onStage,
      listed,
      kids,
      rootFacts,
      factsAfter,
      searchHits,
      refused: refused.code,
      paletteAnswered,
      paletteRefused,
      paletteListed,
      plusFocus,
      paletteFocus,
      toasts,
      notTemplate: notTemplate.code,
    }),
  );
});

{
  const inner = node("Inner");
  const beta = node("Beta", "container", {}, [inner]);
  const alpha = node("Alpha");
  const preset = node("Preset", "container", {}, [node("Part")]);
  const templates = node("Templates", "templates", {}, [preset], {
    capabilities: { canMoveOut: false },
  });
  await block(
    "E11",
    { seeds: seedOf([alpha, beta, node("Gamma"), templates, TRASH()]), native: true },
    async ({ page }) => {
      const expr = REACT_REGISTRY;
      await waitRegistry(page, expr);
      const scoped = await call(page, expr, "workspace.template.setScope", {
        templateId: preset.id,
        under: [beta.id],
      });
      const stored = (await call(page, expr, "workspace.card.get", { cardId: templates.id }))
        .structured?.data?.scopes?.[preset.id];
      const plusItems = async (id) => {
        await page
          .locator(`main article[data-chlorofil-card="${id}"] header button[aria-label="Add card"]`)
          .click();
        await until(() => page.getByRole("menuitem").count());
        const names = await page.getByRole("menuitem").allInnerTexts();
        await page.keyboard.press("Escape");
        return names.map((n) => n.trim());
      };
      await waitStage(page, "root");
      const onBeta = await plusItems(beta.id);
      const onAlpha = await plusItems(alpha.id);
      const listedFor = async (parentId) =>
        (
          await call(page, expr, "workspace.template.list", { parentId })
        ).structured?.templates?.map((t) => t.meta.title) ?? [];
      const listAlpha = await listedFor(alpha.id);
      const listInner = await listedFor(inner.id);
      const intoInner = await call(page, expr, "workspace.template.use", {
        templateId: preset.id,
        parentId: inner.id,
      });
      const intoAlpha = await call(page, expr, "workspace.template.use", {
        templateId: preset.id,
        parentId: alpha.id,
      });
      await call(page, expr, "workspace.template.setScope", { templateId: preset.id });
      const cleared = await call(page, expr, "workspace.template.use", {
        templateId: preset.id,
        parentId: alpha.id,
      });
      const item = "New from template ▸ Preset";
      R.record(
        "E11 a template scoped under Beta (workspace.template.setScope, decision 303) is offered by Plus on Beta, not on Alpha; template.list { parentId } and template.use follow (templateOutOfScope outside); cleared, it is offered everywhere again",
        !scoped.isError &&
          J(stored) === J({ under: [beta.id] }) &&
          onBeta.includes(item) &&
          !onAlpha.includes(item) &&
          J(listAlpha) === J([]) &&
          J(listInner) === J(["Preset"]) &&
          !intoInner.isError &&
          intoAlpha.code === "templateOutOfScope" &&
          !cleared.isError,
        J({
          scoped: scoped.code,
          stored,
          onBeta,
          onAlpha,
          listAlpha,
          listInner,
          intoInner: intoInner.code,
          intoAlpha: intoAlpha.code,
          cleared: cleared.code,
        }),
      );
    },
  );
}

/* ================================================================== E9 onError */

const SCENARIO = `
import { mountChlorofil } from "{{MOUNT}}";
import { registerCardType } from "{{CORE}}";
import { P5E_TYPES } from "/test/e2e/fixtures/small-gaps/types.ts";
import "{{CSS}}";
for (const def of P5E_TYPES) registerCardType(def);
window.__fxsgErrors = [];
mountChlorofil(document.getElementById("root"), {
  onError: (error, info) => window.__fxsgErrors.push({ message: String(error?.message ?? error), ...info }),
});
`;

/** Routes /src/main.tsx to the scenario module, on the dev server's own import URLs. */
async function routeScenario(context) {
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

await block("E9", { seeds: PLAIN(), setup: routeScenario, shell: "react" }, async ({ page }) => {
  const expr = REACT_REGISTRY;
  await waitRegistry(page, expr);
  const lit = await call(page, expr, "workspace.card.create", {
    parentId: "root",
    type: "fxtr-lit",
    title: "Lit",
  });
  const sync = await call(page, expr, "workspace.card.create", {
    parentId: "root",
    type: "fxsg-sync-throws",
    title: "Sync",
  });
  await call(page, expr, "workspace.nav.focus", { cardId: lit.structured?.id });
  const litError = await until(() =>
    page.evaluate(() => window.__fxsgErrors.find((e) => e.type === "fxtr-lit")),
  );
  await call(page, expr, "workspace.nav.focus", { cardId: sync.structured?.id });
  const syncError = await until(() =>
    page.evaluate(() => window.__fxsgErrors.find((e) => e.type === "fxsg-sync-throws")),
  );
  R.record(
    "E9 React onError receives a Lit view's async throw and a sync throw, with cardId, type and size",
    litError?.cardId === lit.structured?.id &&
      litError?.size === "full" &&
      litError?.phase === "view" &&
      /lit boom/.test(litError?.message) &&
      syncError?.cardId === sync.structured?.id &&
      /sync boom/.test(syncError?.message),
    J({ litError, syncError }),
  );
});

await block("E9", { seeds: PLAIN(), hash: DEMO, shell: "wc" }, async ({ page }) => {
  const expr = WC_REGISTRY;
  await waitRegistry(page, expr);
  await registerFixtures(page);
  await page.evaluate(() => {
    window.__fxsgErrors = [];
    document.querySelector("chlorofil-workspace").addEventListener("error", (e) => {
      window.__fxsgErrors.push({ message: String(e.detail.error?.message), ...e.detail, error: 0 });
    });
  });
  const lit = await call(page, expr, "workspace.card.create", {
    parentId: "root",
    type: "fxtr-lit",
    title: "Lit",
  });
  const sync = await call(page, expr, "workspace.card.create", {
    parentId: "root",
    type: "fxsg-sync-throws",
    title: "Sync",
  });
  await call(page, expr, "workspace.nav.focus", { cardId: lit.structured?.id });
  const litError = await until(() =>
    page.evaluate(() => window.__fxsgErrors.find((e) => e.type === "fxtr-lit")),
  );
  await call(page, expr, "workspace.nav.focus", { cardId: sync.structured?.id });
  const syncError = await until(() =>
    page.evaluate(() => window.__fxsgErrors.find((e) => e.type === "fxsg-sync-throws")),
  );
  R.record(
    "E9 <chlorofil-workspace> `error` event for a Lit view's async throw and a sync throw, with cardId and type",
    litError?.cardId === lit.structured?.id &&
      /lit boom/.test(litError?.message) &&
      syncError?.cardId === sync.structured?.id &&
      /sync boom/.test(syncError?.message),
    J({ litError, syncError }),
  );
});

consoleCheck(
  R,
  log.filter((l) => !/(lit|sync) boom|failed to render/i.test(l.text)),
);
await browser.close();
R.finish();
