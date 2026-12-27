/**
 * The Web Components shell (src/elements; spec 09-architecture §5) on its demo page,
 * test/e2e/fixtures/host/elements.html (dev server): parity with the React shell, part B (plan
 * decision 136).
 * Every ID carries the tag `PB` where the three Web Components suites share it ("9A S1",
 * "PA S1"; "PA P1" / "PB P1", likewise P2, D1, D2, X1, X2). Fresh browser contexts; one browser.
 * Usage: npm run test:e2e -- web-components-parity-b-criteria   (env: ONLY=PB D1,PB P1,...; DEBUG=1)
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
  registryCall,
  seedFromBaseline,
  settleAnimations,
  sleep,
  untilWith,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const R = createReporter("web-components-parity-b-criteria");
const BASELINE = readBaseline();
const B = JSON.parse(BASELINE);
const DEMO = hostPage("wc");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();
/** A registry call on the element (part B's `window.__wc` init script), caller `ui`. */
const call = registryCall({ registry: "window.__wc.ws().commands", key: "s", raw: true });

/**
 * Parity part B (tag PB; plan decision 136; spec 09-architecture §5): further features
 * of `<chlorofil-workspace>`. Q<n>: the quick switcher and command palette (spec 05-shell
 * §2.7, §7): Ctrl/Cmd+K, Recent on an empty query, a title search, Enter opens and focuses the
 * stage H1, Escape returns focus, `>` commands (Theme), the argument form (a note's "Append to
 * note"), no Delete / Empty trash without the shell's delete dialog. PB P<n>: the panel's Pinned
 * and Recent sections, "Jump to…", Alt+Shift+↓ on a pin, hover peek with "Keep panel open" (spec
 * 05-shell §2.3). PB D<n>: drag and drop (spec 03-views §4; synthetic HTML5 DragEvents with a
 * constructed DataTransfer, as in dock-criteria, dispatched inside the shadow roots,
 * composed): nest, reorder at an edge, Alt copy, a crumb, the stage body, an icon as the source, a
 * self drop refused. W1: a `wide` tile spans two columns while the grid has them. B<n>: crumb
 * menus and width folding (spec 05-shell §2.2). K<n>: the dock (spec 05-shell §1.4): dock,
 * placeholder, Show in dock, Escape in the dock, Undock and focus, the overlay below 1024px,
 * persistence. PB X<n>, X3: the bridges: an app card's frame (`ctx.app`), an assistant turn on the
 * console's stub provider (`window.__chlorofil.assistant.useStub`, `ctx.assistant`), the
 * registry's confirmation dialog declining an assistant's delete, and (X3) a provider given as
 * `options.assistant`. L1: the dev Lit counter logs no "Lit is in dev mode" warning. V<n>:
 * React-shell parity: a type's icon view, the Open glyph (Maximize2) of icon tiles and list
 * preview rows only with `chrome.openGlyph` (V1a / V1g, decision 208), the
 * classic top bar's actions, the single-key shortcuts checkbox, the panel's workspace header menu,
 * the Invalid data full view with Reset to default, `<html data-save-failed>` and the "Not saved"
 * announcement, a rename from the registry while a title is being edited replacing the draft, an
 * icon tile's badge following its card's own summary (V8: a fixture type `wcp-ref-badge` with
 * `reads: ["refs"]` whose badge is its referenced card's title, renamed outside the icon's parent).
 * Seed: fixtures/baseline-storage.txt (cards 1–6, 5 with 5.1 and 5.2), renamed for unique titles.
 * In-page reads walk the open shadow roots (`window.__wc`, an init script).
 */
async function parityB() {
  const ID = {
    c1: B.tree.children[0].id,
    c2: B.tree.children[1].id,
    c3: B.tree.children[2].id,
    c4: B.tree.children[3].id,
    c5: B.tree.children[4].id,
    c6: B.tree.children[5].id,
    c5_1: B.tree.children[4].children[0].id,
    c5_2: B.tree.children[4].children[1].id,
  };
  const TITLES = {
    [ID.c1]: "Alpha",
    [ID.c2]: "Beta",
    [ID.c3]: "Gamma",
    [ID.c4]: "Delta",
    [ID.c5]: "Epsilon",
    [ID.c6]: "Eta",
    [ID.c5_1]: "Theta",
    [ID.c5_2]: "Zeta",
  };
  /** The baseline seed with unique titles. */
  function seed(ui = {}) {
    const s = JSON.parse(seedFromBaseline(BASELINE, ui));
    const rename = (n) => {
      if (TITLES[n.id]) n.title = TITLES[n.id];
      n.children.forEach(rename);
    };
    rename(s.tree);
    return JSON.stringify(s);
  }

  /** In-page helpers over every open shadow root. */
  const HELPERS = () => {
    const roots = () => {
      const out = [document];
      const walk = (root) => {
        for (const el of root.querySelectorAll("*")) {
          if (el.shadowRoot) {
            out.push(el.shadowRoot);
            walk(el.shadowRoot);
          }
        }
      };
      walk(document);
      return out;
    };
    const all = (sel) => roots().flatMap((r) => [...r.querySelectorAll(sel)]);
    /** A tile frame of `id` whose grid belongs to the card element with attribute `owner`. */
    const tile = (id, owner) =>
      all(`article[data-chlorofil-card="${id}"]`).find((a) => {
        const host = a.getRootNode().host;
        const parent = host?.getRootNode().host;
        return host?.getAttribute("size") === "thumbnail" && parent?.hasAttribute(owner);
      }) ?? null;
    const el = (spec) => {
      switch (spec.kind) {
        case "stageTile":
          return tile(spec.id, "stage");
        case "dockTile":
          return tile(spec.id, "dock");
        case "icon":
          return all(`button[data-chlorofil-card="${spec.id}"]`)[0]?.parentElement ?? null;
        case "stageBody":
          return all("main > div.relative > div.bg-chlorofil-desktop")[0] ?? null;
        case "dockBody":
          return (
            all("aside[data-docked-card] > div.relative > div.bg-chlorofil-desktop")[0] ?? null
          );
        case "crumb":
          return (
            all('nav[aria-label="Card path"] button[data-crumb]').find(
              (b) => b.textContent.trim() === spec.title,
            ) ?? null
          );
        default:
          return null;
      }
    };
    const active = () => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      return a;
    };
    const ws = () => document.querySelector("chlorofil-workspace");
    window.__wc = { roots, all, tile, el, active, ws };
  };

  const ui = (page) =>
    page.evaluate(() => {
      const s = window.__wc.ws().store.getState();
      return {
        focusId: s.ui.focusId,
        docked: s.ui.dockedCardId ?? null,
        pinned: s.ui.pinned,
        theme: s.ui.theme,
      };
    });
  const childIds = (page, id) =>
    page.evaluate((id) => {
      const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
      return find(window.__wc.ws().store.getState().tree)?.children.map((c) => c.id) ?? null;
    }, id);
  const childTitles = (page, id) =>
    page.evaluate((id) => {
      const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
      return find(window.__wc.ws().store.getState().tree)?.children.map((c) => c.title) ?? null;
    }, id);
  /** The deep focused element: tag, id, label, the card it belongs to. */
  const focused = (page) =>
    page.evaluate(() => {
      const a = window.__wc.active();
      if (!a) return null;
      return {
        tag: a.tagName,
        id: a.id || null,
        label: a.getAttribute("aria-label"),
        card: a.getAttribute("data-chlorofil-card"),
        inDock: !!a.closest("aside[data-docked-card]"),
      };
    });
  const stageIdOf = (page) =>
    page.evaluate(() =>
      window.__wc.all("main[data-chlorofil-card]")[0]?.getAttribute("data-chlorofil-card"),
    );
  async function waitStage(page, id, timeout = 5000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if ((await stageIdOf(page)) === id) break;
      await sleep(50);
    }
    await frames(page, 2);
    return stageIdOf(page);
  }
  const until = untilWith({ timeout: 3000, swallow: false });
  const switcher = (page) => page.locator("dialog[data-switcher]");
  /** The switcher's options: accessible name and group. */
  const options = (page) =>
    switcher(page)
      .locator("[role=option]")
      .evaluateAll((els) =>
        els.map((o) => ({
          name: o.getAttribute("aria-label"),
          group: o.closest("[role=group]")?.getAttribute("aria-label") ?? "",
        })),
      );
  async function typeQuery(page, text) {
    await switcher(page).getByRole("combobox").fill(text);
    await frames(page, 2);
    return options(page);
  }

  /**
   * A synthetic drag of `src` over `dst` at `xFrac` of its width (element specs for `__wc.el`),
   * once the previous drop's card-move glides (decision 190) have settled: dragstart, dragover,
   * then drop when accepted and dragend. The point is taken from the target's box in the same task
   * as the dragover, so the drop zone the shell reads from that box is the one asked for even if
   * the tile moved since dragstart (`shift`). Returns the dragover's `prevented`, its `dropEffect`,
   * the ring classes on the target while over it, `shift` and the animations running then (shadow
   * roots too).
   */
  async function drag(page, src, dst, { xFrac = 0.5, alt = false, drop = true } = {}) {
    await settleAnimations(page);
    const r = await page.evaluate(
      async ([src, dst, xFrac, alt, drop]) => {
        const s = window.__wc.el(src);
        const d = window.__wc.el(dst);
        if (!s || !d) return { error: `missing ${!s ? J(src) : J(dst)}` };
        function J(v) {
          return JSON.stringify(v);
        }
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
        const base = {
          bubbles: true,
          cancelable: true,
          composed: true,
          dataTransfer: dt,
          altKey: alt,
        };
        const start = d.getBoundingClientRect();
        s.dispatchEvent(new DragEvent("dragstart", { ...base, clientX: 0, clientY: 0 }));
        await new Promise((f) => requestAnimationFrame(() => requestAnimationFrame(f)));
        const dragging = s.getAttribute("data-dragging");
        effects.dropEffect = "none";
        const rect = d.getBoundingClientRect();
        const opts = {
          ...base,
          clientX: rect.left + rect.width * xFrac,
          clientY: rect.top + Math.min(rect.height / 2, 40),
        };
        const ev = new DragEvent("dragover", opts);
        d.dispatchEvent(ev);
        await new Promise((f) => requestAnimationFrame(f));
        const ring = d.className.split(/\s+/).filter((c) => c.startsWith("ring-"));
        const roots = [document];
        for (let i = 0; i < roots.length; i++) {
          for (const el of roots[i].querySelectorAll("*"))
            if (el.shadowRoot) roots.push(el.shadowRoot);
        }
        const out = {
          prevented: ev.defaultPrevented,
          dropEffect: effects.dropEffect,
          ring,
          dragging,
          shift: [Math.round(rect.left - start.left), Math.round(rect.top - start.top)],
          running: roots.flatMap((r) => r.getAnimations()).filter((a) => a.playState === "running")
            .length,
        };
        if (drop && ev.defaultPrevented) d.dispatchEvent(new DragEvent("drop", opts));
        s.dispatchEvent(new DragEvent("dragend", opts));
        return out;
      },
      [src, dst, xFrac, alt, drop],
    );
    await frames(page, 3);
    return r;
  }

  async function criterion(name, opts, body) {
    if (!want(name)) return;
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: opts.seed ?? seed() },
        consoleLog: log,
        hash: opts.hash ?? DEMO,
        initScripts: [HELPERS],
        ...(opts.viewport ? { viewport: opts.viewport } : {}),
      });
      await c.page.waitForFunction(() => !!window.__wc?.ws()?.commands, null, { timeout: 15000 });
      await frames(c.page, 3);
      await body(c);
    } catch (e) {
      R.record(`${name} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }

  await criterion("Q1", {}, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5 });
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await waitStage(page, "root");
    await page.locator("main h1").focus();
    await page.keyboard.press("ControlOrMeta+k");
    await switcher(page).waitFor({ timeout: 3000 });
    const empty = {
      label: await switcher(page).getAttribute("aria-label"),
      modal: await switcher(page).evaluate((d) => d.open && d.matches(":modal")),
      combobox: await switcher(page)
        .getByRole("combobox")
        .evaluate((i) => i === window.__wc.active()),
      options: await options(page),
    };
    await R.check(
      'Q1a Ctrl/Cmd+K opens a modal "Jump to card" with the combobox focused; the empty query lists Recent (Epsilon in it)',
      () => ({
        ok:
          empty.label === "Jump to card" &&
          empty.modal &&
          empty.combobox &&
          empty.options.some((o) => o.group === "Recent" && o.name.startsWith("Epsilon")),
        detail: J(empty),
      }),
    );
    const found = await typeQuery(page, "zet");
    const bold = await switcher(page)
      .locator("[role=option] .font-semibold")
      .first()
      .innerText()
      .catch(() => "");
    await R.check(
      'Q1b "zet" lists "Zeta, in ChloroFilOS Workspace › Epsilon" with the match bold',
      () => ({
        ok:
          found.length >= 1 &&
          /^Zeta, in .*Epsilon$/.test(found[0].name) &&
          bold.toLowerCase() === "zet",
        detail: J({ found, bold }),
      }),
    );
    await page.keyboard.press("Enter");
    const stage = await waitStage(page, ID.c5_2);
    await frames(page, 3);
    const after = { stage, dialogs: await switcher(page).count(), focus: await focused(page) };
    await R.check(
      "Q1c Enter opens Zeta: the dialog is gone, the stage is 5.2, focus on its H1",
      () => ({
        ok: after.stage === ID.c5_2 && after.dialogs === 0 && after.focus?.tag === "H1",
        detail: J(after),
      }),
    );
    await page.keyboard.press("ControlOrMeta+k");
    await switcher(page).waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");
    await until(async () => (await switcher(page).count()) === 0, 2000);
    const esc = {
      dialogs: await switcher(page).count(),
      focus: await focused(page),
      stage: await stageIdOf(page),
    };
    await R.check("Q1d Escape closes it; focus returns to the stage H1; the stage stays", () => ({
      ok: esc.dialogs === 0 && esc.focus?.tag === "H1" && esc.stage === ID.c5_2,
      detail: J(esc),
    }));
  });

  await criterion("Q2", {}, async ({ page }) => {
    await page.locator("main h1").focus();
    await page.keyboard.press("ControlOrMeta+k");
    await switcher(page).waitFor({ timeout: 3000 });
    const cmds = await typeQuery(page, ">theme");
    await R.check(
      'Q2a ">theme" lists commands only: "Theme: Light" (dark is in effect, not offered)',
      () => ({
        ok:
          cmds.length > 0 &&
          cmds.every((o) => o.group === "Commands") &&
          cmds.some((o) => o.name === "Theme: Light") &&
          !cmds.some((o) => o.name === "Theme: Dark"),
        detail: J(cmds),
      }),
    );
    const index = cmds.findIndex((o) => o.name === "Theme: Light");
    for (let i = 0; i < index; i++) await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const theme = await until(
      async () => ((await ui(page)).theme === "light" ? "light" : null),
      2000,
    );
    await R.check("Q2b Enter runs it: ui.theme is light, the dialog closes", async () => ({
      ok: theme === "light" && (await switcher(page).count()) === 0,
      detail: J({ theme }),
    }));
    await call(page, "workspace.nav.focus", { cardId: ID.c3 });
    await waitStage(page, ID.c3);
    await page.locator("main h1").focus();
    await page.keyboard.press("ControlOrMeta+k");
    await switcher(page).waitFor({ timeout: 3000 });
    const destructive = await typeQuery(page, ">delete");
    await R.check('Q2c on Gamma the palette offers "Delete card · 3 Gamma"', () => ({
      ok: destructive.some((o) => o.name === "Delete card · 3 Gamma"),
      detail: J(destructive),
    }));
  });

  await criterion("Q3", {}, async ({ page }) => {
    const created = await call(page, "workspace.card.create", {
      parentId: "root",
      type: "note",
      title: "Memo",
    });
    const id = created.s?.id;
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    await page.locator("main h1").focus();
    await page.keyboard.press("ControlOrMeta+k");
    await switcher(page).waitFor({ timeout: 3000 });
    const opts = await typeQuery(page, ">append");
    await page.keyboard.press("Enter");
    const field = switcher(page).getByLabel("Text", { exact: true });
    await field.waitFor({ timeout: 2000 });
    const first = { opts, focused: await field.evaluate((el) => el === window.__wc.active()) };
    await R.check(
      'Q3a on a note ">append" lists "Append to note · …"; Enter shows its form, "Text" focused',
      () => ({
        ok: opts.some((o) => o.name.startsWith("Append to note")) && first.focused,
        detail: J(first),
      }),
    );
    await page.keyboard.press("Enter");
    const message = await switcher(page)
      .locator('input[aria-invalid="true"]')
      .evaluate(
        (el) =>
          el.getRootNode().getElementById(el.getAttribute("aria-describedby"))?.textContent ?? "",
      )
      .catch(() => "");
    await R.check(
      'Q3b Enter with the field empty: "Text is required" under it, aria-invalid; the dialog stays',
      async () => ({
        ok: message === "Text is required" && (await switcher(page).count()) === 1,
        detail: J({ message }),
      }),
    );
    await switcher(page).getByLabel("Text", { exact: true }).fill("paid");
    await page.keyboard.press("Enter");
    const closed = await until(async () => (await switcher(page).count()) === 0, 2000);
    const text = await until(
      () =>
        page.evaluate((id) => {
          const find = (n) => (n.id === id ? n : n.children.map(find).find(Boolean));
          const t = find(window.__wc.ws().store.getState().tree)?.data?.text ?? "";
          return t.includes("paid") ? t : null;
        }, id),
      2000,
    );
    await R.check(
      "Q3c the form runs the tool: the dialog closes, the note's text has the appended line",
      () => ({
        ok: closed === true && (text ?? "").split("\n").includes("paid"),
        detail: J({ closed, text }),
      }),
    );
  });

  await criterion("PB P1", {}, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5 });
    await call(page, "workspace.nav.focus", { cardId: ID.c3 });
    await call(page, "ui.pins.add", { cardId: ID.c4 });
    await call(page, "ui.pins.add", { cardId: ID.c6 });
    await call(page, "ui.panel.toggle", { open: true });
    await frames(page, 3);
    const tree = (label) =>
      page
        .locator(`#chlorofil-nav-panel [role=tree][aria-label="${label}"] [role=treeitem]`)
        .evaluateAll((rows) => rows.map((r) => r.textContent.trim()));
    const r = {
      pinned: await tree("Pinned"),
      recent: await tree("Recent"),
      jump: await page
        .locator("#chlorofil-nav-panel")
        .getByRole("button", { name: "Jump to…", exact: true })
        .count(),
    };
    await R.check(
      'PB P1a the panel shows Pinned (Delta, Eta), Recent (Epsilon first; Gamma, the focus, not listed, spec 05-shell §2.9) and a "Jump to…" button',
      () => ({
        ok:
          J(r.pinned) === J(["Delta", "Eta"]) &&
          r.recent[0] === "Epsilon" &&
          !r.recent.includes("Gamma") &&
          r.jump === 1,
        detail: J(r),
      }),
    );
    await page
      .locator('#chlorofil-nav-panel [role=tree][aria-label="Pinned"] [role=treeitem]')
      .first()
      .focus();
    await page.keyboard.press("Alt+Shift+ArrowDown");
    await frames(page, 3);
    const moved = (await ui(page)).pinned;
    await R.check("PB P1b Alt+Shift+↓ on the first pin moves it down (ui.pins.move)", () => ({
      ok: J(moved) === J([ID.c6, ID.c4]),
      detail: J(moved),
    }));
    await page
      .locator("#chlorofil-nav-panel")
      .getByRole("button", { name: "Jump to…", exact: true })
      .click();
    const opened = await switcher(page)
      .waitFor({ timeout: 2000 })
      .then(() => true)
      .catch(() => false);
    await R.check('PB P1c "Jump to…" opens the quick switcher', () => ({
      ok: opened,
      detail: J({ opened }),
    }));
    await page.keyboard.press("Escape");
    await frames(page, 2);
    await page
      .locator('#chlorofil-nav-panel [role=tree][aria-label="Pinned"] [role=treeitem]')
      .first()
      .click();
    const stage = await waitStage(page, ID.c6);
    await R.check("PB P1d a Pinned row opens its card", () => ({
      ok: stage === ID.c6,
      detail: stage,
    }));
  });

  await criterion("PB P2", {}, async ({ page }) => {
    const hidden = () => page.locator("#chlorofil-nav-panel").evaluate((d) => d.hidden);
    await page.mouse.move(400, 300);
    await page.mouse.move(2, 300);
    await sleep(500);
    const peek = {
      hidden: await hidden(),
      peek: await page.locator("#chlorofil-nav-panel").getAttribute("data-peek"),
      keep: await page
        .locator("#chlorofil-nav-panel")
        .getByRole("button", { name: "Keep panel open", exact: true })
        .count(),
      stored:
        (await page.evaluate(() => window.__wc.ws().store.getState().ui.panelVisible)) ?? null,
      focus: await focused(page),
    };
    await R.check(
      'PB P2a a mouse resting at the left edge for 300ms peeks the panel (data-peek, "Keep panel open"), ui.panelVisible unchanged, focus not moved',
      () => ({
        ok:
          !peek.hidden &&
          peek.peek !== null &&
          peek.keep === 1 &&
          !peek.stored &&
          !peek.focus?.label?.includes("panel"),
        detail: J(peek),
      }),
    );
    await page.mouse.move(900, 300);
    await sleep(700);
    const left = await hidden();
    await R.check("PB P2b it hides about 400ms after the pointer leaves it", () => ({
      ok: left,
      detail: J({ left }),
    }));
    await page.mouse.move(2, 300);
    await sleep(500);
    await page
      .locator("#chlorofil-nav-panel")
      .getByRole("button", { name: "Keep panel open", exact: true })
      .click();
    await page.mouse.move(900, 300);
    await sleep(700);
    const kept = {
      hidden: await hidden(),
      stored: await page.evaluate(() => window.__wc.ws().store.getState().ui.panelVisible),
    };
    await R.check(
      'PB P2c "Keep panel open" opens it for real: it stays after the pointer leaves',
      () => ({
        ok: !kept.hidden && kept.stored === true,
        detail: J(kept),
      }),
    );
  });

  await criterion("PB D1", {}, async ({ page }) => {
    const nest = await drag(
      page,
      { kind: "stageTile", id: ID.c3 },
      { kind: "stageTile", id: ID.c4 },
    );
    const into4 = await childIds(page, ID.c4);
    await R.check(
      "PB D1a Gamma dropped on Delta's middle: accent ring while over, move effect; Gamma is Delta's last child",
      () => ({
        ok:
          nest.prevented &&
          nest.dropEffect === "move" &&
          nest.ring.includes("ring-primary") &&
          nest.dragging === "true" &&
          into4?.at(-1) === ID.c3,
        detail: J({ nest, into4 }),
      }),
    );
    const edge = await drag(
      page,
      { kind: "stageTile", id: ID.c6 },
      { kind: "stageTile", id: ID.c1 },
      { xFrac: 0.1 },
    );
    const order = await childIds(page, "root");
    await R.check(
      "PB D1b Eta dropped on Alpha's left quarter: reordered before it (no ring)",
      () => ({
        ok: edge.prevented && edge.ring.length === 0 && order[0] === ID.c6 && order[1] === ID.c1,
        detail: J({ edge, order }),
      }),
    );
    const before = (await childIds(page, ID.c1)).length;
    const copy = await drag(
      page,
      { kind: "stageTile", id: ID.c2 },
      { kind: "stageTile", id: ID.c1 },
      { alt: true },
    );
    const after = await childTitles(page, ID.c1);
    const stillRoot = (await childIds(page, "root")).includes(ID.c2);
    await R.check(
      "PB D1c Alt-drop Beta on Alpha: copy effect; Beta stays, Alpha gets a copy",
      () => ({
        ok:
          copy.dropEffect === "copy" &&
          stillRoot &&
          after.length === before + 1 &&
          after.at(-1)?.startsWith("Beta"),
        detail: J({ copy, after, stillRoot }),
      }),
    );
    const self = await drag(
      page,
      { kind: "stageTile", id: ID.c5 },
      { kind: "stageTile", id: ID.c5 },
    );
    await R.check("PB D1d Epsilon over itself: no-drop (not prevented, dropEffect none)", () => ({
      ok: !self.prevented && self.dropEffect === "none",
      detail: J(self),
    }));
    const icon = await drag(page, { kind: "icon", id: ID.c5_1 }, { kind: "stageTile", id: ID.c2 });
    const into2 = await childIds(page, ID.c2);
    await R.check(
      "PB D1e Theta's icon (inside Epsilon's tile) dragged onto Beta's middle: it moves into Beta",
      () => ({
        ok: icon.prevented && into2?.includes(ID.c5_1),
        detail: J({ icon, into2 }),
      }),
    );
  });

  await criterion("PB D2", {}, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5 });
    await waitStage(page, ID.c5);
    const crumb = await drag(
      page,
      { kind: "stageTile", id: ID.c5_1 },
      { kind: "crumb", title: "ChloroFilOS Workspace" },
    );
    const rootKids = await childIds(page, "root");
    await R.check(
      "PB D2a Theta dropped on the root crumb: ring on the crumb; Theta is root's last child",
      () => ({
        ok: crumb.prevented && crumb.ring.includes("ring-primary") && rootKids.at(-1) === ID.c5_1,
        detail: J({ crumb, rootKids }),
      }),
    );
    await call(page, "workspace.card.create", {
      parentId: ID.c5,
      type: "container",
      title: "Iota",
    });
    await frames(page, 3);
    const body = await drag(page, { kind: "stageTile", id: ID.c5_2 }, { kind: "stageBody" });
    const kids = await childTitles(page, ID.c5);
    await R.check(
      "PB D2b Zeta dropped on the stage's empty body: appended last under the stage card",
      () => ({
        ok: body.prevented && J(kids) === J(["Iota", "Zeta"]),
        detail: J({ body, kids }),
      }),
    );
  });

  await criterion("W1", {}, async ({ page }) => {
    await page.evaluate(() => {
      const view = {
        mount(c) {
          c.textContent = "wide";
          return {
            update() {},
            unmount() {
              c.replaceChildren();
            },
          };
        },
      };
      window.__wc.ws().registry = [
        {
          type: "wide-test",
          label: "Wide",
          icon: { name: "folder" },
          defaultData: () => ({}),
          isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
          acceptsChildren: false,
          thumbnailSize: "wide",
          summarize: () => ({ text: "wide" }),
          views: { thumbnail: view, full: view },
        },
      ];
    });
    await page.waitForFunction(() => !!window.__wc?.ws()?.commands, null, { timeout: 15000 });
    await frames(page, 3);
    const made = await call(page, "workspace.card.create", {
      parentId: "root",
      type: "wide-test",
      title: "Wide",
    });
    await settleAnimations(page);
    const read = () =>
      page.evaluate((id) => {
        const t = window.__wc.tile(id, "stage");
        const host = t?.getRootNode().host;
        return {
          size: t?.getAttribute("data-tile-size"),
          span: host ? getComputedStyle(host).gridColumnEnd === "span 2" : false,
          width: Math.round(t?.getBoundingClientRect().width ?? 0),
          two: (() => {
            const grid = host?.closest("[data-tile-grid]");
            const g = grid ? getComputedStyle(grid) : null;
            return g
              ? Math.round(
                  2 * parseFloat(g.gridTemplateColumns.split(" ")[0]) + parseFloat(g.columnGap),
                )
              : null;
          })(),
        };
      }, made.s?.id);
    const wide = await read();
    await page.setViewportSize({ width: 560, height: 800 });
    await sleep(300);
    await frames(page, 3);
    const narrow = await read();
    await R.check(
      "W1 a wide tile spans two columns at 1280px (two tracks and a gap), and draws regular in one column",
      () => ({
        ok:
          wide.size === "wide" &&
          wide.span &&
          Math.abs(wide.width - wide.two) <= 1 &&
          narrow.size === "regular" &&
          !narrow.span,
        detail: J({ wide, narrow }),
      }),
    );
  });

  await criterion("B1", {}, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5_2 });
    await waitStage(page, ID.c5_2);
    const path = page.locator('nav[aria-label="Card path"]');
    const seps = await path
      .locator('button[aria-haspopup="menu"]')
      .evaluateAll((b) => b.map((x) => x.getAttribute("aria-label")));
    await path.getByRole("button", { name: "Cards in Epsilon", exact: true }).click();
    const menu = page.getByRole("menu", { name: "Cards in Epsilon", exact: true });
    await menu.waitFor({ timeout: 2000 });
    const items = await menu
      .getByRole("menuitem")
      .evaluateAll((els) =>
        els.map((e) => ({ text: e.textContent.trim(), current: e.getAttribute("aria-current") })),
      );
    const focusOnCurrent = await page.evaluate(() =>
      window.__wc.active()?.getAttribute("aria-current"),
    );
    await R.check(
      'B1a separators are crumb menus ("Cards in ChloroFilOS Workspace", "Cards in Epsilon"); Epsilon\'s lists Theta, Zeta with Zeta current (focused)',
      () => ({
        ok:
          J(seps) === J(["Cards in ChloroFilOS Workspace", "Cards in Epsilon"]) &&
          J(items.map((i) => i.text)) === J(["Theta", "Zeta"]) &&
          items[1].current === "true" &&
          focusOnCurrent === "true",
        detail: J({ seps, items, focusOnCurrent }),
      }),
    );
    await menu.getByRole("menuitem", { name: "Theta" }).click();
    const stage = await waitStage(page, ID.c5_1);
    await R.check("B1b choosing Theta opens it (a sibling switch)", () => ({
      ok: stage === ID.c5_1,
      detail: stage,
    }));
  });

  await criterion("B2", { viewport: { width: 700, height: 800 } }, async ({ page }) => {
    let parent = ID.c5_2;
    const titles = [
      "Kappa long title here",
      "Lambda long title here",
      "Mu long title here",
      "Nu long title here",
    ];
    for (const title of titles) {
      const r = await call(page, "workspace.card.create", {
        parentId: parent,
        type: "container",
        title,
      });
      parent = r.s.id;
    }
    await call(page, "workspace.nav.focus", { cardId: parent });
    await waitStage(page, parent);
    await sleep(200);
    const read = () =>
      page.locator('nav[aria-label="Card path"]').evaluate((nav) => {
        const ol = nav.querySelector("ol");
        return {
          crumbs: [...nav.querySelectorAll("[data-crumb]")].map((b) => b.textContent.trim()),
          more: !!nav.querySelector('button[aria-label="Show hidden path"]'),
          overflow: ol.scrollWidth > ol.clientWidth + 1,
          rows: new Set(
            [...nav.querySelectorAll("li")].map((li) => {
              const box = li.getBoundingClientRect();
              return Math.round(box.top + box.height / 2);
            }),
          ).size,
        };
      });
    const narrow = await read();
    await R.check("B2a a 7-level path at 700px: folded into …, one row, no overflow", () => ({
      ok: narrow.more && !narrow.overflow && narrow.rows === 1 && narrow.crumbs.length <= 3,
      detail: J(narrow),
    }));
    await page
      .locator('nav[aria-label="Card path"]')
      .getByRole("button", { name: "Show hidden path" })
      .click();
    const hidden = page.getByRole("menu", { name: "Hidden path", exact: true });
    await hidden.waitFor({ timeout: 2000 });
    const items = (await hidden.getByRole("menuitem").allInnerTexts()).map((t) => t.trim());
    const ancestors = ["ChloroFilOS Workspace", "Epsilon", "Zeta", ...titles.slice(0, -1)];
    const folded = ancestors.filter((t) => !narrow.crumbs.includes(t));
    await R.check(
      'B2b "…" opens the "Hidden path" menu of the folded ancestors (the path\'s ancestors that are not crumbs), root side first',
      () => ({
        ok: folded.length >= 2 && J(items) === J(folded),
        detail: J({ items, folded, crumbs: narrow.crumbs }),
      }),
    );
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1600, height: 800 });
    await sleep(300);
    const wide = await read();
    await R.check(
      "B2c widening to 1600px re-fits from the 5-item collapse: root, …, the last 2 ancestors, more crumbs than at 700px",
      () => ({
        ok:
          wide.more &&
          wide.crumbs.length > narrow.crumbs.length &&
          J(wide.crumbs) === J(["ChloroFilOS Workspace", titles[1], titles[2]]) &&
          !wide.overflow,
        detail: J({ wide, narrow }),
      }),
    );
  });

  await criterion("K1", {}, async ({ page }) => {
    const tools = await page.evaluate(() =>
      window.__wc
        .ws()
        .commands.listTools("ui")
        .map((t) => t.name)
        .filter((n) => /dock|assistant\.open/.test(n)),
    );
    const docked = await call(page, "ui.card.dock", { cardId: ID.c5 });
    await frames(page, 4);
    const dock = page.locator("aside[data-docked-card]");
    const r = {
      tools,
      docked: docked.isError ? docked.text : (await ui(page)).docked,
      h2: await dock
        .locator("h2")
        .innerText()
        .catch(() => null),
      undock: await dock.getByRole("button", { name: "Undock", exact: true }).count(),
      zoomOut: await dock.getByRole("button", { name: "Zoom out", exact: true }).count(),
      stage: await stageIdOf(page),
      placeholder: await page.evaluate((id) => {
        const t = window.__wc.tile(id, "stage");
        return t?.hasAttribute("data-docked-tile") ? t.textContent.includes("Docked") : null;
      }, ID.c5),
      grandkids: await dock.locator("article[data-chlorofil-card]").count(),
    };
    await R.check(
      "K1a ui.card.dock / ui.card.undock / ui.dock.activate (decision 247) / ui.dock.setWidth registered (no ui.assistant.open without a provider); docking Epsilon: the dock shows it (H2, Undock, no Zoom out, its 2 children), the stage stays root, its tile is the Docked placeholder",
      () => ({
        ok:
          J(tools.sort()) ===
            J(["ui.card.dock", "ui.card.undock", "ui.dock.activate", "ui.dock.setWidth"]) &&
          r.docked === ID.c5 &&
          r.h2 === "Epsilon" &&
          r.undock === 1 &&
          r.zoomOut === 0 &&
          r.stage === "root" &&
          r.placeholder === true &&
          r.grandkids === 2,
        detail: J(r),
      }),
    );
    await page.locator("main").getByRole("button", { name: "Show in dock", exact: true }).click();
    await sleep(300);
    const shown = { stage: await stageIdOf(page), focus: await focused(page) };
    await R.check(
      "K1b Show in dock keeps the stage on root and moves focus into the dock (its H2)",
      () => ({
        ok: shown.stage === "root" && shown.focus?.inDock && shown.focus?.tag === "H2",
        detail: J(shown),
      }),
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press("Alt+ArrowUp");
    await frames(page, 3);
    const keys = { stage: await stageIdOf(page), docked: (await ui(page)).docked };
    await R.check(
      "K1c Escape and Alt+↑ inside the dock leave the stage and the dock as they are",
      () => ({
        ok: keys.stage === "root" && keys.docked === ID.c5,
        detail: J(keys),
      }),
    );
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => !!window.__wc?.ws()?.commands, null, { timeout: 15000 });
    await page
      .locator("aside[data-docked-card]")
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    const reloaded = {
      docked: (await ui(page)).docked,
      aside: await page.locator("aside[data-docked-card]").count(),
    };
    await R.check("K1d the dock persists across a reload", () => ({
      ok: reloaded.docked === ID.c5 && reloaded.aside === 1,
      detail: J(reloaded),
    }));
    await page
      .locator("aside[data-docked-card]")
      .getByRole("button", { name: "Undock", exact: true })
      .click();
    await sleep(300);
    const undone = {
      docked: (await ui(page)).docked,
      aside: await page.locator("aside[data-docked-card]").count(),
      stage: await stageIdOf(page),
      focus: await focused(page),
    };
    await R.check(
      "K1e Undock: the dock goes, the stage is the card's parent, focus on Epsilon's tile",
      () => ({
        ok:
          undone.docked === null &&
          undone.aside === 0 &&
          undone.stage === "root" &&
          undone.focus?.tag === "ARTICLE" &&
          undone.focus?.card === ID.c5,
        detail: J(undone),
      }),
    );
  });

  await criterion("K2", { viewport: { width: 900, height: 800 } }, async ({ page }) => {
    await call(page, "ui.card.dock", { cardId: ID.c3 });
    await frames(page, 4);
    const r = await page.evaluate(() => {
      const card = window.__wc.all("chlorofil-card[dock]")[0];
      const stage = window.__wc.all("chlorofil-card[stage]")[0];
      const aside = card?.shadowRoot.querySelector("aside");
      const header = stage?.shadowRoot.querySelector("main > header");
      const a = aside?.getBoundingClientRect();
      const h = header?.getBoundingClientRect();
      const frame = card?.parentElement;
      return {
        slot: frame?.getAttribute("slot"),
        inStage: frame?.parentElement === stage,
        belowTitleBar: !!a && !!h && a.top >= h.bottom - 1,
      };
    });
    await R.check(
      "K2 at 900px the dock (its sized frame) overlays the stage body (overlay slot), below the stage title bar",
      () => ({
        ok: r.slot === "overlay" && r.inStage && r.belowTitleBar,
        detail: J(r),
      }),
    );
  });

  await criterion("K3", {}, async ({ page }) => {
    await call(page, "ui.card.dock", { cardId: ID.c5 });
    await frames(page, 4);
    const into = await drag(page, { kind: "stageTile", id: ID.c3 }, { kind: "dockBody" });
    const kids = await childIds(page, ID.c5);
    const out = await drag(
      page,
      { kind: "dockTile", id: ID.c5_1 },
      { kind: "stageTile", id: ID.c1 },
    );
    const into1 = await childIds(page, ID.c1);
    const placeholder = await drag(
      page,
      { kind: "stageTile", id: ID.c5 },
      { kind: "stageTile", id: ID.c2 },
    );
    await R.check(
      "K3 drag and drop with the dock: a stage tile dropped on the dock body nests into the docked card; a dock child tile drags out onto a stage tile; the placeholder is no drag source",
      () => ({
        ok:
          into.prevented &&
          kids.at(-1) === ID.c3 &&
          out.prevented &&
          into1.includes(ID.c5_1) &&
          !placeholder.prevented &&
          placeholder.dragging !== "true",
        detail: J({ into, kids, out, into1, placeholder }),
      }),
    );
  });

  await criterion("PB X1", {}, async ({ page }) => {
    const made = await call(page, "workspace.card.create", {
      parentId: "root",
      type: "app",
      title: "App",
    });
    const id = made.s?.id;
    const set = await call(page, `card.app.setSource`, {
      cardId: id,
      html: "<!doctype html><p>hello</p>",
      connectDomains: [],
      resourceDomains: [],
    });
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    const frame = await until(
      () => page.evaluate(() => window.__wc.all("iframe[data-chlorofil-app]").length),
      5000,
    );
    await R.check("PB X1 an app card on the stage hosts its frame (ctx.app present)", () => ({
      ok: !set.isError && frame === 1,
      detail: J({ set: set.text, frame }),
    }));
  });

  await criterion("PB X2", {}, async ({ page }) => {
    await page.waitForFunction(() => !!window.__chlorofil?.assistant, null, { timeout: 15000 });
    await page.evaluate(
      ([c3]) => {
        window.__chlorofil.assistant.useStub([
          { toolCalls: [{ name: "workspace.card.delete", args: { cardId: c3 } }] },
          { text: "Stub answered." },
        ]);
      },
      [ID.c3],
    );
    await page.waitForFunction(
      () =>
        window.__wc
          .ws()
          .commands?.listTools("ui")
          .some((t) => t.name === "ui.assistant.open"),
      null,
      { timeout: 15000 },
    );
    await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
    const item = page.getByRole("menuitemcheckbox", { name: "Assistant", exact: true });
    const offered = await item.count();
    await item.click();
    const dock = page.locator("aside[data-docked-card]");
    await dock.locator("[data-chlorofil-assistant]").waitFor({ timeout: 10000 });
    const dockedType = await page.evaluate(() => {
      const { tree, ui } = window.__wc.ws().store.getState();
      const find = (n) => (n.id === ui.dockedCardId ? n : n.children.map(find).find(Boolean));
      return find(tree)?.type ?? null;
    });
    const composer = await dock.getByLabel("Ask the assistant").count();
    const unavailable = await dock
      .getByText("The assistant is not available in this workspace.")
      .count();
    await R.check(
      "PB X2a with the console stub (window.__chlorofil.assistant.useStub, no options.assistant) the menu offers Assistant; it docks an assistant card whose view has a provider (ctx.assistant: the composer, no unavailable notice)",
      () => ({
        ok: offered === 1 && dockedType === "assistant" && composer === 1 && unavailable === 0,
        detail: J({ offered, dockedType, composer, unavailable }),
      }),
    );
    await dock.getByLabel("Ask the assistant").fill("Delete Gamma");
    await dock.getByRole("button", { name: "Send", exact: true }).click();
    const confirm = page.locator("dialog[data-tool-confirm]");
    const asked = await confirm
      .waitFor({ timeout: 5000 })
      .then(() => confirm.innerText())
      .catch(() => "");
    await R.check(
      'PB X2b the assistant\'s delete waits for the confirmation dialog ("The assistant wants to run …")',
      () => ({
        ok: /The assistant wants to run/.test(asked),
        detail: J(asked),
      }),
    );
    await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
    const stopped = await until(
      async () =>
        (await dock.getByText("Stopped: you declined a change.").count()) > 0 ? true : null,
      5000,
    );
    const answered = await dock.getByText("Stub answered.").count();
    const kept = (await childIds(page, "root")).includes(ID.c3);
    await R.check(
      "PB X2c Cancel declines it: Gamma stays; the turn ends with the declined notice and no further model step (spec 08-assistant §2)",
      () => ({
        ok: kept && stopped === true && answered === 0,
        detail: J({ kept, stopped, answered }),
      }),
    );
  });

  await criterion("X3", {}, async ({ page }) => {
    const before = await page.evaluate(() =>
      window.__wc
        .ws()
        .commands?.listTools("ui")
        .some((t) => t.name === "ui.assistant.open"),
    );
    await page.evaluate(async () => {
      const { createStubProvider } = await import("/src/core/browser/providers/stub.ts");
      window.__wc.ws().options = {
        assistant: { provider: createStubProvider([{ text: "Option answered." }]) },
      };
    });
    const offered = await until(
      () =>
        page.evaluate(() =>
          window.__wc
            .ws()
            .commands?.listTools("ui")
            .some((t) => t.name === "ui.assistant.open"),
        ),
      15000,
    );
    await page.getByRole("button", { name: "Workspace menu", exact: true }).click();
    await page.getByRole("menuitemcheckbox", { name: "Assistant", exact: true }).click();
    const dock = page.locator("aside[data-docked-card]");
    await dock.locator("[data-chlorofil-assistant]").waitFor({ timeout: 10000 });
    await dock.getByLabel("Ask the assistant").fill("Hello");
    await dock.getByRole("button", { name: "Send", exact: true }).click();
    const answered = await until(
      async () => ((await dock.getByText("Option answered.").count()) > 0 ? true : null),
      5000,
    );
    await R.check(
      "X3 options.assistant { provider } (no console stub): Assistant is not offered before, is after the option is set; a turn answers from that provider",
      () => ({
        ok: before === false && offered === true && answered === true,
        detail: J({ before, offered, answered }),
      }),
    );
  });

  await criterion("L1", {}, async ({ page }) => {
    const warnings = [];
    page.on("console", (m) => warnings.push(m.text()));
    const made = await call(page, "workspace.card.create", { parentId: "root", type: "demo-lit" });
    await call(page, "workspace.nav.focus", { cardId: made.s?.id });
    await waitStage(page, made.s?.id);
    await sleep(500);
    const lit = warnings.filter((t) => /Lit is in dev mode/.test(t));
    await R.check('L1 opening the dev Lit counter logs no "Lit is in dev mode" warning', () => ({
      ok: !made.isError && lit.length === 0,
      detail: J({ created: made.isError ? made.text : "ok", lit }),
    }));
  });

  await criterion("V1", {}, async ({ page }) => {
    const probe = await call(page, "workspace.card.create", { parentId: ID.c5, type: "dev-probe" });
    await call(page, "workspace.card.rename", { cardId: probe.s?.id, title: "Probe" });
    await waitStage(page, "root");
    const icons = await until(() =>
      page.evaluate((id) => {
        const button = window.__wc.all(`button[data-chlorofil-card="${id}"]`)[0];
        if (!button?.querySelector('[data-probe="icon"]')) return null;
        const theta = window.__wc
          .all('button[aria-label^="Open"]')
          .find((b) => /Theta/.test(b.getAttribute("aria-label")));
        return {
          containers: button.querySelectorAll('[data-size="icon"]').length,
          probe: button.querySelector('[data-probe="icon"]')?.textContent ?? null,
          label: button.getAttribute("aria-label"),
          glyphs: window.__wc.all("[data-icon-open]").length,
          theta: !!theta,
        };
      }, probe.s?.id),
    );
    await R.check(
      "V1a icon tiles (spec 02-card-types §2.1, 05-shell §4.1): the probe's views.icon is mounted in its icon tile (one data-size=icon container, its number and title); by default no icon tile carries the Open glyph (chrome.openGlyph off, decision 208)",
      () => ({
        ok:
          !probe.isError &&
          icons?.containers === 1 &&
          /Probe/.test(icons?.probe ?? "") &&
          /^Open .*Probe$/.test(icons?.label ?? "") &&
          icons?.theta === true &&
          icons?.glyphs === 0,
        detail: J({ created: probe.isError ? probe.text : "ok", icons }),
      }),
    );
  });

  await criterion("V1g", { hash: `${DEMO}?chrome=openGlyph` }, async ({ page }) => {
    await waitStage(page, "root");
    const glyphOf = (preview) =>
      until(() =>
        page.evaluate((preview) => {
          const theta = window.__wc
            .all('button[aria-label^="Open"]')
            .find((b) => /Theta/.test(b.getAttribute("aria-label")));
          if (!theta) return null;
          const inList = !!theta.closest('[data-child-preview="list"]');
          if (inList !== preview) return null;
          const glyph = theta.querySelector("[data-icon-open]");
          return {
            svg: !!glyph?.querySelector("svg"),
            hidden: glyph?.getAttribute("aria-hidden") ?? null,
            title: glyph?.getAttribute("title") ?? null,
            label: theta.getAttribute("aria-label"),
          };
        }, preview),
      );
    const icon = await glyphOf(false);
    await call(page, "workspace.card.setData", { cardId: ID.c5, data: { preview: "list" } });
    const row = await glyphOf(true);
    await R.check(
      "V1g chrome.openGlyph (decision 208): the icon tile carries the aria-hidden Maximize2 titled Open in its corner, and so does a list preview row; the button's name stays Open <number> <title>",
      () => ({
        ok:
          icon?.svg === true &&
          icon?.hidden === "true" &&
          icon?.title === "Open" &&
          /^Open .*Theta$/.test(icon?.label ?? "") &&
          row?.svg === true &&
          row?.hidden === "true" &&
          /^Open .*Theta$/.test(row?.label ?? ""),
        detail: J({ icon, row }),
      }),
    );
  });

  await criterion("V2", { hash: `${DEMO}?layout=classic` }, async ({ page }) => {
    await until(() => page.evaluate(() => window.__wc.all("[data-top-bar-action]").length > 0));
    const bar = () =>
      page.evaluate(() => {
        const header = window.__wc.all("[data-top-bar-action]")[0].closest("header");
        const items = [...header.querySelectorAll("[data-top-bar-action], [data-sync-indicator]")];
        return items
          .filter((el) => !el.hidden)
          .map((el) => ({
            what: el.getAttribute("data-top-bar-action") ?? "sync",
            label: el.getAttribute("aria-label") ?? el.textContent.trim(),
          }));
      });
    const before = await bar();
    const theme0 = (await ui(page)).theme;
    await page.evaluate(() => window.__wc.all('[data-top-bar-action="theme"]')[0].click());
    await frames(page, 2);
    const theme1 = (await ui(page)).theme;
    const after = await bar();
    await R.check(
      'V2 classic top bar (spec 05-shell §1.2): Jump to card, Theme, Export, Import and the save status ("Saved") after the breadcrumb; Theme names the theme it switches to and switches it',
      () => ({
        ok:
          J(before.map((i) => i.what).slice(0, 5)) ===
            J(["jump", "theme", "export", "import", "sync"]) &&
          before[4]?.label === "Saved" &&
          theme0 !== theme1 &&
          before[1]?.label !== after[1]?.label,
        detail: J({ before, after, theme0, theme1 }),
      }),
    );
  });

  await criterion("V3", {}, async ({ page }) => {
    await call(page, "ui.shortcuts.open");
    const box = page.locator("main input[data-single-keys]");
    await box.waitFor({ timeout: 3000 });
    const noSheet = (await page.locator('[data-sheet="shortcuts"]').count()) === 0;
    const focusType = await page.evaluate(() => {
      const { tree, ui } = window.__wc.ws().store.getState();
      return tree.children.find((c) => c.id === ui.focusId)?.type ?? null;
    });
    const checked = await box.isChecked();
    await box.click();
    await frames(page, 2);
    const stored = await page.evaluate(() => window.__wc.ws().store.getState().ui.singleKeys);
    const unchecked = await box.isChecked();
    await R.check(
      "V3 shortcuts card (spec 05-shell §5.4, §6.2, decision 204): ui.shortcuts.open focuses a shortcuts card under the root (no sheet dialog); its single-key shortcuts checkbox is checked by default; unchecking it calls ui.singleKeys.set (ui.singleKeys false)",
      () => ({
        ok: noSheet && focusType === "shortcuts" && checked && !unchecked && stored === false,
        detail: J({ noSheet, focusType, checked, unchecked, stored }),
      }),
    );
  });

  await criterion("V4", {}, async ({ page }) => {
    await call(page, "ui.panel.toggle", { open: true });
    const header = page.locator("[data-workspace-header]");
    await header.waitFor({ timeout: 3000 });
    const label = await header.getAttribute("aria-label");
    await header.click();
    const menu = page.locator('[role="menu"][aria-label="Workspace menu"]:visible');
    await menu.waitFor({ timeout: 3000 });
    const groups = await menu.locator('[role="group"]').count();
    const expanded = await header.getAttribute("aria-expanded");
    await page.keyboard.press("Escape");
    await frames(page, 2);
    const back = await focused(page);
    await R.check(
      'V4 panel header (spec 05-shell §2.3): "Workspace menu: ChloroFilOS Workspace" opens the workspace menu (its groups) under it; Escape closes it and returns focus to the header',
      () => ({
        ok:
          label === "Workspace menu: ChloroFilOS Workspace" &&
          groups > 0 &&
          expanded === "true" &&
          back?.label === label,
        detail: J({ label, groups, expanded, back }),
      }),
    );
  });

  /**
   * The seed with Eta a note whose data fails `isValid` (spec 02-card-types §2.1 data lifecycle).
   */
  function invalidSeed() {
    const s = JSON.parse(seed());
    const eta = s.tree.children[5];
    eta.type = "note";
    eta.data = { text: 5 };
    return JSON.stringify(s);
  }

  await criterion("V5", { seed: invalidSeed() }, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c6 });
    await waitStage(page, ID.c6);
    const json = page.locator("main pre[data-invalid-data]");
    await json.waitFor({ timeout: 3000 });
    const shown = JSON.parse(await json.textContent());
    await page.locator("main [data-reset-data]").click();
    const dialog = page.locator('dialog[data-dialog="reset-data"]');
    await dialog.waitFor({ timeout: 3000 });
    await dialog.locator("[data-dialog-confirm]").click();
    const data = await until(() =>
      page.evaluate((id) => {
        const node = window.__wc
          .ws()
          .store.getState()
          .tree.children.find((c) => c.id === id);
        return typeof node?.data?.text === "string" ? node.data : null;
      }, ID.c6),
    );
    const gone = (await json.count()) === 0;
    await R.check(
      "V5 Invalid data (spec 02-card-types §2.1): the full view shows the stored data as JSON; \"Reset to default\" with a confirm resets it to the type's default and the note's own view replaces it",
      () => ({
        ok: shown?.text === 5 && J(data) === J({ text: "" }) && gone,
        detail: J({ shown, data, gone }),
      }),
    );
  });

  await criterion("V6", {}, async ({ page }) => {
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      window.__restoreSetItem = () => (Storage.prototype.setItem = original);
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("chlorofil:workspace")) {
          throw new DOMException("full", "QuotaExceededError");
        }
        return original.call(this, key, value);
      };
    });
    await call(page, "workspace.card.rename", { cardId: ID.c1, title: "Alpha 2" });
    const failed = await until(() =>
      page.evaluate(() => document.documentElement.hasAttribute("data-save-failed")),
    );
    const live = await page.evaluate(
      () => window.__wc.all("[data-live-region]")[0]?.textContent ?? "",
    );
    await page.evaluate(() => window.__restoreSetItem());
    await call(page, "workspace.card.rename", { cardId: ID.c1, title: "Alpha 3" });
    const cleared = await until(() =>
      page.evaluate(() => !document.documentElement.hasAttribute("data-save-failed")),
    );
    await R.check(
      'V6 save failure (spec 05-shell §1.2, 06-persistence-sync §1.1): html[data-save-failed] while saves fail, the live region announces "Not saved"; the next good save clears the attribute',
      () => ({
        ok: failed === true && /Not saved/.test(live) && cleared === true,
        detail: J({ failed, live, cleared }),
      }),
    );
  });

  await criterion("V7", {}, async ({ page }) => {
    await call(page, "ui.card.beginRename", { cardId: ID.c1 });
    const editing = await until(() =>
      page.evaluate(() => window.__wc.active()?.tagName === "INPUT"),
    );
    await page.keyboard.press("End");
    await page.keyboard.type(" draft");
    const draft = await page.evaluate(() => window.__wc.active()?.value ?? null);
    await call(page, "workspace.card.rename", { cardId: ID.c1, title: "Alpha renamed" });
    await frames(page, 2);
    const shown = await page.evaluate(() => window.__wc.active()?.value ?? null);
    await page.evaluate(() => window.__wc.active()?.blur());
    await frames(page, 2);
    const stored = await page.evaluate(
      (id) =>
        window.__wc
          .ws()
          .store.getState()
          .tree.children.find((c) => c.id === id)?.title ?? null,
      ID.c1,
    );
    await R.check(
      "V7 rename while editing (spec 05-shell §4.3, as the React shell's EditableText): a registry rename replaces the title's draft; leaving the field keeps the new title, not the stale draft",
      () => ({
        ok:
          editing &&
          draft === "Alpha draft" &&
          shown === "Alpha renamed" &&
          stored === "Alpha renamed",
        detail: J({ editing, draft, shown, stored }),
      }),
    );
  });

  await criterion("V8", {}, async ({ page }) => {
    await page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      if (core.getCardType("wcp-ref-badge")) return;
      const isObject = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
      core.registerCardType({
        type: "wcp-ref-badge",
        label: "Ref badge",
        icon: { name: "link" },
        defaultData: () => ({ target: { ref: "" } }),
        isValid: (d) => isObject(d) && isObject(d.target) && typeof d.target.ref === "string",
        acceptsChildren: false,
        reads: ["refs"],
        summarize: (data, _children, env) => {
          const read = env.refs?.get(data.target.ref);
          return { badge: { value: read?.state === "ok" ? read.card.meta.title : "none" } };
        },
        views: core.getCardType("note").views,
      });
    });
    await waitStage(page, "root");
    const made = await call(page, "workspace.card.create", {
      parentId: ID.c5,
      type: "wcp-ref-badge",
      title: "Reader",
      data: { target: { ref: ID.c1 } },
    });
    const id = made.s?.id;
    const badge = () =>
      page.evaluate(
        (id) =>
          window.__wc
            .all(`button[data-chlorofil-card="${id}"] [data-summary-badge]`)
            .map((b) => b.textContent.trim())[0] ?? null,
        id,
      );
    const first = await until(async () => ((await badge()) === "Alpha" ? "Alpha" : null));
    await call(page, "workspace.card.rename", { cardId: ID.c1, title: "Alpha moved" });
    const live = await until(async () =>
      (await badge()) === "Alpha moved" ? "Alpha moved" : null,
    );
    const label = await page.evaluate(
      (id) =>
        window.__wc.all(`button[data-chlorofil-card="${id}"]`)[0]?.getAttribute("aria-label") ??
        null,
      id,
    );
    await R.check(
      "V8 an icon tile's badge follows its card's own summary (as React's icon tile subscribes to it): a reference reader inside Epsilon shows its target's title, and the new title after the target (outside Epsilon) is renamed, also in the Open label",
      () => ({
        ok:
          !made.isError &&
          first === "Alpha" &&
          live === "Alpha moved" &&
          !!label &&
          label.includes("Alpha moved"),
        detail: J({ made: made.isError ? made.text : id, first, live, label }),
      }),
    );
  });

  /** The seed with Epsilon a container in `data`, and its first child a note with invalid data. */
  function containerSeed(data, invalidChild = false) {
    const s = JSON.parse(seed());
    const epsilon = s.tree.children[4];
    epsilon.type = "container";
    epsilon.data = data;
    if (invalidChild) {
      epsilon.children[0].type = "note";
      epsilon.children[0].data = { text: 5 };
    }
    return JSON.stringify(s);
  }

  /**
   * Registers `wcp-probe`: a container-like type whose recommended action, toolbar entry (an inline
   * svg icon) and settings view (`ctx.confirm`, `ctx.reportError`) the F checks drive.
   */
  const registerProbe = (page) =>
    page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      if (core.getCardType("wcp-probe")) return;
      const isObject = (d) => typeof d === "object" && d !== null && !Array.isArray(d);
      const view = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };
      const any = { type: "object", properties: {}, additionalProperties: false };
      window.__probe = { runs: [], confirmed: null, ctx: null, errors: [] };
      window.__wc
        .ws()
        .addEventListener("chlorofil-view-error", (e) => window.__probe.errors.push(e.detail.size));
      core.registerCardType({
        type: "wcp-probe",
        label: "Probe",
        icon: { name: "folder" },
        defaultData: () => ({ n: 1 }),
        isValid: (d) => isObject(d) && typeof d.n === "number",
        acceptsChildren: ["note"],
        fields: true,
        summarize: (data) => ({ text: String(data.n) }),
        recommendedActions: (ctx) => {
          const n = ctx.data.n;
          return [
            {
              label: "Run it",
              icon: { name: "plus" },
              onClick: () => void window.__probe.runs.push(n),
            },
          ];
        },
        actions: {
          bump: {
            title: "Bump",
            description: "Adds one.",
            inputSchema: any,
            annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
            run: (data) => ({ data: { n: data.n + 1 }, result: null }),
          },
        },
        commands: {
          toolbar: [
            {
              action: "bump",
              label: "Bump",
              icon: {
                svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24"/></svg>',
              },
            },
          ],
        },
        views: {
          thumbnail: view,
          full: view,
          settings: {
            mount: (container, ctx) => {
              window.__probe.ctx = ctx;
              return view.mount(container, ctx);
            },
          },
        },
      });
    });
  const createProbe = async (page, parentId = "root") => {
    await registerProbe(page);
    const made = await call(page, "workspace.card.create", {
      parentId,
      type: "wcp-probe",
      title: "Probe",
    });
    if (made.isError) throw new Error(made.text);
    return made.s.id;
  };

  await criterion("F1", { seed: containerSeed({ layout: "tabs" }, true) }, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5 });
    await waitStage(page, ID.c5);
    const shows = () =>
      page.evaluate(() => window.__wc.all("[data-tab-panel] pre[data-invalid-data]").length > 0);
    const invalid = await until(shows);
    await page.locator("[data-tab-panel] [data-reset-data]").click();
    await page.locator('dialog[data-dialog="reset-data"] [data-dialog-confirm]').click();
    const replaced = await until(async () => !(await shows()));
    await R.check(
      "F1 resetting invalid data in the active tab shows the note's own view at once (spec 02-card-types §2.2)",
      () => ({ ok: !!invalid && !!replaced, detail: J({ invalid, replaced }) }),
    );
  });

  await criterion("F2", {}, async ({ page }) => {
    const id = await createProbe(page);
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    const button = page.locator('main [data-recommended-action="Run it"]');
    await button.waitFor({ timeout: 3000 });
    await call(page, "workspace.card.setData", { cardId: id, data: { n: 7 } });
    await frames(page, 3);
    await button.click();
    const runs = await page.evaluate(() => window.__probe.runs);
    await R.check(
      "F2 a recommended action runs with the card's current data (spec 05-shell §4.2)",
      () => ({ ok: J(runs) === "[7]", detail: J(runs) }),
    );
  });

  await criterion("F3", {}, async ({ page }) => {
    const id = await createProbe(page);
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    const entry = page.locator(`main [data-type-entry="card.wcp-probe.bump"]`);
    await entry.waitFor({ timeout: 3000 });
    const own = await entry.locator('svg path[d="M0 0h24"]').count();
    await entry.focus();
    await page.keyboard.press("Enter");
    await until(
      async () => (await call(page, "workspace.card.get", { cardId: id })).s?.data?.n === 2,
    );
    await page.evaluate(async () => {
      const core = await import("/src/core/index.ts");
      core.registerCommands({
        types: ["wcp-probe"],
        toolbar: [{ action: "bump", label: "Bump too", icon: { name: "plus" } }],
      });
    });
    await frames(page, 3);
    const focus = await focused(page);
    await R.check(
      "F3 a toolbar entry draws its own svg icon (spec 02-card-types §2.7) and keeps keyboard focus when the entries are drawn again",
      () => ({ ok: own === 1 && focus?.label === "Bump", detail: J({ own, focus }) }),
    );
  });

  await criterion(
    "F4",
    {
      seed: containerSeed({
        fieldsFor: {
          "wcp-probe": {
            type: "object",
            properties: { points: { type: "integer", title: "Points" } },
          },
        },
      }),
    },
    async ({ page }) => {
      const id = await createProbe(page, ID.c5);
      await call(page, "ui.settings.open", { cardId: id });
      const field = page.locator(`[data-fields-form="${id}"] input[data-field="points"]`);
      await field.waitFor({ timeout: 3000 });
      await field.focus();
      await page.evaluate(() => {
        const { store } = window.__wc.ws();
        store.dispatch({
          type: "setSyncStatus",
          status: {
            state: "saved",
            pending: 0,
            conflicts: [],
            access: { roles: { root: "viewer" } },
          },
        });
      });
      const disabled = await until(() => field.isDisabled());
      await R.check(
        "F4 the field form's controls are disabled as soon as the role drops to viewer (spec 03-views §3.4)",
        () => ({ ok: !!disabled, detail: J({ id, disabled }) }),
      );
    },
  );

  await criterion("F5", {}, async ({ page }) => {
    await call(page, "ui.card.dock", { cardId: ID.c3 });
    const tile = page.locator(`main article[data-docked-tile][data-chlorofil-card="${ID.c3}"]`);
    await tile.waitFor({ timeout: 3000 });
    await settleAnimations(page);
    const undock = page.getByRole("menuitem", { name: "Undock", exact: true });
    const shown = () =>
      undock.waitFor({ timeout: 2000 }).then(
        () => true,
        () => false,
      );
    await tile.locator("[data-tile-title]").click({ button: "right" });
    const byContext = await shown();
    await page.keyboard.press("Escape");
    const dots = tile.locator(`[data-card-menu-button="${ID.c3}"]`);
    const byButton = (await dots.count()) === 1;
    if (byButton) await dots.click();
    const inMenu = byButton && (await shown());
    if (inMenu) await undock.click();
    const undocked = await until(async () => (await ui(page)).docked === null);
    await R.check(
      "F5 the docked card's placeholder tile has its card menu by right-click and `⋮`; its Undock undocks the card (spec 05-shell §1.4)",
      () => ({
        ok: byContext && inMenu && !!undocked,
        detail: J({ byContext, byButton, inMenu, undocked }),
      }),
    );
  });

  await criterion("F6", { viewport: { width: 1280, height: 500 } }, async ({ page }) => {
    let last = null;
    for (let i = 0; i < 40; i++) {
      last = (
        await call(page, "workspace.card.create", {
          parentId: "root",
          type: "note",
          title: `Far ${i}`,
        })
      ).s?.id;
    }
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await call(page, "ui.panel.toggle", { open: true });
    await call(page, "ui.tree.setExpanded", { cardId: "root", expanded: true });
    await frames(page, 3);
    await call(page, "workspace.nav.focus", { cardId: last });
    await waitStage(page, last);
    const seen = await until(() =>
      page.evaluate((id) => {
        const row = window.__wc.all(`#chlorofil-nav-panel [data-tree-id="${id}"]`).at(-1);
        const r = row?.getBoundingClientRect();
        return !!r && r.top >= 0 && r.bottom <= innerHeight;
      }, last),
    );
    await R.check(
      "F6 a focus change scrolls the card's row into view in the panel (spec 05-shell §2.3)",
      () => ({ ok: seen === true, detail: J({ last, seen }) }),
    );
  });

  await criterion("F7", {}, async ({ page }) => {
    await call(page, "workspace.nav.focus", { cardId: ID.c5_1 });
    await waitStage(page, ID.c5_1);
    /** Presses `key` on `button`: the focused item's place in the menu it opened. */
    const press = async (button, key) => {
      await button.focus();
      await page.keyboard.press(key);
      await frames(page, 3);
      const at = await page.evaluate(() => {
        const a = window.__wc.active();
        const menu = a?.closest('[role="menu"]');
        if (!menu) return null;
        const items = [...menu.querySelectorAll('[role^="menuitem"]')];
        const index = items.indexOf(a);
        return {
          id: menu.id,
          at: index === 0 ? "first" : index === items.length - 1 ? "last" : "",
        };
      });
      const controls = await button.getAttribute("aria-controls");
      await page.keyboard.press("Escape");
      await frames(page, 2);
      return {
        at: at?.at ?? null,
        controls: !!at?.id && controls === at.id,
        after: await button.getAttribute("aria-controls"),
      };
    };
    const out = {};
    for (const [name, button] of [
      ["workspace", page.getByRole("button", { name: "Workspace menu", exact: true }).first()],
      ["crumb", page.locator('nav[aria-label="Card path"] button[aria-haspopup="menu"]').first()],
    ]) {
      out[`${name}Down`] = await press(button, "ArrowDown");
      out[`${name}Up`] = await press(button, "ArrowUp");
    }
    await call(page, "workspace.nav.focus", { cardId: "root" });
    await waitStage(page, "root");
    const plus = page.locator('main button[aria-haspopup="menu"][aria-label^="Add"]').first();
    out.plusDown = await press(plus, "ArrowDown");
    out.plusUp = await press(plus, "ArrowUp");
    await R.check(
      "F7 Down opens the workspace, crumb and Plus menus on the first item, Up on the last; aria-controls names the open menu (spec 05-shell §3.2)",
      () => ({
        ok: Object.entries(out).every(
          ([name, r]) =>
            (name === "crumbDown"
              ? r.at !== null
              : r.at === (name.endsWith("Up") ? "last" : "first")) &&
            r.controls &&
            r.after === null,
        ),
        detail: J(out),
      }),
    );
  });

  await criterion("F8", {}, async ({ page }) => {
    const id = await createProbe(page);
    await call(page, "ui.settings.open", { cardId: id });
    await until(() => page.evaluate(() => !!window.__probe.ctx));
    await page.evaluate(() => {
      void window.__probe.ctx
        .confirm({ title: "Sure?", message: "Really", confirmLabel: "Yes" })
        .then((yes) => (window.__probe.confirmed = yes));
    });
    const dialog = page.locator('dialog[data-dialog="view-confirm"]');
    const asked = await dialog.waitFor({ timeout: 2000 }).then(
      () => true,
      () => false,
    );
    if (asked) await dialog.locator("[data-dialog-confirm]").click();
    const confirmed = await until(() => page.evaluate(() => window.__probe.confirmed));
    await page.evaluate(() => window.__probe.ctx.reportError(new Error("probe")));
    const errors = await until(() =>
      page.evaluate(() => (window.__probe.errors.length > 0 ? window.__probe.errors : null)),
    );
    await R.check(
      "F8 a settings view's ctx.confirm asks, and its failure is reported (spec 03-views §1.2 rule 5, §1.7)",
      () => ({
        ok: asked && confirmed === true && J(errors) === J(["full"]),
        detail: J({ asked, confirmed, errors }),
      }),
    );
  });

  await criterion("F9", {}, async ({ page }) => {
    const id = await createProbe(page);
    const templates = await call(page, "workspace.card.create", {
      parentId: "root",
      type: "templates",
    });
    await call(page, "workspace.card.create", {
      parentId: templates.s?.id,
      type: "note",
      title: "Starter",
    });
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    const plus = page
      .locator("main header button:has(svg)")
      .and(page.locator('[aria-label^="Add"]'));
    const popup = await until(() => plus.first().getAttribute("aria-haspopup"));
    await plus.first().click();
    await call(page, "workspace.card.rename", { cardId: id, title: "Probe 2" });
    await frames(page, 2);
    const expanded = await plus.first().getAttribute("aria-expanded");
    await R.check(
      "F9 Plus with one type and a template has aria-haspopup, and stays aria-expanded over a redraw (spec 05-shell §3.2)",
      () => ({
        ok: popup === "menu" && expanded === "true",
        detail: J({ popup, expanded, templates: templates.isError ? templates.text : "ok" }),
      }),
    );
  });

  await criterion("F10", {}, async ({ page }) => {
    const id = await createProbe(page);
    for (const n of [2, 3]) {
      await call(page, "workspace.card.setData", { cardId: id, data: { n } });
    }
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitStage(page, id);
    await page.locator(`main header [data-card-menu-button="${id}"]`).first().click();
    await page.getByRole("menuitem", { name: /^History/ }).click();
    const restore = page.locator('[data-sheet="history"] [data-history-restore]');
    await restore.first().waitFor({ timeout: 3000 });
    const entry = await restore
      .last()
      .evaluate((el) => el.closest("[data-history-entry]").getAttribute("data-history-entry"));
    const pressed = await restore.last().elementHandle();
    await pressed.focus();
    await page.keyboard.press("Enter");
    const redrawn = await until(() => pressed.evaluate((el) => !el.isConnected));
    const focus = await page.evaluate(
      () =>
        window.__wc.active()?.closest("[data-history-entry]")?.getAttribute("data-history-entry") ??
        null,
    );
    await R.check(
      "F10 Restore in a card's History keeps keyboard focus on that entry when the list is drawn again",
      () => ({ ok: !!redrawn && focus === entry, detail: J({ redrawn, entry, focus }) }),
    );
  });

  await criterion(
    "F11",
    {
      seed: containerSeed({
        fieldsFor: {
          "wcp-late": {
            type: "object",
            properties: { points: { type: "integer", title: "Points" } },
          },
        },
      }),
    },
    async ({ page }) => {
      await page.evaluate(async () => {
        const core = await import("/src/core/index.ts");
        window.__loads = 0;
        const thumbnail = {
          mount: () => ({ update: () => undefined, unmount: () => undefined }),
        };
        const full = {
          mount: (container, ctx) => {
            const box = document.createElement("div");
            box.dataset.lateView = "";
            container.append(box);
            const form = ctx.mountFields(box);
            return {
              update: () => undefined,
              unmount: () => {
                form.unmount();
                box.remove();
              },
            };
          },
        };
        core.registerCardType({
          type: "wcp-late",
          label: "Late",
          icon: { name: "folder" },
          defaultData: () => ({}),
          isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
          acceptsChildren: false,
          fields: true,
          summarize: () => ({}),
          views: {
            thumbnail,
            full: () =>
              ++window.__loads === 1
                ? Promise.reject(new Error("offline"))
                : Promise.resolve({ default: full }),
          },
        });
      });
      const made = await call(page, "workspace.card.create", {
        parentId: ID.c5,
        type: "wcp-late",
        title: "Late",
      });
      const id = made.s?.id;
      await call(page, "workspace.nav.focus", { cardId: id });
      const reload = page.locator("main").getByRole("button", { name: "Reload card" });
      const failed = await reload.waitFor({ timeout: 3000 }).then(
        () => true,
        () => false,
      );
      if (failed) await reload.click();
      const field = page.locator('main [data-late-view] input[data-field="points"]');
      const drawn = await field.waitFor({ timeout: 3000 }).then(
        () => true,
        () => false,
      );
      if (drawn) {
        await field.fill("5");
        await field.press("Tab");
      }
      const saved = await until(
        async () =>
          (await call(page, "workspace.card.get", { cardId: id })).s?.data?.fields?.points === 5,
      );
      await R.check(
        "F11 Reload card loads a view again after its load failed (spec 03-views §1.2 rule 5), and ctx.mountFields in it draws the parent's field form, whose edit is saved (§3.4)",
        () => ({
          ok: failed && drawn && !!saved,
          detail: J({ made: made.isError ? made.text : id, failed, drawn, saved }),
        }),
      );
    },
  );

  await criterion("BD1", { hash: `${DEMO}?dock=bottom` }, async ({ page }) => {
    await call(page, "ui.card.dock", { cardId: ID.c5, position: "bottom" });
    await call(page, "ui.card.dock", { cardId: ID.c3, position: "side" });
    await frames(page, 4);
    const r = await page.evaluate(() => {
      const side = window.__wc.all('aside[data-docked-card][data-dock-position="side"]')[0];
      const bottom = window.__wc.all('aside[data-docked-card][data-dock-position="bottom"]')[0];
      const main = window.__wc.all("main[data-chlorofil-card]")[0];
      const nav = window.__wc.all("#chlorofil-nav-panel")[0];
      const column = window.__wc.all('chlorofil-card[dock="bottom"]')[0]?.parentElement
        ?.parentElement;
      const layout = column?.closest("[data-shell-layout]")?.getAttribute("data-shell-layout");
      const sr = side?.getBoundingClientRect();
      const br = bottom?.getBoundingClientRect();
      const mr = main?.getBoundingClientRect();
      const nr = nav?.getBoundingClientRect();
      const cr = column?.getBoundingClientRect();
      const pad = column ? getComputedStyle(column) : null;
      const inner =
        cr && pad
          ? {
              left: cr.left + parseFloat(pad.paddingLeft),
              right: cr.right - parseFloat(pad.paddingRight),
            }
          : null;
      return {
        layout,
        sideId: side?.getAttribute("data-docked-card"),
        bottomId: bottom?.getAttribute("data-docked-card"),
        belowStage: !!br && !!mr && br.top >= mr.bottom - 2,
        underPanel:
          layout === "cards"
            ? !!column && !!nav && column.contains(nav)
            : !!br && !!nr && br.left >= nr.right - 2,
        fullWidth:
          !!br &&
          !!inner &&
          Math.abs(br.left - inner.left) <= 2 &&
          Math.abs(br.right - inner.right) <= 2,
        sideVisible: !!sr && sr.width > 0,
      };
    });
    await page
      .locator(`article[data-chlorofil-card="${ID.c5}"]`)
      .getByRole("button", { name: "Show in dock", exact: true })
      .click();
    await sleep(200);
    const focusBottom = await page.evaluate(() =>
      window.__wc.active()?.closest("[data-docked-card]")?.getAttribute("data-dock-position"),
    );
    await page
      .locator(`article[data-chlorofil-card="${ID.c3}"]`)
      .getByRole("button", { name: "Show in dock", exact: true })
      .click();
    await sleep(200);
    const focusSide = await page.evaluate(() =>
      window.__wc.active()?.closest("[data-docked-card]")?.getAttribute("data-dock-position"),
    );
    await call(page, "ui.card.dock", { cardId: ID.c5_1, position: "side" });
    await frames(page, 4);
    const nestedPlaceholder = await page.evaluate((id) => {
      const tile = window.__wc.tile(id, "dock");
      const owner = tile?.getRootNode().host?.getRootNode().host;
      return !!tile?.hasAttribute("data-docked-tile") && owner?.getAttribute("dock") === "bottom";
    }, ID.c5_1);
    await page.setViewportSize({ width: 900, height: 700 });
    await frames(page, 4);
    const narrowBottom = await page.evaluate(() => {
      const card = window.__wc.all('chlorofil-card[dock="bottom"]')[0];
      const stage = window.__wc.all("chlorofil-card[stage]")[0];
      const frame = card?.parentElement;
      return {
        slot: frame?.getAttribute("slot"),
        inStage: frame?.parentElement === stage,
      };
    });
    await page
      .locator('aside[data-dock-position="bottom"]')
      .getByRole("button", { name: "Undock", exact: true })
      .click();
    await frames(page, 4);
    const afterUndock = await page.evaluate(() => {
      const s = window.__wc.ws().store.getState().ui;
      return { side: s.dockedCardId ?? null, bottom: s.bottomDockedCardId ?? null };
    });
    await R.check(
      "BD1 WC ?dock=bottom supports side + bottom open simultaneously, full-width non-overlay placement, slot focus via Show in dock, placeholder in bottom container, and independent bottom Undock",
      () => ({
        ok:
          r.sideId === ID.c3 &&
          r.bottomId === ID.c5 &&
          r.belowStage &&
          r.underPanel &&
          r.fullWidth &&
          r.sideVisible &&
          focusBottom === "bottom" &&
          focusSide === "side" &&
          nestedPlaceholder &&
          narrowBottom.slot === null &&
          !narrowBottom.inStage &&
          afterUndock.side === ID.c5_1 &&
          afterUndock.bottom === null,
        detail: J({ r, focusBottom, focusSide, nestedPlaceholder, narrowBottom, afterUndock }),
      }),
    );
  });

  await criterion(
    "BD2",
    { hash: `${DEMO}?dock=bottom`, viewport: { width: 1400, height: 900 } },
    async ({ page }) => {
      await call(page, "ui.card.dock", { cardId: ID.c5, position: "bottom" });
      await frames(page, 4);
      const read = () =>
        page.evaluate(() => {
          const card = window.__wc.all('chlorofil-card[dock="bottom"]')[0];
          const aside = card?.shadowRoot?.querySelector('aside[data-dock-position="bottom"]');
          const handle = card?.parentElement?.querySelector("[data-dock-resize]");
          const r = aside?.getBoundingClientRect();
          const h = handle?.getBoundingClientRect();
          return {
            height: r ? Math.round(r.height) : null,
            handleTop: h ? Math.round(h.top) : null,
            asideTop: r ? Math.round(r.top) : null,
            orientation: handle?.getAttribute("aria-orientation"),
            now: handle ? Number(handle.getAttribute("aria-valuenow")) : null,
            min: handle ? Number(handle.getAttribute("aria-valuemin")) : null,
            max: handle ? Number(handle.getAttribute("aria-valuemax")) : null,
            stored: window.__wc.ws().store.getState().ui.dockHeight ?? null,
          };
        });
      const first = await read();
      await page.evaluate(() => {
        window.__wc
          .all('chlorofil-card[dock="bottom"]')[0]
          ?.parentElement?.querySelector("[data-dock-resize]")
          ?.focus();
      });
      await page.keyboard.press("ArrowUp");
      const afterUp = await until(async () =>
        (await read()).stored === 296 ? await read() : null,
      );
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => !!window.__wc?.ws()?.commands, null, { timeout: 15000 });
      await frames(page, 4);
      const reloaded = await read();
      await page.locator('[data-dock-resize][aria-orientation="horizontal"]').dblclick();
      const afterReset = await until(async () =>
        (await read()).stored === 280 ? await read() : null,
      );
      const bottomBody = () =>
        page.evaluate(() => {
          const card = window.__wc.all('chlorofil-card[dock="bottom"]')[0];
          return !!card?.shadowRoot?.querySelector(
            'aside[data-dock-position="bottom"] > div.relative > div.bg-chlorofil-desktop',
          );
        });
      const hasBottomBody = await bottomBody();
      const into = await page.evaluate(
        async ([c1]) => {
          const s = window.__wc.el({ kind: "stageTile", id: c1 });
          const d = window.__wc
            .all('chlorofil-card[dock="bottom"]')[0]
            ?.shadowRoot?.querySelector(
              'aside[data-dock-position="bottom"] > div.relative > div.bg-chlorofil-desktop',
            );
          if (!s || !d) return { ok: false, missing: true };
          const dt = new DataTransfer();
          const base = { bubbles: true, cancelable: true, composed: true, dataTransfer: dt };
          s.dispatchEvent(new DragEvent("dragstart", base));
          const rect = d.getBoundingClientRect();
          const over = new DragEvent("dragover", {
            ...base,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + 20,
          });
          d.dispatchEvent(over);
          if (over.defaultPrevented) {
            d.dispatchEvent(
              new DragEvent("drop", {
                ...base,
                clientX: rect.left + rect.width / 2,
                clientY: rect.top + 20,
              }),
            );
          }
          s.dispatchEvent(new DragEvent("dragend", base));
          return { ok: over.defaultPrevented };
        },
        [ID.c1],
      );
      await frames(page, 4);
      const dKids = await childIds(page, ID.c5);
      await R.check(
        "BD2 WC bottom dock has top-edge horizontal separator (280 initial, 200-480), ArrowUp/reload/dblclick persist ui.dockHeight, and stage tile drops into bottom dock",
        () => ({
          ok:
            Math.abs((first.height ?? 0) - 280) <= 1 &&
            first.orientation === "horizontal" &&
            first.now === 280 &&
            first.min === 200 &&
            first.max === 480 &&
            afterUp?.stored === 296 &&
            Math.abs((reloaded.height ?? 0) - 296) <= 1 &&
            reloaded.stored === 296 &&
            afterReset?.stored === 280 &&
            hasBottomBody &&
            into.ok &&
            dKids.includes(ID.c1),
          detail: J({ first, afterUp, reloaded, afterReset, hasBottomBody, into, dKids }),
        }),
      );
    },
  );
}

await parityB();

await browser.close();
consoleCheck(R, log);
R.finish();
