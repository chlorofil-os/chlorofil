/**
 * Navigation panel resize (plan decision 206; spec 05-shell §2.3), in both shells: the React host
 * page (`/`) and the Web Components host page (test/e2e/fixtures/host/elements.html). P1 the docked
 * panel (`classic`, ≥ 1024px) is 288px at first, its right-edge handle a vertical `separator`
 * "Resize navigation panel" valued 288 within 240–480; P2 →/←, Shift, Home and End through
 * `ui.panel.setWidth`, stored as `ui.panelWidth`, no history entry; P3 a pointer drag previews
 * live (the stage reflows, nothing stored yet), stores once on release, kept after a reload; P4 a
 * double click back to 288px, the tool refuses a width outside the range; P5 the overlay panel
 * (`cards` at 900px, below the 1024px dock, decision 223) takes the stored width, and below 640px
 * (the sheet) the handle is gone. Runs on the dev server (BASE_URL).
 * Usage: npm run test:e2e -- panel-resize-criteria   (env: ONLY=P1,P2,...,
 * E2E_SHELL=<host name of test/e2e/hosts.mjs>, DEBUG=1)
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  sleep,
  untilWith,
  registryCall,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";

const R = createReporter("panel-resize-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const HANDLE = "[data-panel-resize]";
const SHELLS = shellHosts();

const log = [];
const browser = await launch();

/** In-page lookups across open shadow roots (`window.__pr`), and the shell's registry. */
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
  const one = (sel) => {
    for (const root of roots()) {
      const hit = root.querySelector(sel);
      if (hit) return hit;
    }
    return null;
  };
  const registry = () =>
    document.querySelector("chlorofil-workspace")?.commands ?? window.__chlorofil?.registry;
  window.__pr = { one, registry };
};

const until = untilWith({ timeout: 5000, swallow: false });

/** Waits for the stage and the shell's registry. */
async function ready(page) {
  await page.locator("main[data-chlorofil-card]").waitFor({ state: "visible", timeout: 15000 });
  await page.waitForFunction(() => !!window.__pr?.registry(), null, { timeout: 15000 });
  await frames(page, 4);
}

/** A fresh context (empty storage) on `shell`'s host page at `viewport`. */
async function fresh(shell, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport });
  await context.addInitScript(HELPERS);
  const page = await context.newPage();
  captureConsole(page, log, `[${shell.id}] `);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(new URL(shell.path, BASE_URL).href, { waitUntil: "load" });
  await ready(page);
  return { context, page };
}

const call = registryCall({ registry: "window.__pr.registry()", key: "s" });

/** Layout `classic` (the panel docked at ≥ 1024px), settled. */
async function classic(page) {
  await call(page, "ui.layout.set", { layout: "classic" });
  await page.locator(`#chlorofil-nav-panel[data-panel-mode="docked"]`).waitFor({ timeout: 5000 });
  await frames(page, 4);
}

/** The stored workspace's `ui.panelWidth`; null while unset. */
const storedWidth = (page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem("chlorofil:workspace");
    return raw === null ? null : (JSON.parse(raw).ui.panelWidth ?? null);
  });
/** Waits until the stored width is `want`; returns what is stored then. */
const storedAs = async (page, want) => {
  await until(async () => (await storedWidth(page)) === want, 4000);
  return storedWidth(page);
};
/** The panel's rendered width, its mode, its handle's ARIA and the stage's left edge. */
const panelFrame = (page) =>
  page.evaluate(() => {
    const panel = window.__pr.one("#chlorofil-nav-panel");
    const handle = panel?.querySelector("[data-panel-resize]");
    const main = window.__pr.one("main[data-chlorofil-card]");
    const r = panel?.getBoundingClientRect();
    const shown = handle ? getComputedStyle(handle).display !== "none" : false;
    return {
      mode: panel?.getAttribute("data-panel-mode") ?? null,
      width: r && !panel.hidden ? Math.round(r.width) : null,
      stageLeft: main ? Math.round(main.getBoundingClientRect().left) : null,
      handle: shown,
      role: handle?.getAttribute("role") ?? null,
      label: handle?.getAttribute("aria-label") ?? null,
      orientation: handle?.getAttribute("aria-orientation") ?? null,
      now: handle ? Number(handle.getAttribute("aria-valuenow")) : null,
      min: handle ? Number(handle.getAttribute("aria-valuemin")) : null,
      max: handle ? Number(handle.getAttribute("aria-valuemax")) : null,
    };
  });
const near = (a, b) => typeof a === "number" && Math.abs(a - b) <= 1;

async function criterion(id, shell, body) {
  if (!want(id)) return;
  let context;
  try {
    const opened = await fresh(shell);
    context = opened.context;
    await body(opened.page, opened.context);
  } catch (e) {
    R.record(
      `${id} [${shell.id}] (threw)`,
      false,
      String(e?.stack ?? e)
        .split("\n")
        .slice(0, 3)
        .join(" | "),
    );
  } finally {
    await context?.close().catch(() => {});
  }
}

for (const shell of SHELLS) {
  const tag = `[${shell.id}]`;

  await criterion("P1", shell, async (page) => {
    await classic(page);
    const f = await panelFrame(page);
    R.record(
      `P1 ${tag} the docked panel is 288px at first, its right-edge handle a vertical separator "Resize navigation panel" valued 288 within 240–480`,
      f.mode === "docked" &&
        near(f.width, 288) &&
        f.handle &&
        f.role === "separator" &&
        f.label === "Resize navigation panel" &&
        f.orientation === "vertical" &&
        f.now === 288 &&
        f.min === 240 &&
        f.max === 480,
      J(f),
    );
  });

  await criterion("P2", shell, async (page) => {
    await classic(page);
    await page.locator(HANDLE).focus();
    const steps = {};
    const step = async (key, want) => {
      await page.keyboard.press(key);
      const stored = await storedAs(page, want);
      await frames(page, 2);
      const f = await panelFrame(page);
      return { stored, width: f.width, now: f.now };
    };
    steps.right = await step("ArrowRight", 304);
    steps.shiftRight = await step("Shift+ArrowRight", 368);
    steps.left = await step("ArrowLeft", 352);
    steps.end = await step("End", 480);
    steps.home = await step("Home", 240);
    const history = (await call(page, "workspace.history.list", {})).s?.entries ?? [];
    const ok = (s, w) => s.stored === w && near(s.width, w) && s.now === w;
    R.record(
      `P2 ${tag} → widens by 16, Shift+→ by 64, ← narrows by 16, End 480, Home 240: stored as ui.panelWidth, the panel and its value follow`,
      ok(steps.right, 304) &&
        ok(steps.shiftRight, 368) &&
        ok(steps.left, 352) &&
        ok(steps.end, 480) &&
        ok(steps.home, 240),
      J(steps),
    );
    R.record(
      `P2b ${tag} a resize is a device pref: no history entry`,
      !history.some((e) => e.tool === "ui.panel.setWidth"),
      J(history.map((e) => e.tool)),
    );
  });

  await criterion("P3", shell, async (page) => {
    await classic(page);
    const before = await panelFrame(page);
    const box = await page.locator(HANDLE).boundingBox();
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 50, y, { steps: 5 });
    await page.mouse.move(x + 100, y, { steps: 5 });
    await frames(page, 2);
    const during = { ...(await panelFrame(page)), stored: await storedWidth(page) };
    await page.mouse.up();
    const stored = await storedAs(page, 388);
    await frames(page, 2);
    const after = await panelFrame(page);
    await page.reload({ waitUntil: "load" });
    await ready(page);
    const reloaded = await panelFrame(page);
    R.record(
      `P3 ${tag} a pointer drag 100px right previews 388px live (the stage moves with it, nothing stored yet), stores 388 on release, kept after a reload`,
      near(during.width, 388) &&
        near(during.stageLeft - before.stageLeft, 100) &&
        during.stored === null &&
        stored === 388 &&
        near(after.width, 388) &&
        after.now === 388 &&
        reloaded.mode === "docked" &&
        near(reloaded.width, 388) &&
        reloaded.now === 388,
      J({ before, during, stored, after, reloaded }),
    );
  });

  await criterion("P4", shell, async (page) => {
    await classic(page);
    await call(page, "ui.panel.setWidth", { width: 420 });
    await storedAs(page, 420);
    await frames(page, 2);
    const before = (await panelFrame(page)).width;
    await page.locator(HANDLE).dblclick();
    const stored = await storedAs(page, 288);
    await frames(page, 2);
    const after = (await panelFrame(page)).width;
    const refused = await call(page, "ui.panel.setWidth", { width: 100 });
    R.record(
      `P4 ${tag} a double click on the handle goes back to 288px; ui.panel.setWidth refuses a width outside 240–480`,
      near(before, 420) && stored === 288 && near(after, 288) && refused.isError,
      J({ before, stored, after, refused: refused.text }),
    );
  });

  await criterion("P5", shell, async (page) => {
    await call(page, "ui.layout.set", { layout: "cards" });
    await call(page, "ui.panel.setWidth", { width: 400 });
    await page.setViewportSize({ width: 900, height: 800 });
    await call(page, "ui.panel.toggle", { open: true });
    await page.locator(`#chlorofil-nav-panel[data-panel-mode="overlay"]`).waitFor();
    await frames(page, 6);
    const overlay = await panelFrame(page);
    await page.setViewportSize({ width: 600, height: 800 });
    await frames(page, 6);
    const sheet = await panelFrame(page);
    R.record(
      `P5 ${tag} the overlay panel (900px) takes the stored 400px with its handle; below 640px (the sheet) no handle`,
      overlay.mode === "overlay" &&
        near(overlay.width, 400) &&
        overlay.handle &&
        sheet.width !== null &&
        sheet.width <= 600 - 48 &&
        !sheet.handle,
      J({ overlay, sheet }),
    );
  });
}

consoleCheck(R, log);
await browser.close();
R.finish();
