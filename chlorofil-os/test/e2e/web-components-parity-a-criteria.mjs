/**
 * The Web Components shell (src/elements; spec 09-architecture §5) on its demo page,
 * test/e2e/fixtures/host/elements.html (dev server): parity with the React shell, part A (plan
 * decision 91, decisions 133–135).
 * Every ID carries the tag `PA` where the three Web Components suites share it ("9A S1",
 * "PA S1"; "PA P1" / "PB P1", likewise P2, D1, D2, X1, X2). Fresh browser contexts; one browser.
 * Usage: npm run test:e2e -- web-components-parity-a-criteria   (env: ONLY=PA S1,PA P1,...; DEBUG=1)
 */
import {
  J,
  V3_KEY,
  consoleCheck,
  createReporter,
  frames,
  launch,
  openStage,
  readBaseline,
  seedFromBaseline,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("web-components-parity-a-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const DEMO = hostPage("wc");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();

/**
 * Parity part A (tag PA; plan decision 91, decisions 133–135): the card menu (spec 05-shell
 * §3) from the tile `⋮`, right-click, Shift+F10 and a panel row, with the React shell's items and
 * no Watch group left in the workspace menu (M1–M4); the workspace menu drawn as the React
 * shell's (shell-common's model and classes: icons, Ctrl hints, checks at the right end, the
 * "Saved" status line, M5); the delete dialog (spec 05-shell §4.6, PA D1–D2); Settings (spec
 * 05-shell §4.4, PA S1); the Move picker (spec 05-shell §4.5, PA P1–P2); Plus's reveal (spec
 * 05-shell §4.2, R1); recommended actions, the broken link's Delete link and "Link to existing
 * card…" included (spec 04-facts-query §6, DS §3.9, A1–A3); the export and import tools and their
 * workspace menu items (spec 06-persistence-sync §3, PA X1–X2); Open from the tile and the card
 * menu calls `workspace.nav.focus` with `open` (spec 05-shell §4.8, O1). Seed:
 * fixtures/baseline-storage.txt in the current shape (lib `seedFromBaseline`): cards 1–6, 3 and
 * 5 with children. Locators pierce the open shadow roots; in-page reads walk `shadowRoot`s.
 */
async function parityA() {
  const ROOT_SEED = seedFromBaseline(BASELINE);
  const ID = {
    c1: B.tree.children[0].id,
    c2: B.tree.children[1].id,
    c3: B.tree.children[2].id,
    c5: B.tree.children[4].id,
    c6: B.tree.children[5].id,
  };

  /* ------------------------------------------------------------------ helpers */
  const settle = async (page) => {
    await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
    await frames(page, 3);
  };
  const tile = (page, name) => page.locator("main").getByRole("article", { name, exact: true });
  const cardMenu = (page) => page.getByRole("menu", { name: /^Actions for / });
  const menuItems = (menu) =>
    menu
      .locator('[role^="menuitem"], [role="separator"]')
      .evaluateAll((els) =>
        els.map((e) => (e.getAttribute("role") === "separator" ? "|" : e.textContent.trim())),
      );
  const dialog = (page, name) => page.locator(`[data-dialog="${name}"]`);
  /** The focused element through the open shadow roots, and the card of the tree it lives in. */
  const focused = (page) =>
    page.evaluate(() => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      if (!a) return null;
      const host = a.getRootNode().host;
      return {
        tag: a.tagName.toLowerCase(),
        card: a.getAttribute("data-chlorofil-card"),
        menuButton: a.getAttribute("data-card-menu-button"),
        hostCard: host?.getAttribute?.("card-id") ?? null,
      };
    });
  const state = (page) =>
    page.evaluate(() => {
      const s = document.querySelector("chlorofil-workspace").store.getState();
      const walk = (n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        children: n.children.map(walk),
      });
      return { tree: walk(s.tree), focusId: s.ui.focusId };
    });
  const childIds = (node) => node.children.map((c) => c.id);
  const find = (node, id) => {
    if (node.id === id) return node;
    for (const c of node.children) {
      const hit = find(c, id);
      if (hit) return hit;
    }
    return null;
  };
  const callTool = (page, tool, args) =>
    page.evaluate(
      ([t, a]) => document.querySelector("chlorofil-workspace").commands.callTool(t, a, "ui"),
      [tool, args],
    );
  /**
   * Waits until the stage focuses `id`: a zoom applies its focus change inside the view transition,
   * a few frames after the click (shell-common/zoomTransition.ts).
   */
  const focusLanded = async (page, id) => {
    await page
      .waitForFunction(
        (want) =>
          document.querySelector("chlorofil-workspace").store.getState().ui.focusId === want,
        id,
        { timeout: 3000 },
      )
      .catch(() => {});
    await frames(page, 2);
  };

  const openTileMenu = async (page, name) => {
    await tile(page, name).getByRole("button", { name: "Card actions", exact: true }).click();
    await cardMenu(page).waitFor({ timeout: 3000 });
    return cardMenu(page);
  };

  async function criterion(name, opts, body) {
    if (!want(name)) return;
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: ROOT_SEED },
        consoleLog: log,
        hash: DEMO,
        ...opts,
      });
      await settle(c.page);
      await body(c);
    } catch (e) {
      R.record(`${name} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  await criterion("M1", {}, async ({ page }) => {
    const menu = await openTileMenu(page, "5 New Card");
    const items = (await menuItems(menu)).map((t) => (t.startsWith("Duplicate") ? "Duplicate" : t));
    const expanded = await tile(page, "5 New Card")
      .getByRole("button", { name: "Card actions", exact: true })
      .getAttribute("aria-expanded");
    const first = await focused(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    const last = await menu.evaluate((m) => m.getRootNode().activeElement?.textContent?.trim());
    await page.keyboard.press("Escape");
    await frames(page, 2);
    const after = await focused(page);
    const open = await cardMenu(page).count();
    const stage = (await state(page)).focusId;
    await R.check(
      "M1 tile ⋮: the card menu (Open | Rename, Pin, Dock, Size | Copy link, Copy card ID | Move to…, Duplicate | History, Settings | Delete), first item focused, aria-expanded; End → Delete; Escape closes (consumed: stage stays root) and focus returns to the ⋮",
      () => ({
        ok:
          J(items) ===
            J([
              "Open",
              "|",
              "Rename",
              "Pin to panel",
              "Dock to side",
              "Size",
              "|",
              "Copy link",
              "Copy card ID",
              "|",
              "Move to…",
              "Duplicate",
              "|",
              "History",
              "Settings",
              "|",
              "Delete",
            ]) &&
          expanded === "true" &&
          first?.tag === "button" &&
          last === "Delete" &&
          open === 0 &&
          stage === "root" &&
          after?.menuButton === ID.c5,
        detail: J({ items, expanded, first, last, after, open, stage }),
      }),
    );
  });

  await criterion("M2", {}, async ({ page }) => {
    const t = tile(page, "1 New Card");
    await t.click({ button: "right", position: { x: 140, y: 200 } });
    const byPointer = await cardMenu(page)
      .waitFor({ timeout: 2000 })
      .then(() => cardMenu(page).getAttribute("aria-label"))
      .catch(() => null);
    await page.keyboard.press("Escape");
    await t.evaluate((a) => a.focus());
    await page.keyboard.press("Shift+F10");
    const byKey = await cardMenu(page)
      .waitFor({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    await page.keyboard.press("Escape");
    const back = await focused(page);
    await R.check(
      "M2 right-click on a tile and Shift+F10 on the focused tile open its card menu; Escape returns focus to the tile",
      () => ({
        ok: byPointer === "Actions for New Card" && byKey && back?.card === ID.c1,
        detail: J({ byPointer, byKey, back }),
      }),
    );
  });

  await criterion("M3", {}, async ({ page }) => {
    await page.getByRole("button", { name: "Show navigation panel", exact: true }).first().click();
    await frames(page, 3);
    const row = page.locator(`#chlorofil-nav-panel [role=treeitem][data-tree-id="${ID.c3}"]`);
    await row.click({ button: "right" });
    const opened = await cardMenu(page)
      .waitFor({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    await cardMenu(page).getByRole("menuitem", { name: "Duplicate" }).click();
    await frames(page, 3);
    const s = await state(page);
    await R.check(
      "M3 right-click on a panel row opens that card's menu; Duplicate copies card 3 beside it (root has 7 children, the copy right after 3)",
      () => ({
        ok:
          opened &&
          s.tree.children.length === 7 &&
          s.tree.children[2].id === ID.c3 &&
          s.tree.children[3].title.startsWith("Probe Alpha"),
        detail: J({ opened, titles: s.tree.children.map((c) => c.title) }),
      }),
    );
  });

  await criterion("M4", {}, async ({ page }) => {
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const groups = await page
      .locator('[role="menu"][aria-label="Workspace menu"] [role="group"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    await page.keyboard.press("Escape");
    const stageMenu = page
      .locator("main > header")
      .getByRole("button", { name: "Card actions", exact: true });
    const stageButton = await stageMenu.count();
    await page.locator("main > header").click({ button: "right", position: { x: 4, y: 4 } });
    const titleBar = await cardMenu(page)
      .waitFor({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    await page.keyboard.press("Escape");
    await R.check(
      'M4 workspace menu groups: no "This card" (the Watch items are in the card menu), a Data group; the stage title bar has its ⋮ and right-click opens the stage card\'s menu',
      () => ({
        ok:
          !groups.includes("This card") && groups.includes("Data") && stageButton === 1 && titleBar,
        detail: J({ groups, stageButton, titleBar }),
      }),
    );
  });

  await criterion("M5", {}, async ({ page }) => {
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const menu = page.locator('[role="menu"][aria-label="Workspace menu"]:not([hidden])').first();
    await menu.waitFor({ state: "visible" });
    const m = await menu.evaluate((el) => {
      const items = [...el.querySelectorAll('[role^="menuitem"]')];
      const label = (i) => i.dataset.label;
      const svg = (n) => n?.tagName.toLowerCase() === "svg";
      const checked = items.filter((i) => i.getAttribute("aria-checked") === "true");
      const status = el.getRootNode().getElementById(el.getAttribute("aria-describedby") ?? "");
      return {
        noIcon: items.filter((i) => !svg(i.firstElementChild)).map(label),
        hints: items
          .filter((i) => i.hasAttribute("aria-keyshortcuts"))
          .map((i) => `${label(i)}=${i.lastElementChild?.textContent.trim()}`),
        checksRight: checked.map((i) => {
          const text = [...i.children].find((c) => c.textContent.trim() === label(i));
          const last = i.lastElementChild;
          return (
            svg(last) && last.getBoundingClientRect().left >= text.getBoundingClientRect().right
          );
        }),
        status: status?.textContent.trim() ?? null,
        statusLast: !!status && el.lastElementChild?.contains(status) === true,
      };
    });
    await page.keyboard.press("Escape");
    await R.check(
      "M5 the workspace menu as the React shell's: an icon on every item but the workspace and layout choices (decision 250: the Workspaces group is always there), Ctrl K / Ctrl \\ / Ctrl / hints, checks at the right end, \"Saved\" as the last line (the menu's description)",
      () => ({
        ok:
          m.noIcon.join("|") === "ChloroFilOS Workspace|Cards|Classic" &&
          m.hints.join("|") ===
            "Jump to card…=Ctrl K|Show navigation panel=Ctrl \\|Keyboard shortcuts=Ctrl /" &&
          m.checksRight.length === 3 &&
          m.checksRight.every(Boolean) &&
          m.status === "Saved" &&
          m.statusLast,
        detail: J(m),
      }),
    );
  });

  await criterion("PA D1", {}, async ({ page }) => {
    let menu = await openTileMenu(page, "5 New Card");
    await menu.getByRole("menuitem", { name: "Delete" }).click();
    const d = dialog(page, "delete");
    await d.waitFor({ timeout: 2000 });
    const text = (await d.innerText()).replace(/\s+/g, " ");
    const role = await d.getAttribute("role");
    const def = await focused(page);
    await page.keyboard.press("Escape");
    await frames(page, 2);
    const kept = childIds((await state(page)).tree).includes(ID.c5);
    const closed = (await d.count()) === 0;
    const stage = (await state(page)).focusId;
    menu = await openTileMenu(page, "5 New Card");
    await menu.getByRole("menuitem", { name: "Delete" }).click();
    await d.locator("[data-dialog-confirm]").click();
    await frames(page, 4);
    const s = await state(page);
    const next = await focused(page);
    await R.check(
      "PA D1 Delete on card 5 (3 cards inside): the dialog \"Delete 'New Card' and 3 cards inside it? … You can undo this on this device.\", Cancel focused; Escape cancels (card kept, stage stays); Delete removes it and focus goes to the next sibling's tile (6)",
      () => ({
        ok:
          role === "dialog" &&
          text.includes("Delete 'New Card' and 3 cards inside it?") &&
          text.includes("You can undo this on this device.") &&
          def?.tag === "button" &&
          kept &&
          closed &&
          stage === "root" &&
          !childIds(s.tree).includes(ID.c5) &&
          next?.card === ID.c6,
        detail: J({ text, role, def, kept, closed, stage, next }),
      }),
    );
  });

  await criterion("PA D2", {}, async ({ page }) => {
    const menu = await openTileMenu(page, "1 New Card");
    await menu.getByRole("menuitem", { name: "Delete" }).click();
    await frames(page, 4);
    const asked = await dialog(page, "delete").count();
    const s = await state(page);
    const next = await focused(page);
    await R.check(
      "PA D2 Delete on an empty leaf with default data: no dialog, the card is gone, focus on the next tile (2)",
      () => ({
        ok: asked === 0 && !childIds(s.tree).includes(ID.c1) && next?.card === ID.c2,
        detail: J({ asked, next }),
      }),
    );
  });

  await criterion("PA S1", {}, async ({ page }) => {
    const menu = await openTileMenu(page, "3 Probe Alpha");
    await menu.getByRole("menuitem", { name: "Settings" }).click();
    const d = dialog(page, "settings");
    await d.waitFor({ timeout: 2000 });
    const heading = await d.locator("h2").innerText();
    const uuid = await d.locator("[data-settings-uuid]").innerText();
    const text = await d.innerText();
    const inside = await focused(page);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const trapped = await page.evaluate(() => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      return !!a?.closest('[data-dialog="settings"]');
    });
    await page.keyboard.press("Escape");
    await frames(page, 2);
    const after = await focused(page);
    const stage = (await state(page)).focusId;
    await R.check(
      'PA S1 Settings from the card menu: "Settings: Probe Alpha", the UUID row, Home path and counts; Close focused, Tab stays inside; Escape closes (stage stays root), focus back on the ⋮',
      () => ({
        ok:
          heading === "Settings: Probe Alpha" &&
          uuid === ID.c3 &&
          text.includes("Home path") &&
          text.includes("2 direct, 3 in all") &&
          inside?.tag === "button" &&
          trapped &&
          after?.menuButton === ID.c3 &&
          stage === "root",
        detail: J({ heading, uuid, inside, trapped, after, stage }),
      }),
    );
  });

  await criterion("PA P1", {}, async ({ page }) => {
    const menu = await openTileMenu(page, "1 New Card");
    await menu.getByRole("menuitem", { name: "Move to…" }).click();
    const d = dialog(page, "picker");
    await d.waitFor({ timeout: 2000 });
    const title = await d.locator("h2").innerText();
    const root = d.locator('[role="option"][data-picker-id="root"]');
    const self = d.locator(`[role="option"][data-picker-id="${ID.c1}"]`);
    const rootReason = await root.getAttribute("aria-description");
    const selfDisabled = await self.getAttribute("aria-disabled");
    const filter = d.getByRole("combobox", { name: "Filter cards" });
    const filterFocused = (await focused(page))?.tag === "input";
    await filter.fill("Probe");
    const shown = await d.locator('[role="option"]').count();
    await page.keyboard.press("Enter");
    await frames(page, 4);
    const s = await state(page);
    await R.check(
      'PA P1 Move to… on card 1: the picker "Move “New Card” to…", root disabled "Already in this card", card 1 itself disabled; the filter (focused) narrows to "Probe Alpha"; Enter moves card 1 into 3 as its last child and closes; the stage stays root',
      async () => ({
        ok:
          title === "Move “New Card” to…" &&
          rootReason === "Already in this card" &&
          selfDisabled === "true" &&
          filterFocused &&
          shown === 1 &&
          find(s.tree, ID.c3)?.children.at(-1)?.id === ID.c1 &&
          (await dialog(page, "picker").count()) === 0 &&
          s.focusId === "root",
        detail: J({ title, rootReason, selfDisabled, filterFocused, shown }),
      }),
    );
  });

  await criterion("PA P2", {}, async ({ page }) => {
    const menu = await openTileMenu(page, "2 New Card");
    await menu.getByRole("menuitem", { name: "Move to…" }).click();
    const d = dialog(page, "picker");
    await d.waitFor({ timeout: 2000 });
    await d.getByRole("radio", { name: "Copy" }).click();
    const title = await d.locator("h2").innerText();
    const rootOk = await d
      .locator('[role="option"][data-picker-id="root"]')
      .getAttribute("aria-disabled");
    await d.locator(`[role="option"][data-picker-id="${ID.c6}"]`).click();
    await frames(page, 4);
    const s = await state(page);
    await R.check(
      "PA P2 the Move / Copy toggle: Copy mode retitles the picker and enables root; choosing 6 copies card 2 there (2 stays at root)",
      () => ({
        ok:
          title.startsWith("Copy") &&
          rootOk === null &&
          childIds(s.tree).includes(ID.c2) &&
          find(s.tree, ID.c6)?.children.length === 11,
        detail: J({ title, rootOk, six: find(s.tree, ID.c6)?.children.length }),
      }),
    );
  });

  await criterion("R1", {}, async ({ page }) => {
    await page
      .locator("main > header")
      .getByRole("button", { name: "Add card", exact: true })
      .click();
    const menu = page.getByRole("menu", { name: "Add card" });
    if (await menu.count()) await menu.getByRole("menuitem", { name: "Card", exact: true }).click();
    await frames(page, 4);
    const s = await state(page);
    const added = s.tree.children.at(-1);
    const at = await focused(page);
    await page.keyboard.type("Fresh");
    await page.keyboard.press("Enter");
    await frames(page, 3);
    const title = find((await state(page)).tree, added.id)?.title;
    await R.check(
      "R1 Plus on the stage: the new card's tile takes focus with its title in edit mode (typing + Enter renames it)",
      () => ({
        ok:
          s.tree.children.length === 7 &&
          at?.tag === "input" &&
          at?.hostCard === added.id &&
          title === "Fresh",
        detail: J({ at, added: added.id, title }),
      }),
    );
  });

  await criterion("A1", {}, async ({ page }) => {
    const atRoot = await page.locator("main [data-recommended-actions]").count();
    await tile(page, "1 New Card").getByRole("button", { name: "Open", exact: true }).click();
    await page.locator(`main[data-chlorofil-card="${ID.c1}"]`).waitFor({ timeout: 3000 });
    await frames(page, 3);
    const empty = page.locator('main [data-recommended-actions="empty"]');
    const labels = await empty
      .getByRole("group", { name: "Suggested actions" })
      .getByRole("button")
      .allInnerTexts();
    await empty.getByRole("button", { name: "Add note" }).click();
    await frames(page, 4);
    const kids = find((await state(page)).tree, ID.c1).children;
    const gone = await page.locator("main [data-recommended-actions]").count();
    await R.check(
      'A1 recommended actions: none on the populated root; the empty card 1 shows "Add card", "Add note", "Link to existing card…" centred; Add note adds a note and the actions go',
      () => ({
        ok:
          atRoot === 0 &&
          J(labels.map((l) => l.trim())) ===
            J(["Add card", "Add note", "Link to existing card…"]) &&
          kids.length === 1 &&
          kids[0].type === "note" &&
          gone === 0,
        detail: J({ atRoot, labels, kids, gone }),
      }),
    );
  });

  await criterion("A3", {}, async ({ page }) => {
    await tile(page, "2 New Card").getByRole("button", { name: "Open", exact: true }).click();
    await page.locator(`main[data-chlorofil-card="${ID.c2}"]`).waitFor({ timeout: 3000 });
    await frames(page, 3);
    await page
      .locator('main [data-recommended-actions="empty"]')
      .getByRole("button", { name: "Link to existing card…" })
      .click();
    const d = dialog(page, "picker");
    await d.waitFor({ timeout: 2000 });
    const title = await d.locator("h2").innerText();
    const toggle = await d.getByRole("radiogroup").count();
    await d.getByRole("combobox", { name: "Filter cards" }).fill("Probe");
    await page.keyboard.press("Enter");
    await frames(page, 4);
    const kids = find((await state(page)).tree, ID.c2).children;
    await R.check(
      'A3 "Link to existing card…" opens the picker in link mode ("Link to an existing card", no Move / Copy toggle); choosing Probe Alpha adds a link to it under card 2',
      () => ({
        ok:
          title === "Link to an existing card" &&
          toggle === 0 &&
          kids.length === 1 &&
          kids[0].type === "link",
        detail: J({ title, toggle, kids }),
      }),
    );
  });

  await criterion("A2", {}, async ({ page }) => {
    const made = await callTool(page, "workspace.card.create", {
      parentId: "root",
      type: "link",
      data: { target: { ref: ID.c2 } },
    });
    const linkId = made.structuredContent?.id;
    await callTool(page, "workspace.card.delete", { cardId: ID.c2 });
    await callTool(page, "workspace.nav.focus", { cardId: linkId });
    await page.locator(`main[data-chlorofil-card="${linkId}"]`).waitFor({ timeout: 3000 });
    await frames(page, 3);
    const button = page.locator("main [data-recommended-actions]").getByRole("button", {
      name: "Delete link",
    });
    const shown = await button.count();
    await button.click();
    await frames(page, 4);
    const s = await state(page);
    await R.check(
      "A2 a broken link's recommended action Delete link deletes it without a dialog; the stage goes to its parent",
      async () => ({
        ok:
          !!linkId &&
          shown === 1 &&
          (await dialog(page, "delete").count()) === 0 &&
          !find(s.tree, linkId) &&
          s.focusId === "root",
        detail: J({ linkId, shown, focus: s.focusId }),
      }),
    );
  });

  await criterion("PA X1", {}, async ({ page }) => {
    const names = await page.evaluate(() =>
      document
        .querySelector("chlorofil-workspace")
        .commands.listTools("ui")
        .map((t) => t.name),
    );
    const md = await page.evaluate(() =>
      document
        .querySelector("chlorofil-workspace")
        .commands.callTool("workspace.export.markdown", {}, "assistant"),
    );
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 5000 }),
      page.getByRole("menuitem", { name: "Export as Markdown" }).click(),
    ]);
    const file = download.suggestedFilename();
    await R.check(
      "PA X1 the WC shell registers workspace.export, workspace.export.markdown and workspace.import; the Markdown export returns the outline (# root, ## cards) as a file result (decision 167) and the menu's Export as Markdown downloads chlorofil-<workspace title slug>-YYYY-MM-DD.md (decision 250)",
      () => ({
        ok:
          ["workspace.export", "workspace.export.markdown", "workspace.import"].every((n) =>
            names.includes(n),
          ) &&
          !md.isError &&
          md.structuredContent.file.mime === "text/markdown" &&
          md.structuredContent.file.text.startsWith("# ChloroFilOS Workspace") &&
          md.structuredContent.file.text.includes("## Probe Alpha") &&
          /^chlorofil-chlorofilos-workspace-\d{4}-\d{2}-\d{2}\.md$/.test(file),
        detail: J({ file, head: md.structuredContent?.file?.text?.slice(0, 80) }),
      }),
    );
  });

  await criterion("PA X2", {}, async ({ page }) => {
    const tree = {
      id: "root",
      title: "Imported",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          title: "Only",
          type: "container",
          data: {},
          autoTitle: false,
          capabilities: {},
          children: [],
        },
      ],
    };
    const file = { format: "chlorofil.workspace", exportedAt: new Date().toISOString(), tree };
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      page.getByRole("menuitem", { name: "Import…" }).click(),
    ]);
    await chooser.setFiles({
      name: "ws.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(file)),
    });
    const d = dialog(page, "import");
    await d.waitFor({ timeout: 3000 });
    const text = (await d.innerText()).replace(/\s+/g, " ");
    await d.locator('[data-import-into="current"]').click();
    await frames(page, 4);
    const s = await state(page);
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const [bad] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      page.getByRole("menuitem", { name: "Import…" }).click(),
    ]);
    await bad.setFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{") });
    const failed = dialog(page, "import-failed");
    const failedShown = await failed
      .waitFor({ timeout: 3000 })
      .then(() => failed.innerText())
      .catch(() => "");
    await R.check(
      'PA X2 Import…: the file picker, then "Replace the workspace?" with the card counts (22 → 1); Replace current workspace imports it (decisions 108, 250); a file that is not JSON shows "This file cannot be imported"',
      () => ({
        ok:
          text.includes(
            "Replace the current workspace (22 cards) with the imported one (1 cards)?",
          ) &&
          s.tree.title === "Imported" &&
          s.tree.children.length === 1 &&
          failedShown.includes("This file cannot be imported"),
        detail: J({ text, title: s.tree.title, failedShown }),
      }),
    );
  });

  await criterion("O1", {}, async ({ page }) => {
    await page.evaluate(() => {
      const registry = document.querySelector("chlorofil-workspace").commands;
      const callTool = registry.callTool.bind(registry);
      window.__focusCalls = [];
      registry.callTool = (tool, args, caller) => {
        if (tool === "workspace.nav.focus") window.__focusCalls.push(args);
        return callTool(tool, args, caller);
      };
    });
    await tile(page, "1 New Card").getByRole("button", { name: "Open", exact: true }).click();
    await focusLanded(page, ID.c1);
    const byTile = (await state(page)).focusId;
    await callTool(page, "workspace.nav.focus", { cardId: "root" });
    await frames(page, 2);
    const menu = await openTileMenu(page, "5 New Card");
    await menu.getByRole("menuitem", { name: "Open", exact: true }).click();
    await focusLanded(page, ID.c5);
    const byMenu = (await state(page)).focusId;
    const calls = await page.evaluate(() => window.__focusCalls);
    await R.check(
      "O1 Open from the tile and from the card menu: workspace.nav.focus with open true; the card is on the stage",
      () => ({
        ok:
          J(calls) ===
            J([{ cardId: ID.c1, open: true }, { cardId: "root" }, { cardId: ID.c5, open: true }]) &&
          byTile === ID.c1 &&
          byMenu === ID.c5,
        detail: J({ calls, byTile, byMenu }),
      }),
    );
  });
}

await parityA();

await browser.close();
consoleCheck(R, log);
R.finish();
