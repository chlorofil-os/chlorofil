/**
 * View UI provisions (plan decision 195): `ctx.confirm`, `ctx.pick`, page holds and themed
 * tooltips (spec 03-views §1.7, 05-shell §1.5, §6.4), in both shells: the React shell on `/` and
 * `<chlorofil-workspace>` on test/e2e/fixtures/host/elements.html. The dev `probe` card's full view
 * (test/e2e/fixtures/host/probe.ts) makes the `ctx` calls from its buttons and writes the answers to
 * `[data-probe="prompt-result"]`. IDs: V<n>.<shell>, shell `app` (React) or the host name; the
 * shells are `shellHosts()` (test/e2e/hosts.mjs): E2E_SHELL, else `react` and `wc`.
 * V1 confirm resolves true / false; V2 pick returns the chosen value / null on Escape; V3 a hold
 * (view and mount) shows the indicator and cancels `beforeunload`, release and unmount remove
 * both; V4 a `data-chlorofil-tip` element in the card view and a shell icon button show the
 * themed tooltip on hover and keyboard focus.
 * Usage: npm run test:e2e -- view-ui-criteria   (env: ONLY=V1,V2,V3,V4, DEBUG=1, E2E_SHELL=<host>[,<host>…])
 */
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  untilWith,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";

const R = createReporter("view-ui-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
/**
 * The shells of `shellHosts()` (E2E_SHELL, else `react` and `wc`) by check-id name (`react` is
 * `app`): host page path, the registry expression and the mount's `hold(reason)` owner (the
 * element on `wc`, `window.__chlorofil.mount` elsewhere).
 */
const SHELLS = Object.fromEntries(
  shellHosts().map(({ id, path }) => [
    id === "react" ? "app" : id,
    id === "wc"
      ? {
          path,
          registry: 'document.querySelector("chlorofil-workspace").commands',
          mount: 'document.querySelector("chlorofil-workspace")',
        }
      : { path, registry: "window.__chlorofil.registry", mount: "window.__chlorofil.mount" },
  ]),
);

const log = [];
const browser = await launch();

const until = untilWith({ timeout: 3000, step: 25, swallow: false });

/** A fresh context on `shell`'s page with empty storage and the probe on the stage. */
async function open(shell) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript(() => {
    if (window.name === "__viewui_cleared__") return;
    localStorage.clear();
    window.name = "__viewui_cleared__";
  });
  const page = await context.newPage();
  captureConsole(page, log, `[${shell}] `);
  await page.goto(new URL(SHELLS[shell].path, BASE_URL).href, { waitUntil: "load" });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await page.waitForFunction(
    (w) => {
      try {
        return !!(0, eval)(w);
      } catch {
        return false;
      }
    },
    SHELLS[shell].registry,
    { timeout: 15000 },
  );
  const id = await page.evaluate(async (w) => {
    const registry = (0, eval)(w);
    const made = await registry.callTool(
      "workspace.card.create",
      { parentId: "root", type: "dev-probe", title: "Probe" },
      "ui",
    );
    const cardId = made.structuredContent.id;
    await registry.callTool("workspace.nav.focus", { cardId }, "ui");
    return cardId;
  }, SHELLS[shell].registry);
  await page.locator(`main[data-chlorofil-card="${id}"]`).waitFor({ timeout: 5000 });
  await probe(page, "confirm").waitFor({ timeout: 5000 });
  await frames(page, 2);
  return { context, page, id };
}

async function block(id, shell, body) {
  if (!want(id)) return;
  let c;
  try {
    c = await open(shell);
    await body(c);
  } catch (e) {
    R.record(
      `${id}.${shell} setup/flow`,
      false,
      `threw: ${String(e?.message ?? e).split("\n")[0]}`,
    );
    if (process.env.DEBUG) console.log(e);
  } finally {
    await c?.context.close().catch(() => {});
  }
}

const probe = (page, name) => page.locator(`[data-probe="${name}"]`).first();
const result = (page) => probe(page, "prompt-result").textContent();

/** `result` once it is not pending (or the last value after `timeout`). */
const settled = (page, timeout = 3000) =>
  until(async () => {
    const text = await result(page);
    return text && !text.includes("pending") ? text : null;
  }, timeout).then((text) => text ?? result(page));

/** The focused element through open shadow roots: its text, role and checked state. */
const focused = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el
      ? {
          text: el.textContent?.trim() ?? "",
          role: el.getAttribute("role"),
          checked: el.getAttribute("aria-checked"),
        }
      : null;
  });

/** Whether a synthetic, cancelable `beforeunload` on window is cancelled by the page. */
const unloadCancelled = (page) =>
  page.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

const holdBanner = (page) => page.locator("[data-page-hold]").first();
const bannerText = async (page) =>
  (await holdBanner(page)
    .isVisible()
    .catch(() => false))
    ? await holdBanner(page).textContent()
    : "";

const tooltip = (page) => page.locator('[role="tooltip"]').first();

/** The open tooltip's text, whether it is in the top layer, and its classes. */
const tipState = (page) =>
  tooltip(page)
    .evaluate((el) => ({
      text: el.textContent,
      open: el.matches(":popover-open"),
      themed: el.className.includes("bg-popover"),
    }))
    .catch(() => null);

for (const shell of Object.keys(SHELLS)) {
  await block("V1", shell, async ({ page }) => {
    await probe(page, "confirm").click();
    const dialog = page.getByRole("dialog", { name: "Reset the probe?" });
    await dialog.waitFor({ timeout: 3000 });
    const first = await focused(page);
    const destructive = await dialog
      .getByRole("button", { name: "Reset", exact: true })
      .evaluate((el) => el.className.includes("bg-destructive"));
    await page.keyboard.press("Escape");
    const escaped = await settled(page);
    const goneAfterEscape = await dialog.isHidden();
    await probe(page, "confirm").click();
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
    const cancelled = await settled(page);
    await probe(page, "confirm").click();
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Reset", exact: true }).click();
    const confirmed = await settled(page);
    await R.check(
      `V1.${shell} ctx.confirm: the shell's dialog (Cancel focused, destructive Reset); Escape and Cancel resolve false, Reset true`,
      () => ({
        ok:
          first?.text === "Cancel" &&
          destructive &&
          escaped === "confirm: false" &&
          goneAfterEscape &&
          cancelled === "confirm: false" &&
          confirmed === "confirm: true",
        detail: J({ first, destructive, escaped, goneAfterEscape, cancelled, confirmed }),
      }),
    );
  });

  await block("V2", shell, async ({ page }) => {
    await probe(page, "pick").click();
    const menu = page.getByRole("menu", { name: "Probe size" });
    await menu.waitFor({ timeout: 3000 });
    const start = await focused(page);
    const items = await menu.locator("[data-menu-item]").evaluateAll((els) =>
      els.map((el) => ({
        role: el.getAttribute("role"),
        label: el.getAttribute("data-label"),
        checked: el.getAttribute("aria-checked"),
        disabled: el.getAttribute("aria-disabled"),
        text: el.textContent,
      })),
    );
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const chosen = await settled(page);
    const closed = await menu.isHidden();
    await probe(page, "pick").click();
    await menu.waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");
    const escaped = await settled(page);
    const back = await focused(page);
    await probe(page, "pick").click();
    await menu.waitFor({ timeout: 3000 });
    await menu.getByRole("menuitemradio", { name: /Huge/ }).click({ force: true });
    const stillOpen = await menu.isVisible();
    await menu.getByRole("menuitemradio", { name: /Small/ }).click();
    const clicked = await settled(page);
    await R.check(
      `V2.${shell} ctx.pick: the shell's menu under the button (radio items, Medium checked and focused, its description, Huge disabled); ArrowDown + Enter → "l", Escape → null (focus back on the button), a disabled item does nothing, a click → "s"`,
      () => ({
        ok:
          start?.text?.startsWith("Medium") &&
          start.checked === "true" &&
          items.length === 4 &&
          items.every((i) => i.role === "menuitemradio") &&
          items[1].text.includes("The default") &&
          items[3].disabled === "true" &&
          chosen === 'pick: "l"' &&
          closed &&
          escaped === "pick: null" &&
          back?.text === "Pick…" &&
          stillOpen &&
          clicked === 'pick: "s"',
        detail: J({ start, items, chosen, closed, escaped, back, stillOpen, clicked }),
      }),
    );
    await probe(page, "pick-dialog").click();
    await probe(page, "pick-in-dialog").click();
    await menu.waitFor({ timeout: 3000 });
    const inModal = await menu.evaluate((el) => !!el.closest("dialog") && !el.closest("[inert]"));
    const startInModal = await focused(page);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    const chosenInModal = await settled(page);
    await probe(page, "pick-in-dialog").click();
    await menu.waitFor({ timeout: 3000 });
    await menu.getByRole("menuitemradio", { name: /Small/ }).click();
    const clickedInModal = await settled(page);
    await R.check(
      `V2.${shell}.modal ctx.pick from inside a modal <dialog> (the Settings dialog's views): the menu joins the dialog, so it takes focus, keys and clicks`,
      () => ({
        ok:
          inModal &&
          startInModal?.text?.startsWith("Medium") &&
          chosenInModal === 'pick: "l"' &&
          clickedInModal === 'pick: "s"',
        detail: J({ inModal, startInModal, chosenInModal, clickedInModal }),
      }),
    );
  });

  await block("V3", shell, async ({ page }) => {
    const before = { banner: await bannerText(page), unload: await unloadCancelled(page) };
    await probe(page, "hold").click();
    await holdBanner(page).waitFor({ timeout: 3000 });
    const held = {
      banner: await bannerText(page),
      role: await holdBanner(page).getAttribute("role"),
      underBar: await holdBanner(page).evaluate((el) =>
        (el.assignedSlot ?? el).previousElementSibling?.matches("main > header"),
      ),
      unload: await unloadCancelled(page),
    };
    await page.evaluate((m) => {
      window.__viewuiHold = (0, eval)(m).hold("Mount upload");
    }, SHELLS[shell].mount);
    const two = await until(async () => {
      const text = await bannerText(page);
      return text.includes("+1") ? text : null;
    });
    await probe(page, "hold").click();
    const mountOnly = await until(async () => {
      const text = await bannerText(page);
      return text === "Mount upload" ? text : null;
    });
    await page.evaluate(() => window.__viewuiHold.release());
    const released = await until(async () => !(await holdBanner(page).isVisible()));
    const afterRelease = await unloadCancelled(page);
    await probe(page, "hold").click();
    await holdBanner(page).waitFor({ timeout: 3000 });
    await page.evaluate(
      ([w]) => (0, eval)(w).callTool("workspace.nav.focus", { cardId: "root" }, "ui"),
      [SHELLS[shell].registry],
    );
    const unmounted = await until(async () => !(await holdBanner(page).isVisible()));
    const afterUnmount = await unloadCancelled(page);
    await R.check(
      `V3.${shell} holds: ctx.holdPage shows its reason in the shell's status strip under the stage title bar and cancels beforeunload; with a mount hold "+1 more"; release and the view's unmount remove both`,
      () => ({
        ok:
          before.banner === "" &&
          !before.unload &&
          held.banner === "Probe upload running — keep this tab open" &&
          held.role === "status" &&
          held.underBar === true &&
          held.unload &&
          two === "Mount upload (+1 more)" &&
          mountOnly === "Mount upload" &&
          released &&
          !afterRelease &&
          unmounted &&
          !afterUnmount,
        detail: J({
          before,
          held,
          two,
          mountOnly,
          released,
          afterRelease,
          unmounted,
          afterUnmount,
        }),
      }),
    );
  });

  await block("V4", shell, async ({ page }) => {
    const tipped = probe(page, "tip");
    await tipped.hover();
    await tooltip(page).waitFor({ timeout: 3000 });
    const hovered = await tipState(page);
    const describedBy = await tipped.getAttribute("aria-describedby");
    const tipId = await tooltip(page).getAttribute("id");
    await page.mouse.move(5, 895);
    const hidAfterLeave = await until(async () => (await tooltip(page).count()) === 0);
    await probe(page, "hold").focus();
    await page.keyboard.press("Tab");
    await tooltip(page).waitFor({ timeout: 3000 });
    const onFocus = await tipState(page);
    await page.keyboard.press("Shift+Tab");
    const hidAfterBlur = await until(async () => (await tooltip(page).count()) === 0);
    const zoom = page
      .locator("main")
      .getByRole("button", { name: "Zoom out", exact: true })
      .first();
    const zoomAttrs = await zoom.evaluate((el) => ({
      title: el.getAttribute("title"),
      tip: el.getAttribute("data-chlorofil-tip"),
      label: el.getAttribute("aria-label"),
    }));
    await zoom.hover();
    await tooltip(page).waitFor({ timeout: 3000 });
    const onZoom = await tipState(page);
    await R.check(
      `V4.${shell} tooltips: a data-chlorofil-tip button in the card view shows the themed tooltip (top layer, bg-popover, aria-describedby) on hover and on keyboard focus, gone on leave and blur; the shell's icon buttons carry data-chlorofil-tip and aria-label, no title`,
      () => ({
        ok:
          hovered?.text === "Probe tooltip text" &&
          hovered.open &&
          hovered.themed &&
          !!tipId &&
          (describedBy ?? "").split(" ").includes(tipId) &&
          hidAfterLeave &&
          onFocus?.text === "Probe tooltip text" &&
          hidAfterBlur &&
          zoomAttrs.title === null &&
          zoomAttrs.tip?.startsWith("Zoom out") &&
          zoomAttrs.label === "Zoom out" &&
          onZoom?.text === zoomAttrs.tip,
        detail: J({
          hovered,
          describedBy,
          tipId,
          hidAfterLeave,
          onFocus,
          hidAfterBlur,
          zoomAttrs,
          onZoom,
        }),
      }),
    );
  });
}

consoleCheck(R, log);
await browser.close();
R.finish();
