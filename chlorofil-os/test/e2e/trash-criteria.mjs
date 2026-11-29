/**
 * The trash: soft delete, restore, auto-purge, `onDelete` and the trash's layouts. Covers plan
 * Phase 5b (decisions 158, 159, 162, 165) and spec 07-commands §7.3.
 *
 * One browser; each block keeps its own contexts and seeds. The console check is `TRASH console: …`. A throw that escapes the suite
 * fails `TRASH setup/flow`.
 * Usage: npm run test:e2e -- trash-criteria   (env: ONLY=E1,E7b,..., DEBUG=1)
 */
import {
  BASE_URL,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  settleStage,
  settleAnimations,
  waitStage,
  J,
  registryCall,
  untilWith,
  until,
} from "./lib.mjs";

const REPORT = createReporter("trash-criteria");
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
 * Phase 5b — Trash: soft delete, restore, auto-purge, `onDelete`. Exit criteria of
 * plan phase 5b 1–12, plus scope checks.
 * IDs: E<n> = exit criterion n; S* = scope checks (read-only items, refusals, exclusions, focus
 * redirect, onDelete order, opt-in under builtInTypes: false). Drags are synthetic HTML5
 * DragEvents (a constructed DataTransfer) except one real-mouse drop; time is advanced with
 * Playwright's clock (the registry's `now` and the hourly purge timer read it).
 */
async function trashSuite() {
  const R = tagged("TRASH", (id) => id.startsWith("console"));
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
  const note = (title, text = "") => card(title, [], { type: "note", data: { text } });
  const link = (title, targetId) =>
    card(title, [], { type: "link", data: { target: { ref: targetId } }, autoTitle: false });
  const trashCard = (children = [], retentionDays = 30) =>
    card("Trash", children, { type: "trash", data: { retentionDays }, autoTitle: true });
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

  /** Plan setup: Alpha { Beta, N1 }, a top-level link to Beta, Beta pinned; `trash` optional. */
  function planSeed({ trash = true, trashItems = [], retention = 30 } = {}) {
    const beta = card("Beta");
    const n1 = note("N1");
    const alpha = card("Alpha", [beta, n1]);
    const lk = link("Link to Beta", beta.id);
    const bin = trashCard(trashItems, retention);
    const children = trash ? [alpha, lk, bin] : [alpha, lk];
    return {
      ids: { alpha: alpha.id, beta: beta.id, n1: n1.id, link: lk.id, trash: bin.id },
      json: seedOf(children, { pinned: [beta.id] }),
    };
  }

  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const log = [];
  const DAY = 86_400_000;

  let pageN = 0;
  /**
   * A fresh context and page. `seedJson` is written once per context; `module` replaces
   * /src/main.tsx (a scenario on the dev server's own module URLs); `clock` installs Playwright's
   * clock at that time before the page loads.
   */
  async function open({ seedJson = null, hash = "", module = null, clock = null } = {}) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    if (module) await routeMain(context, module);
    await context.addInitScript(
      ({ key, value, origin }) => {
        if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
        localStorage.clear();
        if (value !== null) localStorage.setItem(key, value);
        localStorage.setItem("__pw_seeded__", "1");
      },
      { key: V3_KEY, value: seedJson, origin: new URL(BASE_URL).origin },
    );
    const page = await context.newPage();
    if (clock !== null) await page.clock.install({ time: clock });
    captureConsole(page, log, `[p${++pageN}] `);
    await page.goto(BASE_URL + hash, { waitUntil: "load" });
    await settleStage(page);
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    await frames(page, 2);
    return { context, page };
  }
  async function routeMain(context, module) {
    await context.route(/\/src\/main\.tsx(\?.*)?$/, async (route) => {
      const main = await (await route.fetch()).text();
      const mount = main.match(/from "(\/src\/mount\.tsx[^"]*)"/)?.[1];
      const css = main.match(/import "(\/src\/index\.css[^"]*)"/)?.[1];
      const mountSrc = await (await fetch(new URL(mount, BASE_URL))).text();
      const core = mountSrc.match(/from "(\/src\/core\/index\.ts[^"]*)"/)?.[1];
      if (!mount || !css || !core)
        throw new Error(`module URLs not found: ${mount} ${css} ${core}`);
      const body = module
        .replace("{{MOUNT}}", mount)
        .replace("{{CORE}}", core)
        .replace("{{CSS}}", css);
      await route.fulfill({ status: 200, contentType: "application/javascript", body });
    });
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
  const call = registryCall({ key: "structured", code: true });
  const check = (page, name, args) =>
    page.evaluate(([n, a]) => window.__chlorofil.registry.checkCall(n, a, "ui"), [name, args]);
  /** A card as `workspace.card.get` (ui) sees it, or null. */
  const get = async (page, id) => {
    const r = await call(page, "workspace.card.get", { cardId: id });
    return r.isError ? null : r.structured;
  };
  const parentOf = async (page, id) => (await get(page, id))?.path.at(-1)?.id ?? null;
  const childIds = async (page, id) =>
    (await call(page, "workspace.card.list", { parentId: id })).structured.cards.map(
      (c) => c.meta.id,
    );
  const focus = async (page, id) => {
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
  };
  const stage = (page) => page.locator("main").getAttribute("data-chlorofil-card");
  /**
   * The polite live region (spec 05-shell §6.1): restores, permanent deletes, purges and failed
   * `onDelete` hooks are announced there.
   */
  const announced = (page) => page.locator('div[aria-live="polite"].sr-only').innerText();
  /**
   * The texts of the toasts of `level` (spec 05-shell §5): a trash, move or copy from the UI is a
   * success toast with Undo instead of an announcement.
   */
  const toasts = async (page, level = "success") =>
    (await page.locator(`[data-chlorofil-toast][data-level="${level}"] p`).allInnerTexts()).join(
      "\n",
    );
  const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;
  const iconSel = (id) => `main button[data-chlorofil-card="${id}"]`;
  const row = (page, id) => page.locator(`main [data-trash-item="${id}"]`);
  const dialog = (page) => page.getByRole("dialog");
  const until = untilWith({ timeout: 3000, step: 25, swallow: false });
  const announcedHas = (page, text) => until(async () => (await announced(page)).includes(text));
  const toastHas = (page, text) => until(async () => (await toasts(page)).includes(text));

  /**
   * Synthetic drag of `src` over `dst`: dragstart and dragover now (returns the cursor:
   * `prevented`, `dropEffect`); `finish(page, drop)` drops when accepted, then ends the drag.
   */
  async function dragOver(page, src, dst, { alt = false, srcIcon = false } = {}) {
    await settleAnimations(page);
    const r = await page.evaluate(
      ([src, dst, alt, srcIcon]) => {
        const s0 = document.querySelector(src);
        const s = srcIcon ? s0?.parentElement : s0;
        const d = document.querySelector(dst);
        if (!s || !d) return { error: `missing ${!s ? src : dst}` };
        const dt = new DataTransfer();
        const effects = { dropEffect: "none", effectAllowed: "none" };
        for (const key of Object.keys(effects)) {
          Object.defineProperty(dt, key, {
            get: () => effects[key],
            set: (v) => {
              effects[key] = v;
            },
          });
        }
        const rect = d.getBoundingClientRect();
        const opts = {
          bubbles: true,
          cancelable: true,
          composed: true,
          dataTransfer: dt,
          clientX: rect.left + rect.width * 0.1,
          clientY: rect.top + rect.height / 2,
          altKey: alt,
        };
        s.dispatchEvent(new DragEvent("dragstart", { ...opts, clientX: 0, clientY: 0 }));
        effects.dropEffect = "none";
        const over = new DragEvent("dragover", opts);
        d.dispatchEvent(over);
        window.__drag = { s, d, opts, accepted: over.defaultPrevented };
        return { prevented: over.defaultPrevented, dropEffect: effects.dropEffect };
      },
      [src, dst, alt, srcIcon],
    );
    await frames(page, 2);
    return r;
  }
  async function finish(page, drop = true) {
    await page.evaluate((drop) => {
      const { s, d, opts, accepted } = window.__drag;
      if (drop && accepted) d.dispatchEvent(new DragEvent("drop", opts));
      s.dispatchEvent(new DragEvent("dragend", opts));
    }, drop);
    await frames(page, 2);
  }
  /** The trash highlight on `sel`: its classes and the overlay's label. */
  const highlight = (page, sel) =>
    page.evaluate((sel) => {
      const el = document.querySelector(sel);
      return {
        cls: el?.className ?? "",
        label: el?.querySelector('[role="status"]')?.textContent ?? "",
      };
    }, sel);
  /** The local medium date of `ms`, as the shell formats `{date}`. */
  const dateOf = (page, ms) =>
    page.evaluate(
      (ms) => new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(ms),
      ms,
    );
  /** Opens the card menu of `id`'s tile (Card actions) and returns the menu locator. */
  async function cardMenu(page, sel) {
    await page.locator(`${sel} button[aria-label="Card actions"]`).first().click();
    const menu = page.locator("#chlorofil-card-menu");
    await menu.waitFor({ timeout: 2000 });
    return menu;
  }

  await block("E1", { seedJson: planSeed({ trash: false }).json }, async ({ page }) => {
    const plus = page
      .locator("main > header")
      .getByRole("button", { name: "Add card", exact: true });
    await plus.click();
    const menu = page.getByRole("menu", { name: "Add card" });
    await menu.waitFor({ timeout: 2000 });
    const items = await menu.getByRole("menuitem").allInnerTexts();
    await menu.getByRole("menuitem", { name: "Trash", exact: true }).click();
    await frames(page, 3);
    await page.keyboard.press("Escape");
    const kids = await call(page, "workspace.card.list", { parentId: "root" });
    const bin = kids.structured.cards.find((c) => c.meta.type === "trash");
    await plus.click();
    await menu.waitFor({ timeout: 2000 });
    const items2 = await menu.getByRole("menuitem").allInnerTexts();
    await page.keyboard.press("Escape");
    const again = await call(page, "workspace.card.create", { parentId: "root", type: "trash" });
    const nested = await call(page, "workspace.card.create", {
      parentId: (await get(page, kids.structured.cards[0].meta.id)).meta.id,
      type: "trash",
    });
    R.record(
      'E1 Plus on root lists "Trash" and adds one (title "Trash", summary "0 items"); then Plus lists no Trash; a second via the registry (root or nested) fails trashExists',
      items.includes("Trash") &&
        bin?.meta.title === "Trash" &&
        bin.summary.text === "0 items" &&
        !items2.includes("Trash") &&
        again.code === "trashExists" &&
        nested.code === "trashExists",
      J({ items, items2, bin: bin?.meta.title, again: again.code, nested: nested.code }),
    );
    const tile = await page.locator(tileSel(bin.meta.id)).innerText();
    R.record(
      'E1b the empty trash tile reads "The trash is empty." and has no child icons',
      tile.includes("The trash is empty.") &&
        (await page.locator(`${tileSel(bin.meta.id)} main button[data-chlorofil-card]`).count()) ===
          0,
      J({ tile }),
    );
  });

  {
    const { ids, json } = planSeed();
    await block("E2", { seedJson: json }, async ({ page }) => {
      const over = await dragOver(page, iconSel(ids.beta), tileSel(ids.trash), { srcIcon: true });
      const hl = await highlight(page, tileSel(ids.trash));
      await finish(page, false);
      R.record(
        "E2a dragging Beta over the Trash tile: accepted (move); destructive ring + tint labelled “Drop to move to the trash”, no accent nest ring",
        over.prevented &&
          over.dropEffect === "move" &&
          /ring-destructive/.test(hl.cls) &&
          !/ring-primary/.test(hl.cls) &&
          hl.label === "Drop to move to the trash",
        J({ over, hl }),
      );
      const alt = await dragOver(page, iconSel(ids.beta), tileSel(ids.trash), {
        srcIcon: true,
        alt: true,
      });
      const altHl = await highlight(page, tileSel(ids.trash));
      await finish(page, true);
      const stillInAlpha = (await parentOf(page, ids.beta)) === ids.alpha;
      R.record(
        "E2b with Alt held over the trash: no-drop (dropEffect none), no highlight; the drop does nothing",
        !alt.prevented &&
          alt.dropEffect === "none" &&
          !/ring-destructive/.test(altHl.cls) &&
          stillInAlpha,
        J({ alt, cls: altHl.cls, stillInAlpha }),
      );
      await dragOver(page, iconSel(ids.beta), tileSel(ids.trash), { srcIcon: true });
      await finish(page, true);
      const moved = (await parentOf(page, ids.beta)) === ids.trash;
      const said = await toastHas(page, "Moved Beta to the trash");
      const tile = await page.locator(tileSel(ids.trash)).innerText();
      const date = await dateOf(page, Date.now() + 30 * DAY);
      const alpha = await get(page, ids.alpha);
      R.record(
        'E2c drop → Beta in the trash, success toast "Moved Beta to the trash"; Trash tile "1 item", "Next removal <30 days out>"; Alpha\'s rollup "1 card"',
        moved &&
          said &&
          tile.includes("1 item") &&
          tile.includes(`Next removal ${date}`) &&
          alpha.summary.text === "1 card",
        J({ moved, said, tile, date, alpha: alpha.summary }),
      );
      await page.locator("main h1").focus();
      await page.keyboard.press("ControlOrMeta+z");
      await until(async () => (await parentOf(page, ids.beta)) === ids.alpha);
      const kids = await childIds(page, ids.alpha);
      const linkTile = await page.locator(tileSel(ids.link)).innerText();
      await call(page, "ui.panel.toggle", { open: true });
      await frames(page, 2);
      const pinRow = await page
        .locator(`#chlorofil-nav-pinned [data-tree-id="${ids.beta}"]`)
        .innerText();
      R.record(
        "E4 Ctrl/Cmd+Z: Beta back in Alpha at index 0; the link and the pin are normal again",
        J(kids) === J([ids.beta, ids.n1]) &&
          !linkTile.includes("In trash") &&
          linkTile.includes("Beta") &&
          !pinRow.includes("In trash"),
        J({ kids, linkTile, pinRow }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E2r", { seedJson: json }, async ({ page }) => {
      const sb = await page.locator(tileSel(ids.alpha)).locator("header").boundingBox();
      const db = await page.locator(tileSel(ids.trash)).boundingBox();
      await page.mouse.move(sb.x + 18, sb.y + sb.height / 2);
      await page.mouse.down();
      await page.mouse.move(sb.x + 50, sb.y + 20, { steps: 5 });
      await page.mouse.move(db.x + db.width * 0.9, db.y + db.height * 0.5, { steps: 15 });
      await page.mouse.move(db.x + db.width * 0.9 + 2, db.y + db.height * 0.5, { steps: 2 });
      await page.mouse.up();
      await frames(page, 3);
      R.record(
        "E2d real mouse drag of the Alpha tile onto the Trash tile's right edge (no edge zones): Alpha is in the trash",
        (await parentOf(page, ids.alpha)) === ids.trash,
        J({ parent: await parentOf(page, ids.alpha) }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E3", { seedJson: json }, async ({ page }) => {
      await focus(page, ids.beta);
      await focus(page, "root");
      await call(page, "workspace.card.trash", { cardId: ids.beta });
      await frames(page, 2);
      const linkTile = await page.locator(tileSel(ids.link)).innerText();
      await page
        .locator(tileSel(ids.link))
        .getByRole("button", { name: "Open", exact: true })
        .click();
      await waitStage(page, ids.trash);
      const onTrash = (await stage(page)) === ids.trash;
      const hl = await row(page, ids.beta).evaluate((el) => ({
        muted: el.className.includes("bg-muted"),
        focused: document.activeElement === el,
      }));
      R.record(
        'E3a the link shows "In trash" (warning) and why; Open lands on the Trash with Beta\'s row highlighted and focused',
        linkTile.includes("In trash") &&
          linkTile.includes("The card this link points to is in the trash.") &&
          onTrash &&
          hl.muted &&
          hl.focused,
        J({ linkTile, onTrash, hl }),
      );
      await focus(page, "root");
      await call(page, "ui.panel.toggle", { open: true });
      await frames(page, 2);
      const pin = page.locator(`#chlorofil-nav-pinned [data-tree-id="${ids.beta}"]`);
      const pinText = await pin.innerText();
      const recent = await page
        .locator(`#chlorofil-nav-recent [data-tree-id="${ids.beta}"]`)
        .count();
      const trashRow = page.locator(`#chlorofil-nav-cards [data-tree-id="${ids.trash}"]`);
      const treeRow = {
        expanded: await trashRow.getAttribute("aria-expanded"),
        beta: await page.locator(`#chlorofil-nav-cards [data-tree-id="${ids.beta}"]`).count(),
      };
      await pin.click();
      await waitStage(page, ids.trash);
      await settleAnimations(page);
      const pinOpens = (await stage(page)) === ids.trash;
      R.record(
        'E3b the Pinned row reads "Beta · In trash" and opens the Trash; Beta left Recent; the Cards tree shows the Trash as a leaf without Beta',
        /Beta\s*·\s*In trash/.test(pinText) &&
          pinOpens &&
          recent === 0 &&
          treeRow.expanded === null &&
          treeRow.beta === 0,
        J({ pinText, pinOpens, recent, treeRow }),
      );
      const search = await call(page, "workspace.search", { query: "beta", content: true });
      await call(page, "ui.movePicker.open", { cardId: ids.n1 });
      const picker = page.getByRole("dialog");
      await picker.waitFor({ timeout: 2000 });
      const rows = await picker.locator("[role=option], li").allInnerTexts();
      const trashOpt = picker.locator(`[data-picker-id="${ids.trash}"]`);
      const disabled = await trashOpt.getAttribute("aria-disabled");
      await trashOpt.click({ force: true });
      await frames(page, 2);
      const trashPick = { disabled, text: await picker.innerText() };
      const stayed = (await parentOf(page, ids.n1)) === ids.alpha;
      await page.keyboard.press("Escape");
      await focus(page, "root");
      await page.keyboard.press("ControlOrMeta+k");
      await page.keyboard.type("beta");
      const switcherText =
        (await until(async () => {
          const t = await page
            .getByRole("dialog")
            .last()
            .innerText()
            .catch(() => "");
          return t.includes("Link to Beta") ? t : null;
        })) ?? "";
      await page.keyboard.press("Escape");
      R.record(
        "E3c search (titles and content) finds no Beta; the Move picker lists no Beta, and lists the Trash disabled (“Only Delete moves a card to the trash”; choosing it moves nothing); Ctrl/Cmd+K “beta” lists no Beta card",
        trashPick.disabled === "true" &&
          /Only Delete moves a card to the trash/.test(trashPick.text) &&
          stayed &&
          search.structured.results.every((r) => r.id !== ids.beta) &&
          (search.structured.content ?? []).every((r) => r.id !== ids.beta) &&
          rows.every((t) => !/^Beta\b/m.test(t)) &&
          switcherText.includes("Link to Beta") &&
          !/^Beta$/m.test(switcherText),
        J({ search: search.structured, rows: rows.length, trashPick, stayed, switcherText }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E5", { seedJson: json }, async ({ page }) => {
      await focus(page, ids.alpha);
      const menu = await cardMenu(page, tileSel(ids.n1));
      await menu.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await frames(page, 3);
      const noDialog = (await dialog(page).count()) === 0;
      const trashed = (await parentOf(page, ids.n1)) === ids.trash;
      const said = await toastHas(page, "Moved N1 to the trash");
      await focus(page, ids.trash);
      await row(page, ids.n1).getByRole("button", { name: "Restore", exact: true }).click();
      await frames(page, 2);
      const back = J(await childIds(page, ids.alpha)) === J([ids.beta, ids.n1]);
      const restoredSaid = await announcedHas(page, "Restored N1 to Alpha");
      R.record(
        'E5a card menu Delete on N1: no dialog, N1 to the trash (success toast "Moved N1 to the trash"); Restore in the trash view: back in Alpha at index 1 ("Restored N1 to Alpha")',
        noDialog && trashed && said && back && restoredSaid,
        J({ noDialog, trashed, said, back, restoredSaid }),
      );
      await call(page, "workspace.card.trash", { cardId: ids.n1 });
      await call(page, "workspace.card.trash", { cardId: ids.alpha });
      await focus(page, ids.trash);
      await row(page, ids.n1).getByRole("button", { name: "Restore", exact: true }).click();
      await frames(page, 2);
      const rootKids = await childIds(page, "root");
      R.record(
        "E5b with its parent Alpha in the trash too, Restore puts N1 at the end of root",
        rootKids.at(-1) === ids.n1 && (await parentOf(page, ids.alpha)) === ids.trash,
        J({ rootKids }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E6", { seedJson: json }, async ({ page }) => {
      await call(page, "workspace.card.trash", { cardId: ids.alpha });
      await focus(page, ids.trash);
      await row(page, ids.alpha).getByRole("button", { name: "Delete", exact: true }).click();
      await dialog(page).waitFor({ timeout: 2000 });
      const text = await dialog(page).innerText();
      const confirmCls = await dialog(page)
        .getByRole("button", { name: "Delete permanently" })
        .getAttribute("class");
      const cancelFocused = await page.evaluate(
        () => document.activeElement?.textContent === "Cancel",
      );
      await dialog(page).getByRole("button", { name: "Delete permanently" }).click();
      await frames(page, 3);
      const gone = (await get(page, ids.alpha)) === null && (await get(page, ids.beta)) === null;
      const said = await announcedHas(page, "Deleted Alpha permanently");
      await focus(page, "root");
      const linkTile = await page.locator(tileSel(ids.link)).innerText();
      await call(page, "ui.panel.toggle", { open: true });
      await frames(page, 2);
      const pins = await page.locator(`#chlorofil-nav-pinned [data-tree-id="${ids.beta}"]`).count();
      await page.locator("main h1").focus();
      await page.keyboard.press("ControlOrMeta+z");
      await frames(page, 3);
      const stillGone = (await get(page, ids.alpha)) === null;
      const history = await call(page, "workspace.history.list", {});
      const logged = history.structured.entries.map((e) => e.tool);
      R.record(
        "E6 Delete permanently on Alpha: dialog “Delete 'Alpha' and 2 cards inside it? This cannot be undone. 1 link card will point to nothing.” (destructive confirm, Cancel focused); confirm → gone, live text; link “Target deleted”; pin pruned; Ctrl/Cmd+Z does not bring it back; not in the history",
        text.includes("Delete permanently?") &&
          text.includes(
            "Delete 'Alpha' and 2 cards inside it? This cannot be undone. 1 link card will point to nothing.",
          ) &&
          !text.includes("undo this") &&
          /bg-destructive/.test(confirmCls ?? "") &&
          cancelFocused &&
          gone &&
          said &&
          linkTile.includes("Target deleted") &&
          pins === 0 &&
          stillGone &&
          !logged.includes("workspace.card.delete"),
        J({ text, confirmCls, cancelFocused, gone, said, linkTile, pins, stillGone, logged }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E7", { seedJson: json }, async ({ page }) => {
      await call(page, "workspace.card.trash", { cardId: ids.beta });
      await call(page, "workspace.card.trash", { cardId: ids.n1 });
      await focus(page, ids.trash);
      await page.locator("main").getByRole("button", { name: "Empty trash" }).click();
      await dialog(page).waitFor({ timeout: 2000 });
      const text = await dialog(page).innerText();
      const native = await page
        .locator(`main[data-chlorofil-card="${ids.trash}"] dialog[open]`)
        .evaluateAll((list) => list.map((d) => d.matches(":modal")));
      R.record(
        "E7n the Empty trash confirmation is a native <dialog> inside the trash view, opened with showModal() (spec 03-views §1 rule 8)",
        native.length === 1 && native[0] === true,
        J({ native }),
      );
      await dialog(page).getByRole("button", { name: "Empty trash" }).click();
      await frames(page, 3);
      const body = await page.locator("main").innerText();
      const disabled = await page
        .locator("main")
        .getByRole("button", { name: "Empty trash" })
        .isDisabled();
      const said = await announcedHas(page, "Emptied the trash");
      R.record(
        'E7 Empty trash with 2 items: dialog "Permanently delete 2 items? This cannot be undone." (+ links sentence); confirm → "The trash is empty." / "Deleted cards stay here for 30 days."; Empty trash disabled',
        text.includes("Empty the trash?") &&
          text.includes("Permanently delete 2 items? This cannot be undone.") &&
          body.includes("The trash is empty.") &&
          body.includes("Deleted cards stay here for 30 days.") &&
          disabled &&
          said &&
          (await childIds(page, ids.trash)).length === 0,
        J({ text, body: body.slice(0, 300), disabled, said }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E7p", { seedJson: json }, async ({ page }) => {
      const listed = async () => {
        await page.locator("main h1").focus();
        await page.keyboard.press("ControlOrMeta+k");
        await page.keyboard.type(">empty");
        const t = await until(async () => {
          const text = await page
            .getByRole("dialog")
            .last()
            .innerText()
            .catch(() => "");
          return /Empty trash|No commands match\./.test(text) ? text : null;
        });
        if (!t) throw new Error("the palette did not answer >empty");
        return t;
      };
      const before = await listed();
      await page.keyboard.press("Escape");
      await call(page, "workspace.card.trash", { cardId: ids.n1 });
      const after = await listed();
      await page.keyboard.press("Enter");
      const text =
        (await until(async () => {
          const t = await page
            .getByRole("dialog")
            .last()
            .innerText()
            .catch(() => "");
          return t.includes("Permanently delete") ? t : null;
        })) ?? "";
      await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
      const kept = (await parentOf(page, ids.n1)) === ids.trash;
      const purge = await page.evaluate(() =>
        window.__chlorofil.registry.listTools("ui").some((t) => t.name === "workspace.trash.purge"),
      );
      R.record(
        'E7b palette "Empty trash" only while the trash has items, and its dialog runs first (Cancel keeps the item); purge is never listed',
        !before.includes("Empty trash") &&
          after.includes("Empty trash") &&
          text.includes("Permanently delete 1 item?") &&
          kept &&
          purge &&
          !after.includes("Purge"),
        J({ before, after, text, kept }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    const start = Date.parse("2026-03-01T10:00:00Z");
    await block("E8", { seedJson: json, clock: start }, async ({ page }) => {
      await focus(page, ids.trash);
      const input = page.locator("main input[type=number]");
      const setTo = async (v) => {
        await input.fill(String(v));
        await input.press("Enter");
        await frames(page, 2);
        return {
          error: await page.locator("main").getByText("Enter a whole number of days").count(),
          stored: (await get(page, ids.trash)).data.retentionDays,
        };
      };
      const zero = await setTo(0);
      const big = await setTo(400);
      const one = await setTo(1);
      const body = await page.locator("main").innerText();
      R.record(
        'E8a retention 0 or 400: field error, not saved; 1: saved through card.trash.setRetention, empty state "…for 1 day."',
        zero.error === 1 &&
          zero.stored === 30 &&
          big.error === 1 &&
          big.stored === 30 &&
          one.error === 0 &&
          one.stored === 1 &&
          body.includes("Deleted cards stay here for 1 day."),
        J({ zero, big, one }),
      );
      await call(page, "workspace.card.trash", { cardId: ids.n1 });
      await page.clock.fastForward(30 * 60_000);
      await frames(page, 2);
      const early = (await parentOf(page, ids.n1)) === ids.trash;
      await page.clock.fastForward(2 * DAY);
      await frames(page, 3);
      const gone = await until(async () => (await get(page, ids.n1)) === null);
      const said = await announcedHas(page, "Removed 1 item from the trash");
      R.record(
        'E8b with retention 1 day the hourly purge (registry clock) keeps the item for now and removes it 2 days later; live "Removed 1 item from the trash"',
        early && gone && said,
        J({ early, gone, said, live: await announced(page) }),
      );
    });
  }

  {
    const now = Date.now();
    const beta = card("Old", [], {
      binned: { bin: "trash", from: "root", index: 0, at: new Date(now - 40 * DAY).toISOString() },
    });
    const fresh = note("Fresh", "", {});
    fresh.binned = {
      bin: "trash",
      from: "root",
      index: 0,
      at: new Date(now - 2 * DAY).toISOString(),
    };
    const bin = trashCard([beta, fresh]);
    await block("E8c", { seedJson: seedOf([bin]) }, async ({ page }) => {
      const left = await until(async () => J(await childIds(page, bin.id)) === J([fresh.id]));
      const said = await announcedHas(page, "Removed 1 item from the trash");
      const kids = await childIds(page, bin.id);
      await page.reload({ waitUntil: "load" });
      await settleStage(page);
      await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
      const saved = J(await childIds(page, bin.id)) === J([fresh.id]);
      R.record(
        'E8c at boot after load, an item past the 30-day retention is purged ("Removed 1 item from the trash") and saved at once (gone after a reload); a 2-day-old one stays',
        left && said && saved,
        J({ kids, live: await announced(page), saved }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E9", { seedJson: json }, async ({ page }) => {
      await call(page, "workspace.card.trash", { cardId: ids.n1 });
      let menu = await cardMenu(page, tileSel(ids.trash));
      const item = menu.getByRole("menuitem", { name: "Delete", exact: true });
      const disabled = await item.getAttribute("aria-disabled");
      const why =
        (await item.getAttribute("aria-description")) ?? (await item.getAttribute("title"));
      await page.keyboard.press("Escape");
      await call(page, "workspace.trash.empty", {});
      await frames(page, 2);
      menu = await cardMenu(page, tileSel(ids.trash));
      await menu.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await dialog(page).waitFor({ timeout: 2000 });
      const text = await dialog(page).innerText();
      await dialog(page).getByRole("button", { name: "Delete permanently" }).click();
      await frames(page, 2);
      const gone = (await get(page, ids.trash)) === null;
      const rename = await call(page, "workspace.card.rename", { cardId: ids.trash, title: "Bin" });
      const logged = (await call(page, "workspace.history.list", {})).structured.entries.map(
        (e) => e.tool,
      );
      R.record(
        `E9 Delete on the Trash while it holds an item: disabled, "Empty the trash first"; after Empty, Delete asks "Delete permanently?" / "Delete 'Trash'? This cannot be undone." and removes it, not logged`,
        disabled === "true" &&
          /Empty the trash first/.test(why ?? "") &&
          text.includes("Delete permanently?") &&
          text.includes("Delete 'Trash'? This cannot be undone.") &&
          gone &&
          rename.code === "notFound" &&
          !logged.includes("workspace.card.delete"),
        J({ disabled, why, text, gone, logged }),
      );
    });
  }

  {
    const two = seedOf([trashCard(), card("X", [trashCard()])]);
    const grand = (() => {
      const inner = card("Inner", [], {
        binned: { bin: "trash", from: "root", index: 0, at: new Date().toISOString() },
      });
      const item = card("Item", [inner], {
        binned: { bin: "trash", from: "root", index: 0, at: new Date().toISOString() },
      });
      return seedOf([trashCard([item])]);
    })();
    for (const [id, json, reason] of [
      ["E10a", two, "more than one trash card"],
      ["E10b", grand, "is not a direct child of the trash card"],
    ]) {
      const before = log.length;
      await block(id, { seedJson: json }, async ({ page }) => {
        const kids = await childIds(page, "root");
        const warns = log
          .slice(before)
          .filter((l) => l.kind === "console.warning" && l.text.includes(reason));
        const file = {
          format: "chlorofil.workspace",
          exportedAt: new Date().toISOString(),
          tree: JSON.parse(json).tree,
        };
        const imported = await check(page, "workspace.import", { file });
        R.record(
          `${id} stored ${reason === "more than one trash card" ? "two trash cards" : "a trash binned on a grandchild of the trash"}: the load starts fresh with one console.warn naming it; importing the same tree fails invalidImport`,
          kids.length === 0 && warns.length === 1 && imported.code === "invalidImport",
          J({ kids, warns: warns.map((w) => w.text.slice(0, 160)), imported: imported.code }),
        );
      });
    }
  }

  {
    const { ids, json } = planSeed({ trash: false });
    await block("E11", { seedJson: json }, async ({ page }) => {
      await focus(page, ids.alpha);
      let menu = await cardMenu(page, tileSel(ids.n1));
      await menu.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await frames(page, 3);
      const leafGone = (await get(page, ids.n1)) === null;
      await page.locator("main h1").focus();
      await page.keyboard.press("ControlOrMeta+z");
      await until(async () => (await get(page, ids.n1)) !== null);
      const undone = (await get(page, ids.n1)) !== null;
      await focus(page, "root");
      menu = await cardMenu(page, tileSel(ids.alpha));
      await menu.getByRole("menuitem", { name: "Delete", exact: true }).click();
      await dialog(page).waitFor({ timeout: 2000 });
      const text = await dialog(page).innerText();
      await dialog(page).getByRole("button", { name: "Cancel" }).click();
      const noTrash = await call(page, "workspace.card.trash", { cardId: ids.n1 });
      R.record(
        "E11 without a trash card: Delete on a leaf deletes it at once and Ctrl/Cmd+Z restores it; Delete on Alpha asks with the undo hint; workspace.card.trash fails notFound",
        leafGone &&
          undone &&
          text.includes("Delete 'Alpha' and 2 cards inside it?") &&
          text.includes("You can undo this on this device.") &&
          noTrash.code === "notFound",
        J({ leafGone, undone, text, noTrash: noTrash.code }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("E12", { seedJson: json }, async ({ page }) => {
      await focus(page, ids.alpha);
      const outside = await call(page, "workspace.card.delete", { cardId: ids.n1 }, "assistant");
      await call(page, "workspace.card.trash", { cardId: ids.alpha });
      const nested = await call(page, "workspace.card.delete", { cardId: ids.beta }, "ui");
      const restoreNested = await call(page, "workspace.card.restore", { cardId: ids.beta });
      const restoreOutside = await call(page, "workspace.card.restore", { cardId: ids.link });
      R.record(
        'E12 with a trash: workspace.card.delete outside it (assistant, card in its scope: Alpha focused) fails notInTrash; on a card inside a trash item notInTrash ("Only an item of the trash…"); restore of a non-item notInTrash',
        outside.code === "notInTrash" &&
          nested.code === "notInTrash" &&
          /Only an item of the trash/.test(nested.text) &&
          restoreNested.code === "notInTrash" &&
          restoreOutside.code === "notInTrash",
        J({
          outside,
          nested: nested.text,
          restoreNested: restoreNested.code,
          restoreOutside: restoreOutside.code,
        }),
      );
      const results = {
        rename: (await call(page, "workspace.card.rename", { cardId: ids.beta, title: "B2" })).code,
        setData: (
          await call(page, "workspace.card.setData", { cardId: ids.n1, data: { text: "x" } })
        ).code,
        action: (await call(page, "card.note.append", { cardId: ids.n1, text: "x" })).code,
        move: (await call(page, "workspace.card.move", { cardId: ids.beta, newParentId: "root" }))
          .code,
        copy: (await call(page, "workspace.card.copy", { cardId: ids.beta })).code,
        intoItem: (await call(page, "workspace.card.create", { parentId: ids.beta })).code,
        intoTrash: (await call(page, "workspace.card.create", { parentId: ids.trash })).code,
        moveIn: (
          await call(page, "workspace.card.move", { cardId: ids.link, newParentId: ids.trash })
        ).code,
        trashAgain: (await call(page, "workspace.card.trash", { cardId: ids.beta })).code,
        trashRoot: (await call(page, "workspace.card.trash", { cardId: "root" })).code,
        trashTrash: (await call(page, "workspace.card.trash", { cardId: ids.trash })).code,
        deleteTrash: (await call(page, "workspace.card.delete", { cardId: ids.trash })).code,
      };
      const expected = (key) =>
        ({
          trashRoot: "notDeletable",
          trashTrash: "notDeletable",
          intoItem: "intoTrash",
          intoTrash: "intoTrash",
          moveIn: "intoTrash",
          deleteTrash: "trashNotEmpty",
        })[key] ?? "alreadyInTrash";
      R.record(
        "S1 cards in trash are read-only: rename, setData, card actions, move, copy and trashing again fail alreadyInTrash; adding into them, or adding or moving into the trash, intoTrash (spec 01-model §6); root and the trash itself notDeletable; deleting the trash with items trashNotEmpty (decision 83)",
        Object.entries(results).every(([k2, v]) => v === expected(k2)),
        J(results),
      );
    });
  }

  {
    const at = new Date().toISOString();
    const beta = card("Beta");
    const alpha = card("Alpha", [beta], { binned: { bin: "trash", from: "root", index: 0, at } });
    const bin = trashCard([alpha]);
    const json = seedOf([bin]);
    await block("S2", { seedJson: json, hash: `#/c/${beta.id}` }, async ({ page }) => {
      await waitStage(page, bin.id);
      const onTrash = (await stage(page)) === bin.id;
      const hl = await row(page, alpha.id).evaluate((el) => el.className.includes("bg-muted"));
      const hash = await page.evaluate(() => location.hash);
      await call(page, "workspace.nav.focus", { cardId: bin.id });
      await frames(page, 2);
      const cleared = await row(page, alpha.id).evaluate(
        (el) => !el.className.includes("bg-muted"),
      );
      R.record(
        "S2 a deep link to a card inside a trash item focuses the Trash with that item highlighted; the URL names the Trash; focusing the Trash again clears the highlight",
        onTrash && hl && hash === `#/c/${bin.id}` && cleared,
        J({ onTrash, hl, hash, cleared }),
      );
    });
  }

  {
    const at = new Date().toISOString();
    const beta = card("Beta");
    const alpha = card("Alpha", [beta], { binned: { bin: "trash", from: "root", index: 0, at } });
    const bin = trashCard([alpha]);
    await block("S2b", { seedJson: seedOf([bin]), hash: `#/c/${beta.id}` }, async ({ page }) => {
      await waitStage(page, bin.id);
      const hl = await row(page, alpha.id).evaluate((el) => el.className.includes("bg-muted"));
      const restored = await call(page, "workspace.card.restore", { cardId: alpha.id });
      await call(page, "workspace.card.trash", { cardId: alpha.id });
      await row(page, alpha.id).waitFor({ timeout: 2000 });
      await frames(page, 2);
      const again = await row(page, alpha.id).evaluate((el) => el.className.includes("bg-muted"));
      const stored = await until(async () =>
        page.evaluate(
          ([key, binId, id]) => {
            const ws = JSON.parse(localStorage.getItem(key) ?? "null");
            const items = ws?.tree.children.find((c) => c.id === binId)?.children ?? [];
            return items.some((c) => c.id === id && c.binned) && !ws.ui.binItem;
          },
          [V3_KEY, bin.id, alpha.id],
        ),
      );
      R.record(
        "S2b the highlighted item restored while the Trash stays focused leaves ui.binItem (trashed again, its row is not highlighted; not stored)",
        hl && !restored.isError && !again && stored,
        J({ hl, restored, again, stored }),
      );
    });
  }

  {
    const { ids, json } = planSeed();
    await block("S3", { seedJson: json }, async ({ page }) => {
      await call(page, "workspace.card.trash", { cardId: ids.beta });
      await call(page, "workspace.card.restore", { cardId: ids.beta });
      const back = (await parentOf(page, ids.beta)) === ids.alpha;
      const u1 = await call(page, "workspace.undo", {});
      const inTrash = (await parentOf(page, ids.beta)) === ids.trash;
      const u2 = await call(page, "workspace.undo", {});
      const home = J(await childIds(page, ids.alpha)) === J([ids.beta, ids.n1]);
      const tools = (await call(page, "workspace.history.list", {})).structured.entries.map(
        (e) => e.tool,
      );
      R.record(
        "S3 trash and restore are one audit entry each: undo of the restore puts Beta back in the trash, a second undo back in Alpha",
        back &&
          !u1.isError &&
          inTrash &&
          !u2.isError &&
          home &&
          tools.includes("workspace.card.trash") &&
          tools.includes("workspace.card.restore"),
        J({ back, u1: u1.text, inTrash, u2: u2.text, home, tools }),
      );
    });
  }

  {
    const { json } = planSeed();
    await block("S4", { seedJson: json }, async ({ page }) => {
      await page.evaluate(() => {
        window.__deleted = [];
        const isObj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
        const text = {
          mount(c) {
            const p = document.createElement("p");
            p.textContent = "od";
            c.append(p);
            return {
              update() {},
              unmount() {
                p.remove();
              },
            };
          },
        };
        window.__chlorofil.registerCardType({
          type: "fxbh-entity",
          label: "Entity",
          icon: { name: "folder" },
          defaultData: () => ({}),
          isValid: isObj,
          acceptsChildren: "any",
          summarize: () => ({}),
          onDelete: (_data, info) => {
            window.__deleted.push({ title: info.title, path: info.path.map((p) => p.title) });
          },
          views: { thumbnail: text, full: text },
        });
        window.__chlorofil.registerCardType({
          type: "fxbh-failing",
          label: "Failing",
          icon: { name: "folder" },
          defaultData: () => ({}),
          isValid: isObj,
          acceptsChildren: false,
          summarize: () => ({}),
          onDelete: () => Promise.reject(new Error("backend down")),
          views: { thumbnail: text, full: text },
        });
      });
      const mk = async (parentId, title, type = "fxbh-entity") =>
        (await call(page, "workspace.card.create", { parentId, type, title })).structured.id;
      const p = await mk("root", "P");
      const c1 = await mk(p, "C1");
      await mk(c1, "G");
      await mk(p, "C2");
      await call(page, "workspace.card.trash", { cardId: p });
      await call(page, "workspace.card.restore", { cardId: p });
      await call(page, "workspace.card.trash", { cardId: p });
      const soft = await page.evaluate(() => window.__deleted.length);
      const pending = call(page, "workspace.card.delete", { cardId: p }, "assistant");
      await dialog(page)
        .getByRole("button", { name: "Allow", exact: true })
        .click({ timeout: 3000 });
      const del = await pending;
      await frames(page, 2);
      const calls = await page.evaluate(() => window.__deleted);
      R.record(
        "S4a onDelete: none on trash or restore; a permanent delete (assistant caller, after its confirmation) runs it once per card, children first (G, C1, C2, P), path = root..parent at the time",
        soft === 0 &&
          !del.isError &&
          J(calls.map((c) => c.title)) === J(["G", "C1", "C2", "P"]) &&
          J(calls[0].path) === J(["Workspace", "Trash", "P", "C1"]) &&
          J(calls[3].path) === J(["Workspace", "Trash"]),
        J({ soft, del: del.text, calls }),
      );
      const before = log.length;
      const f = await mk("root", "Fragile", "fxbh-failing");
      await call(page, "workspace.card.trash", { cardId: f });
      await call(page, "workspace.trash.empty", {});
      const said = await announcedHas(page, "Cleanup after deleting Fragile failed");
      const errors = log
        .slice(before)
        .filter((l) => l.kind === "console.error" && /backend down/.test(l.text));
      log.splice(
        before,
        log.length - before,
        ...log.slice(before).filter((l) => !/backend down/.test(l.text)),
      );
      R.record(
        'S4b a rejecting onDelete is console.error-ed and announced ("Cleanup after deleting Fragile failed"); the delete stands',
        said && errors.length === 1 && (await get(page, f)) === null,
        J({ said, errors: errors.length }),
      );
    });
  }

  {
    const bin = trashCard();
    const holder = card("Holder", [bin]);
    await block("S7", { seedJson: seedOf([holder]) }, async ({ page }) => {
      const trashed = await call(page, "workspace.card.trash", { cardId: holder.id });
      const menu = await cardMenu(page, tileSel(holder.id));
      const why = await menu
        .getByRole("menuitem", { name: "Delete", exact: true })
        .getAttribute("aria-disabled");
      await page.keyboard.press("Escape");
      R.record(
        "S7 a card holding the trash cannot be trashed (intoItself); its Delete is disabled",
        trashed.code === "intoItself" &&
          why === "true" &&
          (await parentOf(page, holder.id)) === "root",
        J({ trashed: trashed.code, why }),
      );
    });
  }

  /**
   * `optIn`: register the trash; `spread`: as `{ ...trashType, label: "Bin" }` with its own
   * wording.
   */
  const OPT_MODULE = (optIn, spread = false) => `
import { mountChlorofil } from "{{MOUNT}}";
import { registerCardType } from "{{CORE}}";
import { trashType } from "/src/builtins/trash.ts";
import "{{CSS}}";
const isObj = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
const grid = { mount(c, ctx) { const g = ctx.mountChildGrid(c); return { update() {}, unmount() { g.unmount(); } }; } };
const text = { mount(c) { const p = document.createElement("p"); p.textContent = "box"; c.append(p); return { update() {}, unmount() { p.remove(); } }; } };
registerCardType({ type: "box", label: "Box", icon: { name: "folder" }, defaultData: () => ({}), isValid: isObj,
  acceptsChildren: "any", summarize: () => ({}), views: { thumbnail: text, full: grid } });
${optIn ? (spread ? 'registerCardType({ ...trashType, label: "Bin" });' : "registerCardType(trashType);") : ""}
const mem = {};
const storage = {
  workspace: { load: async () => mem.ws ?? null, save: async (s) => { mem.ws = s; } },
  audit: { load: () => [], save: () => {}, clear: () => {} },
};
mountChlorofil(document.getElementById("root"), { builtInTypes: false, rootType: "box", storage,
  ${spread ? 'strings: { trashEmptyBody: "The bin keeps things for {n} days." },' : ""}
  seed: async (r) => {
    await r.callTool("workspace.card.create", { parentId: "root", type: "box", title: "B1" }, "ui");
    ${optIn ? 'await r.callTool("workspace.card.create", { parentId: "root", type: "trash" }, "ui");' : ""}
  } });
`;
  for (const optIn of [false, true]) {
    await block(optIn ? "S5b" : "S5a", { module: OPT_MODULE(optIn) }, async ({ page }) => {
      const kids = await call(page, "workspace.card.list", { parentId: "root" });
      const b1 = kids.structured.cards.find((c) => c.meta.title === "B1").meta.id;
      const bin = kids.structured.cards.find((c) => c.meta.type === "trash");
      const create = await call(page, "workspace.card.create", { parentId: "root", type: "trash" });
      const trashed = await call(page, "workspace.card.trash", { cardId: b1 });
      const parent = await parentOf(page, b1);
      if (!optIn) {
        R.record(
          "S5a builtInTypes: false without opt-in: no trash type (create fails unknownType), workspace.card.trash fails notFound",
          !bin && create.code === "unknownType" && trashed.code === "notFound" && parent === "root",
          J({ create: create.code, trashed: trashed.code }),
        );
      } else {
        R.record(
          "S5b builtInTypes: false with registerCardType(trashType): the seed's Trash exists, a second fails trashExists, B1 moves to it",
          !!bin && create.code === "trashExists" && !trashed.isError && parent === bin.meta.id,
          J({ bin: bin?.meta.title, create: create.code, trashed: trashed.text, parent }),
        );
      }
    });
  }

  await block("S5c", { module: OPT_MODULE(true, true) }, async ({ page }) => {
    const kids = await call(page, "workspace.card.list", { parentId: "root" });
    const bin = kids.structured.cards.find((c) => c.meta.type === "trash")?.meta.id;
    if (bin) await focus(page, bin);
    const worded = await until(async () =>
      (await page.locator("main").innerText()).includes("The bin keeps things for 30 days."),
    );
    const fallback = (await page.locator("main").innerText()).includes("Deleted cards stay here");
    R.record(
      'S5c a spread copy { ...trashType, label: "Bin" } keeps the worded trash views: its empty state reads strings.trashEmptyBody (decision 83)',
      !!bin && worded && !fallback,
      J({ bin, worded, fallback }),
    );
  });

  {
    const { ids, json } = planSeed();
    await block("S6", { seedJson: json }, async ({ page }) => {
      await call(page, "workspace.card.trash", { cardId: ids.beta });
      await call(page, "ui.linkPicker.open", { parentId: "root" });
      const picker = page.getByRole("dialog");
      await picker.waitFor({ timeout: 2000 });
      const text = await picker.innerText();
      await page.keyboard.press("Escape");
      const copyPicker = await check(page, "ui.copyPicker.open", { cardId: ids.beta });
      R.record(
        "S6 the link picker lists the Trash but no card in it; the Copy picker refuses a card in trash (alreadyInTrash)",
        text.includes("Trash") && !/^Beta\b/m.test(text) && copyPicker.code === "alreadyInTrash",
        J({ text: text.slice(0, 400), copyPicker: copyPicker.code }),
      );
    });
  }

  consoleCheck(R, log);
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

await run("TRASH", trashSuite);
await browser.close();
REPORT.finish();
