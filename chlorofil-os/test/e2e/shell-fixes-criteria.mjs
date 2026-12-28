/**
 * Shell and UI checks (plan decisions 118, 119): the zoom's size-change animation
 * (spec 02-card-types §1, DS §1.7), the drag-preview styling and the `chrome.dragOpacity` /
 * `dragSourceOpacity` options in both shells (spec 03-views §4, DS §3.3, decision 191), the icon
 * caption (name only, decision 181; DS §2.4.1), a type's icon view and the refused `ctx.addChild`
 * line (dev probe, spec 02-card-types §1.1, DS §3.9), single-key shortcuts off (spec 05-shell §6.2,
 * WCAG 2.1.4), worded key caps, the workspace menu's refusal reasons (spec 05-shell §1.2), Open /
 * Zoom out refused `notResizable` (spec 05-shell §4.8), the worded confirmation dialog (spec
 * 07-commands §4), malformed hashes (spec 05-shell §2.5) and the rename in place (spec 05-shell
 * §4.3). Dev server (the probe is dev-only).
 * The shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and `wc`; U2c and U2d run
 * on `wc`, U9 on every shell but `wc` (its rename while editing is web-components-parity-b V7: the
 * rename replaces the draft), U10 on every shell, the other checks on each shell but `wc`.
 * Usage: npm run test:e2e -- shell-fixes-criteria   (env: ONLY=U1,U2,..., DEBUG=1,
 * E2E_SHELL=<host>[,<host>…])
 */
import {
  cardHash,
  consoleCheck,
  DEVICE_KEY,
  createReporter,
  frames,
  launch,
  openStage,
  reloadStage,
  V3_KEY,
  waitStage,
  J,
  registryCall,
} from "./lib.mjs";
import { host, shellHosts } from "./hosts.mjs";

const R = createReporter("shell-fixes-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
/** The shells of this run: E2E_SHELL, else `react` and `wc` (test/e2e/hosts.mjs). */
const SHELLS = shellHosts();
/** The shells other than `wc`: the U checks run on each (`window.__chlorofil`). */
const NATIVE = SHELLS.filter(({ id }) => id !== "wc");
const log = [];
const browser = await launch();
const ID = {
  a: "a0000000-0000-4000-8000-000000000001",
  b: "a0000000-0000-4000-8000-000000000002",
  probe: "a0000000-0000-4000-8000-000000000003",
  still: "a0000000-0000-4000-8000-000000000004",
  c: "a0000000-0000-4000-8000-000000000005",
};

/** A stored card. */
const node = (id, title, children = [], fields = {}) => ({
  id,
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children,
  ...fields,
});

/**
 * Root: 1 A (holding 1.1 B and 1.2 a probe, both icons on A's tile), 2 Still (`canResize` off,
 * holding 2.1 C), all from storage.
 */
const SEED = J({
  tree: node(
    "root",
    "Workspace",
    [
      node(ID.a, "A", [
        node(ID.b, "B"),
        node(ID.probe, "Probe", [], { type: "dev-probe", data: { count: 0 } }),
      ]),
      node(ID.still, "Still", [node(ID.c, "C")], { capabilities: { canResize: false } }),
    ],
    { capabilities: { canDelete: false, canResize: false, canMove: false } },
  ),
  ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
});

const tileSel = (id) => `main article[data-chlorofil-card="${id}"]`;
const iconSel = (id) => `main button[data-chlorofil-card="${id}"]`;
const BODY = "main div.bg-chlorofil-desktop";

/** Runs check `id` in a fresh stage context on each shell of `NATIVE`. */
async function block(id, opts, body) {
  if (!want(id)) return;
  for (const { path } of NATIVE) {
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: SEED },
        consoleLog: log,
        ...(path ? { hash: path } : {}),
        ...opts,
      });
      await c.page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
      await body(c);
    } catch (e) {
      R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

const call = registryCall({ key: null, code: true, argsDefault: false });

/** The stage body's running animation name and its classes. */
const bodyMotion = (page) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return { name: el ? getComputedStyle(el).animationName : null, cls: el?.className ?? "" };
  }, BODY);

const toastTexts = (page, level) =>
  page.locator(`[data-chlorofil-toast][data-level="${level}"] p`).allInnerTexts();
/** The shortcuts card's full view on the stage (decision 204: no sheet dialog). */
const sheet = (page) => page.locator("main:has([data-shortcuts-list])");
/**
 * Keyboard focus on no editable target (as small-gaps-criteria E4): blurs the focused element
 * rather than clicking the page's corner, where the resting mouse would open the panel's hover peek
 * over the stage (spec 05-shell §2: pointer ≤ 8px from the left edge for 300ms).
 */
const blank = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    el?.blur?.();
  });

await block("U1", {}, async ({ page }) => {
  await page.evaluate(() => {
    delete Document.prototype.startViewTransition;
    delete Element.prototype.startViewTransition;
  });
  const first = await bodyMotion(page);
  await page.locator(`${tileSel(ID.a)} button[aria-label="Open"]`).click();
  await waitStage(page, ID.a);
  const zoomIn = await bodyMotion(page);
  await page.keyboard.press("Escape");
  await waitStage(page, "root");
  const zoomOut = await bodyMotion(page);
  R.record(
    "U1a zoom (spec 02-card-types §1 Motion) without view transitions (the keyframe fallback, decision 184): no animation on the first render; Open plays chlorofil-zoom-in, Zoom out chlorofil-zoom-out, on a fresh body element",
    first.name === "none" &&
      zoomIn.name === "chlorofil-zoom-in" &&
      zoomOut.name === "chlorofil-zoom-out",
    J({ first, zoomIn, zoomOut }),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(`${tileSel(ID.a)} button[aria-label="Open"]`).click();
  await waitStage(page, ID.a);
  const reduced = await bodyMotion(page);
  await page.waitForTimeout(400);
  const transform = await page.evaluate(
    (sel) => getComputedStyle(document.querySelector(sel)).transform,
    BODY,
  );
  R.record(
    "U1b prefers-reduced-motion: the zoom is a cross-fade (chlorofil-fade-in), no scale; no transform left on the body once it ends",
    reduced.name === "chlorofil-fade-in" && transform === "none",
    J({ reduced, transform }),
  );
});

/**
 * In-page: dragstart on card `id`'s draggable tile (searched through open shadow roots), the
 * snapshot styling read at once (the tile's own and its children's opacity, its fill, border and
 * shadow, the inherited `--chlorofil-drag-opacity`), then three frames later the source's opacity
 * and `data-dragging`; dragend.
 */
const dragOpacityProbe = (page, id) =>
  page.evaluate(async (id) => {
    const roots = [document];
    for (let i = 0; i < roots.length; i++) {
      for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
    }
    const tile = roots
      .flatMap((r) => [...r.querySelectorAll(`article[data-chlorofil-card="${id}"]`)])
      .find((a) => a.draggable);
    if (!tile) return { error: "no draggable tile" };
    tile.dispatchEvent(
      new DragEvent("dragstart", {
        bubbles: true,
        cancelable: true,
        composed: true,
        dataTransfer: new DataTransfer(),
      }),
    );
    const style = getComputedStyle(tile);
    const snap = {
      cls: tile.className,
      own: style.opacity,
      children: [...tile.children].map((c) => getComputedStyle(c).opacity),
      bg: style.backgroundColor,
      border: style.borderTopColor,
      shadow: style.boxShadow,
      prop: style.getPropertyValue("--chlorofil-drag-opacity").trim(),
    };
    for (let i = 0; i < 3; i++) await new Promise((f) => requestAnimationFrame(f));
    const later = {
      cls: tile.className,
      opacity: getComputedStyle(tile).opacity,
      dragging: tile.getAttribute("data-dragging"),
    };
    tile.dispatchEvent(new DragEvent("dragend", { bubbles: true, composed: true }));
    return { snap, later };
  }, id);

/** A computed colour's alpha (1 when it has none). */
const alphaOf = (color) => {
  const m = /[,/]\s*([\d.]+)\)$/.exec(color ?? "");
  return m && /rgba|\//.test(color) ? Number(m[1]) : 1;
};

/**
 * Drag-preview opacity `o` on children, fill and border, own opacity 1, then the source at `src`.
 */
const opacityOk = (r, o, src) =>
  !r.error &&
  r.snap.own === "1" &&
  r.snap.children.length > 0 &&
  r.snap.children.every((c) => Math.abs(Number(c) - o) < 0.01) &&
  Math.abs(alphaOf(r.snap.bg) - o) < 0.01 &&
  Math.abs(alphaOf(r.snap.border) - o) < 0.01 &&
  /10px 15px -3px/.test(r.snap.shadow) &&
  !/!shadow-lg/.test(r.later.cls) &&
  r.later.dragging === "true" &&
  Math.abs(Number(r.later.opacity) - src) < 0.01;

await block("U2", {}, async ({ page }) => {
  const r = await dragOpacityProbe(page, ID.a);
  R.record(
    "U2 dragstart on a thumbnail (spec 03-views §4, DS §3.3, decision 191): for the snapshot the tile's children, border and fill carry the default drag opacity 0.7 (not the tile's own opacity, which Chromium's drag image leaves out) with the drag-preview shadow; a frame later the preview classes are gone and the source fades to 0.3 (data-dragging)",
    opacityOk(r, 0.7, 0.3) && r.snap.prop === "",
    J(r),
  );
});

/**
 * Serves the host entry `pattern` mounting with `chrome`: the React host's mount call or another
 * host's `chromeAsked()` rewritten. An entry with neither is served as a module that throws.
 */
const routeChrome = (pattern, chrome) => async (context) => {
  await context.route(pattern, async (route) => {
    const resp = await route.fetch();
    const text = await resp.text();
    const body = text
      .replace("const chrome = chromeAsked();", `const chrome = ${J(chrome)};`)
      .replace(
        "mountChlorofil(container, options)",
        `mountChlorofil(container, { ...options, chrome: ${J(chrome)} })`,
      );
    const missed = `throw new Error("routeChrome: no mount text to rewrite");`;
    await route.fulfill({ response: resp, body: body === text ? missed : body });
  });
};
/** The module URL pattern of shell `name`'s mount entry (test/e2e/hosts.mjs). */
const entryOf = (name) =>
  new RegExp(`/${host(name).entry.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\?.*)?$`);

/**
 * A drag-opacity block on the Web Components shell (`wc`) or on each shell of `NATIVE`, `chrome`
 * passed to the mount by a rewrite of the host's mount entry.
 */
async function opacityBlock(id, { wc = false, chrome } = {}, body) {
  if (!want(id)) return;
  for (const shell of SHELLS.filter((h) => (h.id === "wc") === wc)) {
    await opacityRun(id, shell, chrome, body);
  }
}

/** One run of `opacityBlock` on `shell` (`{ id, path }`). */
async function opacityRun(id, shell, chrome, body) {
  let c;
  try {
    c = await openStage(browser, {
      seeds: { [V3_KEY]: SEED },
      consoleLog: log,
      ...(shell.path ? { hash: shell.path } : {}),
      ...(chrome ? { setup: routeChrome(entryOf(shell.id), chrome) } : {}),
    });
    await c.page.waitForFunction(
      (id) => {
        const roots = [document];
        for (let i = 0; i < roots.length; i++) {
          for (const el of roots[i].querySelectorAll("*"))
            if (el.shadowRoot) roots.push(el.shadowRoot);
        }
        return roots.some((r) =>
          r.querySelector(`article[data-chlorofil-card="${id}"][draggable="true"]`),
        );
      },
      ID.a,
      { timeout: 15000 },
    );
    await frames(c.page, 3);
    await body(c);
  } catch (e) {
    R.record(`${id} setup/flow`, false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

await opacityBlock(
  "U2b",
  { chrome: { dragOpacity: 0.5, dragSourceOpacity: 0.15 } },
  async ({ page }) => {
    const r = await dragOpacityProbe(page, ID.a);
    R.record(
      "U2b React shell, chrome { dragOpacity: 0.5, dragSourceOpacity: 0.15 } (decision 191): the root carries --chlorofil-drag-opacity 0.5; the snapshot styling is 0.5, the source fades to 0.15",
      opacityOk(r, 0.5, 0.15) && r.snap.prop === "0.5",
      J(r),
    );
  },
);

await opacityBlock("U2c", { wc: true }, async ({ page }) => {
  const r = await dragOpacityProbe(page, ID.a);
  R.record(
    "U2c Web Components shell, default chrome (decision 191): snapshot styling 0.7 on children, border and fill, own opacity 1; the source fades to 0.3",
    opacityOk(r, 0.7, 0.3) && r.snap.prop === "",
    J(r),
  );
});

await opacityBlock(
  "U2d",
  { wc: true, chrome: { dragOpacity: 0.45, dragSourceOpacity: 2 } },
  async ({ page }) => {
    const r = await dragOpacityProbe(page, ID.a);
    R.record(
      "U2d Web Components shell, chrome { dragOpacity: 0.45, dragSourceOpacity: 2 } (decision 191): snapshot styling 0.45; dragSourceOpacity clamped to 1, so the source stays opaque",
      opacityOk(r, 0.45, 1) && r.snap.prop === "0.45",
      J(r),
    );
  },
);

await block("U3", {}, async ({ page }) => {
  const caption = await page.evaluate((sel) => {
    const button = document.querySelector(sel);
    const clamp = button?.querySelector('[data-size="icon"] [class*="line-clamp"]');
    if (!clamp) return null;
    return {
      text: clamp.textContent,
      children: clamp.childElementCount,
      tooltip: clamp.parentElement?.getAttribute("title") ?? null,
      label: button.getAttribute("aria-label"),
    };
  }, iconSel(ID.b));
  R.record(
    "U3 icon caption (DS §2.4.1, decision 181): the name only, no NumberBadge; the number stays in the accessible name and the caption's tooltip",
    caption?.text === "B" &&
      caption.children === 0 &&
      caption.tooltip === "1.1 B" &&
      /^Open 1\.1 B/.test(caption.label ?? ""),
    J(caption),
  );

  const icon = await page.evaluate((sel) => {
    const button = document.querySelector(sel);
    const containers = button?.querySelectorAll('[data-size="icon"]') ?? [];
    return {
      containers: containers.length,
      probe: button?.querySelector('[data-size="icon"] [data-probe="icon"]')?.textContent ?? null,
      label: button?.getAttribute("aria-label"),
    };
  }, iconSel(ID.probe));
  R.record(
    "U3b a type's icon view (spec 02-card-types §1.1): the probe's views.icon is mounted in its icon tile (one data-size=icon container), showing number and title; the tile's Open label stays",
    icon.containers === 1 && icon.probe === "1.2 Probe" && icon.label === "Open 1.2 Probe",
    J(icon),
  );

  await call(page, "workspace.nav.focus", { cardId: ID.probe });
  await waitStage(page, ID.probe);
  const strip = page.locator("main [data-recommended-actions]");
  await strip.getByRole("button", { name: "Add a note inside", exact: true }).click();
  const line = strip.locator("p[aria-live]");
  await page.waitForFunction(
    (sel) => !!document.querySelector(sel)?.textContent,
    "main [data-recommended-actions] p[aria-live]",
    { timeout: 2000 },
  );
  const text = await line.innerText();
  await frames(page, 2);
  const kids = await page.evaluate(
    async (id) =>
      (await window.__chlorofil.registry.callTool("workspace.card.list", { parentId: id }, "ui"))
        .structuredContent?.cards?.length ?? null,
    ID.probe,
  );
  R.record(
    'U3c a refused ctx.addChild from a recommended action (DS §3.9): the refusal "Probe cards cannot hold cards" shows in the polite line under the buttons; nothing is added',
    text.includes("Probe cards cannot hold cards") && kids === 0,
    J({ text, kids }),
  );
});

await block("U4", {}, async ({ page }) => {
  await blank(page);
  await page.keyboard.press("Shift+?");
  await sheet(page).waitFor({ timeout: 2000 });
  const box = sheet(page).getByRole("checkbox", { name: "Single-key shortcuts (?)" });
  const checked = await box.isChecked();
  const caps = await sheet(page).locator("kbd").allInnerTexts();
  await box.uncheck();
  const stored = await page
    .waitForFunction(
      (k) => JSON.parse(localStorage.getItem(k) ?? "{}").singleKeys === false,
      DEVICE_KEY,
      { timeout: 3000 },
    )
    .then(
      () => false,
      () => null,
    );
  await blank(page);
  await page.keyboard.press("Escape");
  await sheet(page).waitFor({ state: "detached", timeout: 2000 });
  await blank(page);
  await page.keyboard.press("Shift+?");
  await page.waitForTimeout(300);
  const offOpens = (await sheet(page).count()) > 0;
  await reloadStage(page);
  await blank(page);
  await page.keyboard.press("Shift+?");
  await page.waitForTimeout(300);
  const offAfterReload = (await sheet(page).count()) > 0;
  await page.keyboard.press("Control+/");
  await sheet(page).waitFor({ timeout: 2000 });
  const stillUnchecked = !(await sheet(page)
    .getByRole("checkbox", { name: "Single-key shortcuts (?)" })
    .isChecked());
  R.record(
    "U4 single-key shortcuts (spec 05-shell §6.2, WCAG 2.1.4, decision 204): ? focuses the shortcuts card (its checkbox on); unchecking stores singleKeys false (a device pref, decision 250); after zooming out ? does nothing, also after a reload; Ctrl+/ still focuses the card, the checkbox off",
    checked && stored === false && !offOpens && !offAfterReload && stillUnchecked,
    J({ checked, stored, offOpens, offAfterReload, stillUnchecked }),
  );
  R.record(
    'U4b key caps from strings.keyNames (spec 05-shell §5): "Esc", "Ctrl+K", "Alt+↑", "Shift+F10", and "Enter / Space" as the adjacent caps "Enter", "Space" (the shortcuts card shows one cap per chord, decision 204)',
    ["Esc", "Ctrl+K", "Alt+↑", "Shift+F10"].every((k) => caps.includes(k)) &&
      caps.some((k, i) => k === "Enter" && caps[i + 1] === "Space"),
    J(caps),
  );
});

await block("U5", {}, async ({ page }) => {
  await page.evaluate(() => {
    const registry = window.__chlorofil.registry;
    const check = registry.checkCall.bind(registry);
    registry.checkCall = (tool, args, caller) =>
      tool === "workspace.export"
        ? { kind: "refusal", code: "refused", reason: "Exports are off here", params: {} }
        : check(tool, args, caller);
  });
  await page.locator("[data-workspace-menu-button]").first().click();
  const item = page.getByRole("menuitem", { name: "Export", exact: true });
  await item.waitFor({ timeout: 2000 });
  const got = {
    disabled: await item.getAttribute("aria-disabled"),
    title: await item.getAttribute("title"),
    description: await item.getAttribute("aria-description"),
    other: await page.getByRole("menuitem", { name: "Import…", exact: true }).getAttribute("title"),
  };
  R.record(
    "U5 workspace menu (spec 05-shell §1.2): a refused item is aria-disabled with its refusal as title and aria-description; an allowed one has none",
    got.disabled === "true" &&
      got.title === "Exports are off here" &&
      got.description === "Exports are off here" &&
      got.other === null,
    J(got),
  );
});

await block("U6", {}, async ({ page }) => {
  const tile = page.locator(tileSel(ID.still));
  const open = tile.getByRole("button", { name: "Open", exact: true });
  const why = {
    disabled: await open.getAttribute("aria-disabled"),
    title: await open.getAttribute("data-chlorofil-tip"),
  };
  const refused = await call(page, "workspace.nav.focus", { cardId: ID.still, open: true });
  const plain = await call(page, "workspace.nav.focus", { cardId: ID.still });
  await waitStage(page, ID.still);
  const out = await call(page, "workspace.nav.zoomOut", {});
  const atRoot = await call(page, "workspace.nav.focus", { cardId: "root" });
  await waitStage(page, "root");
  const top = await call(page, "workspace.nav.zoomOut", {});
  R.record(
    'U6 canResize off (spec 05-shell §4.8): the tile\'s Open is disabled with "This card cannot be opened"; workspace.nav.focus with open is refused notResizable, without open it focuses the card; Zoom out from it is refused notResizable; at root atTop',
    why.disabled === "true" &&
      why.title === "Open: This card cannot be opened" &&
      refused.isError &&
      refused.code === "notResizable" &&
      !plain.isError &&
      out.isError &&
      out.code === "notResizable" &&
      !atRoot.isError &&
      top.code === "atTop",
    J({ why, refused, plain, out, top }),
  );
});

await block("U7", {}, async ({ page }) => {
  void page.evaluate(
    (id) =>
      window.__chlorofil.registry.callTool(
        "workspace.card.rename",
        { cardId: id, title: "A2" },
        "external",
      ),
    ID.a,
  );
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ timeout: 2000 });
  const text = await dialog.innerText();
  const allow = await dialog.getByRole("button", { name: "Allow", exact: true }).count();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  R.record(
    'U7 registry confirmation (spec 07-commands §4) worded by ShellStrings: title "Allow “…”?", "An external agent wants to run … on 1 A.", Details, Allow / Cancel',
    /Allow “.+”\?/.test(text) &&
      /An external agent wants to run .+ on 1 A\./.test(text) &&
      /Details/.test(text) &&
      allow === 1,
    J({ text, allow }),
  );
});

await block("U8", {}, async ({ page }) => {
  const results = [];
  for (const hash of ["#/c/", "#/c/%E0%A4", `#/c/${ID.a}/x`, "#/nowhere"]) {
    await call(page, "workspace.nav.focus", { cardId: ID.a });
    await waitStage(page, ID.a);
    await page.evaluate(() => {
      for (const id of [...document.querySelectorAll("[data-chlorofil-toast]")].map((t) =>
        t.getAttribute("data-chlorofil-toast"),
      ))
        void window.__chlorofil.registry.callTool("ui.notify.dismiss", { id }, "ui");
    });
    await page.evaluate((h) => {
      location.hash = h;
    }, hash);
    const stage = await waitStage(page, "root");
    await frames(page, 2);
    const url = await page.evaluate(() => location.hash);
    const warned = (await toastTexts(page, "warning")).includes("Card not found");
    results.push({ hash, stage, url, warned });
  }
  R.record(
    'U8 malformed hashes (spec 05-shell §2.5): #/c/, a bad percent-escape, extra segments, an unknown path → root, URL #/w/<ws>, a warning toast "Card not found"',
    results.every((r) => r.stage === "root" && r.url === cardHash("root") && r.warned),
    J(results),
  );
});

/** `call` on any host's registry: `window.__chlorofil`, else the `wc` element's. */
const callAny = registryCall({
  registry:
    "window.__chlorofil?.registry ?? document.querySelector('chlorofil-workspace')?.commands",
});

/**
 * Runs check `id` in a fresh stage context on every shell of the run, `wc` too, but the shells
 * `except` names.
 */
async function everywhere(id, body, except = []) {
  if (!want(id)) return;
  for (const shell of SHELLS.filter((s) => !except.includes(s.id))) {
    let c;
    try {
      c = await openStage(browser, {
        seeds: { [V3_KEY]: SEED },
        consoleLog: log,
        ...(shell.path ? { hash: shell.path } : {}),
      });
      await c.page.locator(tileSel(ID.a)).waitFor({ state: "visible", timeout: 15000 });
      await body(c.page, shell.id);
    } catch (e) {
      R.record(`${id} setup/flow (${shell.id})`, false, `threw: ${String(e?.message ?? e)}`);
    } finally {
      await c?.context.close().catch(() => {});
    }
  }
}

/** Card `id`'s stored title, read through the registry. */
const titleOf = async (page, id) =>
  (await callAny(page, "workspace.card.get", { cardId: id })).data?.meta?.title ?? null;
/** Puts tile `id`'s title in edit mode; resolves to its input. */
async function editTitle(page, id) {
  await page.locator(`${tileSel(id)} [data-tile-title] button`).click();
  const input = page.locator(`${tileSel(id)} [data-tile-title] input`);
  await input.waitFor({ timeout: 3000 });
  return input;
}

await everywhere(
  "U9",
  async (page, shell) => {
    const typed = await editTitle(page, ID.a);
    await typed.fill("My draft");
    await callAny(page, "workspace.card.rename", { cardId: ID.a, title: "Elsewhere" });
    await frames(page, 4);
    const draft = await typed.inputValue();
    await typed.press("Enter");
    await frames(page, 4);
    const committed = await titleOf(page, ID.a);
    const untouched = await editTitle(page, ID.still);
    await callAny(page, "workspace.card.rename", { cardId: ID.still, title: "Renamed there" });
    await frames(page, 4);
    await untouched.press("Enter");
    await frames(page, 4);
    const kept = await titleOf(page, ID.still);
    R.record(
      `U9 a rename from elsewhere while a title is edited (spec 05-shell §4.3): the typed draft stays and Enter commits it; an edit with nothing typed does not put the old title back (${shell})`,
      draft === "My draft" && committed === "My draft" && kept === "Renamed there",
      J({ draft, committed, kept }),
    );
  },
  ["wc"],
);

await everywhere("U10", async (page, shell) => {
  const input = await editTitle(page, ID.a);
  await input.fill("Composed");
  const consumed = await input.evaluate((el) =>
    ["Enter", "Escape"].map((key) => {
      const init = { key, isComposing: true, bubbles: true, cancelable: true, composed: true };
      return !el.dispatchEvent(new KeyboardEvent("keydown", init));
    }),
  );
  await frames(page, 4);
  const editing = await input.count();
  const draft = editing ? await input.inputValue() : null;
  const stored = await titleOf(page, ID.a);
  if (editing) await input.press("Enter");
  await frames(page, 4);
  const committed = await titleOf(page, ID.a);
  R.record(
    `U10 Enter and Escape while an IME composes in a title's input belong to the IME (spec 05-shell §2.4, §4.3): the edit stays open with its draft; Enter after it commits (${shell})`,
    !consumed.includes(true) &&
      editing === 1 &&
      draft === "Composed" &&
      stored === "A" &&
      committed === "Composed",
    J({ consumed, editing, draft, stored, committed }),
  );
});

consoleCheck(
  R,
  log.filter((l) => !/Download the React DevTools/.test(l.text)),
);
await browser.close();
R.finish();
