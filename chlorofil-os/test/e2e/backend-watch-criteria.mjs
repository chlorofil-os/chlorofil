/**
 * Backend, card watchers against the contract fake. Covers plan Phase 8f (decisions 103, 110,
 * 130).
 *
 * One browser; each block keeps its own contexts and seeds and starts the contract fake
 * (contract/fake/server.mjs) afresh on a free port with that block's levels and features. Every ID
 * carries the tag `WATCH` (the four backend suites share their IDs: E1, S1, C2, …), e.g. `WATCH S1`. A
 * throw that escapes the suite fails `WATCH setup/flow`. Needs the backend-dev build.
 * Usage: npm run test:e2e -- backend-watch-criteria   (env: ONLY=WATCH S1,WATCH C7,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { join, extname } from "node:path";
import {
  BASE_URL,
  BUILDS,
  REPO,
  captureConsole,
  consoleCheck,
  createReporter,
  launch,
  J,
  sleep,
  freePort,
  serveBuild,
  registryCall,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const REPORT = createReporter("backend-watch-criteria");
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
 * Phase 8f — card watchers (plan decisions 103, 110). Exit criteria of
 * plan phase 8f. IDs: C<n> = exit criterion n;
 * S* = scope checks (the card menu's Watch items, the palette entries, the Watching list in the
 * Notification settings, the Web Components shell's workspace menu and sheet; S4, S5 the watch
 * list kept by the user stream's `watch.changed` / `watch.deleted`, plan decision 130). C1 is
 * `contract:check` (in `npm run check`; `contract:fuzz` runs in CI); C8 is `npm run check` and
 * the other suites.
 *
 * The suite starts the contract fake (contract/fake/server.mjs) itself on a free port:
 * `--levels L0..L4 --features activity,notifications` for C2–C6 and S*, then without
 * `notifications` for C7. Users A (owner) and B (editor on Project Y) are browser contexts on the
 * backend variant built in development mode (test/e2e/out/builds/backend-dev,
 * `?backend=&ws=&token=user:<name>&poll=2`, `window.__chlorofil.registry`). Deliveries are read
 * from the fake's `GET /_fake/deliveries`. S3 drives `<chlorofil-workspace>` on the dev server's
 * test/e2e/fixtures/host/elements.html with `options.backend` set.
 */
async function watchersSuite() {
  const R = tagged("WATCH", (id) => true);
  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const FAKE = join(REPO, "contract", "fake", "server.mjs");
  const WS = "8f8f1d2b-3c4d-4e5f-9a01-b2c3d4e5f6a7";
  const Z = "00000000-0000-4000-8000-0000000008f1";
  const Y = "00000000-0000-4000-8000-0000000008f2";
  const C = "00000000-0000-4000-8000-0000000008f3";
  const G = "00000000-0000-4000-8000-0000000008f4";
  const O = "00000000-0000-4000-8000-0000000008f5";
  const STREAM_LATENCY_MS = 5000;
  const QUIET_MS = 2500;

  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };

  /** A build directory on its own loopback port; unknown paths get index.html. */
  async function serveBuild(dir) {
    if (!existsSync(join(dir, "index.html"))) {
      throw new Error(`no build at ${dir} (run the suite through npm run test:e2e)`);
    }
    const server = createHttpServer((req, res) => {
      let path = new URL(req.url ?? "/", "http://x").pathname;
      if (path === "/" || !existsSync(join(dir, path))) path = "/index.html";
      res.writeHead(200, {
        "Content-Type": TYPES[extname(path)] ?? "application/octet-stream",
        "Cache-Control": "no-cache",
      });
      res.end(readFileSync(join(dir, path)));
    });
    const at = await freePort();
    await new Promise((resolve) => server.listen(at, "127.0.0.1", resolve));
    return { url: `http://127.0.0.1:${at}/`, close: () => server.close() };
  }

  const devApp = await serveBuild(join(BUILDS, "backend-dev"));
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  let fakeLog = [];
  let fake = null;

  function startFake(args) {
    fakeLog = [];
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [FAKE, "--port", String(port), ...args]);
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

  const card = (id, title, children = [], type = "container", data = {}) => ({
    id,
    title,
    type,
    data,
    autoTitle: false,
    capabilities: {},
    children,
  });
  const SEED = {
    tree: {
      id: "root",
      title: "Workspace",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children: [
        card(Z, "Client Z", [
          card(Y, "Project Y", [card(C, "Phase 1", [card(G, "Task", [], "note", { text: "t" })])]),
        ]),
        card(O, "Other"),
      ],
    },
  };

  /** A request to the fake as `user` (`Bearer user:<name>`). */
  const api = (method, path, user = "a", body) =>
    fetch(`${FAKE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer user:${user}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });
  const json = async (method, path, user = "a", body) =>
    (await api(method, path, user, body)).json();

  /** A fresh fake started with `args`, holding the seed created by user a. */
  async function freshFake(args) {
    await stopFake();
    await startFake(args);
    const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "If-None-Match": "*",
        Authorization: "Bearer user:a",
      },
      body: J(SEED),
    });
    if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
  }

  /** Every delivery the fake logged. */
  const deliveries = async () => (await (await fetch(`${FAKE_URL}/_fake/deliveries`)).json()).items;
  /** `user`'s deliveries of `kind` through `channel` (`inApp`, `webhook`, …). */
  const deliveredTo = async (user, kind, channel = "inApp") =>
    (await deliveries()).filter(
      (d) => d.user === user && d.notificationKind === kind && d.kind === channel,
    );
  /** `user`'s watches in the suite's workspace. */
  const watchesOf = async (user) =>
    (await json("GET", `/me/watches?workspace=${WS}`, user)).items ?? [];
  /** `user`'s inbox notifications of `kind`. */
  const inboxOf = async (user, kind) =>
    ((await json("GET", "/me/notifications", user)).items ?? []).filter((n) => n.kind === kind);
  /** The newest activity entry's card ids (the backend applied the write). */
  const newestActivity = async () =>
    (await json("GET", `/workspaces/${WS}/activity?limit=1`, "a")).items?.[0] ?? null;

  const log = [];
  const contexts = new Set();
  let n = 0;

  const urlFor = (user, hash = "") =>
    `${devApp.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=2&token=user:${user}${hash}`;

  /** A profile: its own browser context on the backend-dev build as `user`. */
  async function profile(name, user, hash = "") {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    contexts.add(context);
    const page = await context.newPage();
    captureConsole(page, log, `[${name}${++n}] `);
    if (process.env.DEBUG)
      page.on("console", (m) => console.log(`[${name}] ${m.type()} ${m.text()}`));
    await page.goto(urlFor(user, hash), { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    await page.locator("main").waitFor({ timeout: 5000 });
    return { name, user, context, page };
  }

  async function closeAll() {
    for (const context of contexts) await context.close().catch(() => undefined);
    contexts.clear();
  }

  const call = registryCall();

  async function waitFor(fn, timeout, step = 200) {
    const end = Date.now() + timeout;
    for (;;) {
      const value = await Promise.resolve()
        .then(fn)
        .catch(() => undefined);
      if (value) return value;
      if (Date.now() > end) return value;
      await sleep(step);
    }
  }

  /** Renames `id` as `who` and waits until the backend recorded it (its newest activity entry). */
  async function renameAndApply(who, id, title) {
    const r = await call(who.page, "workspace.card.rename", { cardId: id, title });
    const applied = await waitFor(async () => {
      const entry = await newestActivity();
      return entry?.cardIds.includes(id) && entry.summary.includes(title) ? entry : null;
    }, STREAM_LATENCY_MS);
    return { ok: !r.isError && !!applied, applied };
  }

  /** Opens the card menu of `id` (its ⋮ button) in `page`; returns the menu. */
  async function cardMenu(page, id) {
    await page.locator(`[data-card-menu-button="${id}"]`).first().click();
    const menu = page.locator("#chlorofil-card-menu");
    await menu.waitFor({ timeout: 3000 });
    return menu;
  }

  /** The labels and roles of a menu's items. */
  const menuItems = (menu) =>
    menu
      .locator("[data-menu-item]")
      .evaluateAll((els) =>
        els.map((e) => [e.getAttribute("data-label"), e.getAttribute("role"), e.ariaChecked]),
      );

  let A = null;
  let B = null;

  if (["C2", "C3", "C4", "C5", "C6", "S1", "S2", "S3", "S4", "S5"].some(want)) {
    await freshFake(["--levels", "L0,L1,L2,L3,L4", "--features", "activity,notifications"]);
    A = await profile("A", "a", `#/c/${Y}`);
    await call(A.page, "workspace.share.grant", { cardId: Y, userId: "b", role: "editor" });
    B = await profile("B", "b", `#/c/${Y}`);
  }

  if (want("S1") || want("C2")) {
    await R.check(
      "S1 the card menu offers Watch and the Watch subtree checkbox on Project Y; Watch stores a watch without subtree, after which the menu reads Stop watching",
      async () => {
        const before = await waitFor(async () => {
          const items = await menuItems(await cardMenu(B.page, Y));
          if (items.some(([l]) => l === "Watch")) return items;
          await B.page.keyboard.press("Escape");
          return null;
        }, 5000);
        const menu = B.page.locator("#chlorofil-card-menu");
        await menu.locator('[data-menu-item][data-label="Watch"]').click();
        const stored = await waitFor(async () => {
          const list = await watchesOf("b");
          return list.length === 1 ? list[0] : null;
        }, 5000);
        const reopened = await cardMenu(B.page, Y);
        const after = await menuItems(reopened);
        await B.page.keyboard.press("Escape");
        const leaf = await call(B.page, "workspace.nav.focus", { cardId: G });
        const leafMenu = await cardMenu(B.page, G);
        const leafItems = await menuItems(leafMenu);
        await B.page.keyboard.press("Escape");
        await call(B.page, "workspace.nav.focus", { cardId: Y });
        const has = (items, label, role) =>
          (items ?? []).some(([l, r]) => l === label && r === role);
        return {
          ok:
            has(before, "Watch", "menuitem") &&
            has(before, "Watch subtree", "menuitemcheckbox") &&
            stored?.cardId === Y &&
            stored.subtree === false &&
            has(after, "Stop watching", "menuitem") &&
            !has(after, "Watch", "menuitem") &&
            !leaf.isError &&
            has(leafItems, "Watch", "menuitem") &&
            !leafItems.some(([l]) => l === "Watch subtree"),
          detail: J({ before, stored, after, leafItems }),
        };
      },
    );
  }

  if (want("C2")) {
    await R.check(
      "C2 B watches Project Y (no subtree); A renames it: B's inbox and toast show it within the stream latency; A renaming a child of Project Y produces nothing for B",
      async () => {
        const started = Date.now();
        const renamed = await call(A.page, "workspace.card.rename", {
          cardId: Y,
          title: "Project Y2",
        });
        const toast = await waitFor(
          async () =>
            (await B.page.locator("[data-chlorofil-toast]", { hasText: "Project Y2" }).count()) > 0,
          STREAM_LATENCY_MS,
          100,
        );
        const latency = Date.now() - started;
        const inbox = await inboxOf("b", "card.changed");
        const child = await renameAndApply(A, C, "Phase 1b");
        await sleep(QUIET_MS);
        const after = await inboxOf("b", "card.changed");
        const delivered = await deliveredTo("b", "card.changed");
        return {
          ok:
            !renamed.isError &&
            !!toast &&
            latency <= STREAM_LATENCY_MS &&
            inbox.length === 1 &&
            inbox[0].cardId === Y &&
            /Project Y2/.test(inbox[0].text) &&
            child.ok &&
            after.length === 1 &&
            delivered.length === 1,
          detail: J({
            latency,
            inbox: inbox.map((x) => x.text),
            child: child.ok,
            after: after.length,
          }),
        };
      },
    );
  }

  if (want("C3")) {
    await R.check(
      "C3 B checks Watch subtree; A (watching Project Y with subtree too) edits a grandchild: exactly one notification for B, none in A's own inbox",
      async () => {
        await call(A.page, "workspace.watch", { cardId: Y, subtree: true, watching: true });
        const menu = await cardMenu(B.page, Y);
        await menu.locator('[data-menu-item][data-label="Watch subtree"]').click();
        const subtree = await waitFor(
          async () => (await watchesOf("b"))[0]?.subtree === true,
          5000,
        );
        const reopened = await cardMenu(B.page, Y);
        const checked = await reopened
          .locator('[data-menu-item][data-label="Watch subtree"]')
          .getAttribute("aria-checked");
        await B.page.keyboard.press("Escape");
        const before = (await inboxOf("b", "card.changed")).length;
        const edit = await renameAndApply(A, G, "Task edited");
        const arrived = await waitFor(
          async () => (await inboxOf("b", "card.changed")).length === before + 1,
          STREAM_LATENCY_MS,
          100,
        );
        await sleep(QUIET_MS);
        const after = await inboxOf("b", "card.changed");
        const own = await inboxOf("a", "card.changed");
        const aWatch = (await watchesOf("a"))[0];
        return {
          ok:
            !!subtree &&
            checked === "true" &&
            edit.ok &&
            !!arrived &&
            after.length === before + 1 &&
            /Task edited/.test(after[0].text) &&
            after[0].cardId === G &&
            own.length === 0 &&
            aWatch?.subtree === true,
          detail: J({ checked, before, after: after.map((x) => x.text), own: own.length }),
        };
      },
    );
  }

  if (want("C4") || want("S2")) {
    await R.check(
      "C4 B's preferences off for card.changed × In app (settings dialog) stop the inbox entry; B's webhook channel still records the delivery in /_fake/deliveries",
      async () => {
        const hook = await api("POST", "/me/notification-channels", "b", {
          kind: "webhook",
          title: "B hook",
          config: { url: "https://hooks.example.test/b", secret: "0123456789abcdef-b8f" },
        });
        await call(B.page, "ui.notifications.open");
        const sheet = B.page.locator('[data-sheet="notifications"]');
        await sheet.waitFor({ timeout: 5000 });
        const box = sheet.locator('[data-pref-kind="card.changed"] [data-pref-channel="inApp"]');
        await box.waitFor({ timeout: 5000 });
        await box.uncheck();
        await sheet.locator("[data-save-preferences]").click();
        const saved = await waitFor(
          async () =>
            (await json("GET", "/me/notification-preferences", "b")).matrix?.["card.changed"]
              ?.inApp === "off",
          5000,
        );
        await B.page.keyboard.press("Escape");
        const inboxBefore = (await inboxOf("b", "card.changed")).length;
        const hooksBefore = (await deliveredTo("b", "card.changed", "webhook")).length;
        const edit = await renameAndApply(A, G, "Task again");
        const hooked = await waitFor(
          async () =>
            (await deliveredTo("b", "card.changed", "webhook")).length === hooksBefore + 1,
          STREAM_LATENCY_MS,
        );
        await sleep(QUIET_MS);
        const inboxAfter = (await inboxOf("b", "card.changed")).length;
        const signed = (await deliveredTo("b", "card.changed", "webhook")).at(-1)?.headers?.[
          "X-Chlorofil-Signature"
        ];
        return {
          ok:
            hook.status === 201 &&
            !!saved &&
            edit.ok &&
            !!hooked &&
            inboxAfter === inboxBefore &&
            /^sha256=/.test(signed ?? ""),
          detail: J({ hook: hook.status, saved, inboxBefore, inboxAfter, hooked, signed }),
        };
      },
    );
  }

  if (want("S2")) {
    await R.check(
      "S2 the Notification settings list B's watch as Project Y2 with its subtree mark; Stop watching on a row (A, card Other) removes that watch",
      async () => {
        await call(B.page, "ui.notifications.open");
        const sheet = B.page.locator('[data-sheet="notifications"]');
        const row = sheet.locator(`[data-watch="${Y}"]`);
        await row.waitFor({ timeout: 5000 });
        const text = await row.innerText();
        const subtree = (await row.getAttribute("data-watch-subtree")) !== null;
        await B.page.keyboard.press("Escape");
        await call(A.page, "workspace.watch", { cardId: O, watching: true });
        await call(A.page, "ui.notifications.open");
        const aSheet = A.page.locator('[data-sheet="notifications"]');
        const other = aSheet.locator(`[data-watch="${O}"]`);
        await other.waitFor({ timeout: 5000 });
        await other.locator("[data-watch-stop]").click();
        const gone = await waitFor(
          async () => !(await watchesOf("a")).some((w) => w.cardId === O),
          5000,
        );
        const rowGone = await waitFor(async () => (await other.count()) === 0, 3000);
        const focused = await A.page.evaluate(() => document.activeElement?.textContent ?? "");
        await A.page.keyboard.press("Escape");
        const closed = await waitFor(async () => (await aSheet.count()) === 0, 3000);
        return {
          ok:
            /Project Y2/.test(text) &&
            /and subtree/.test(text) &&
            subtree &&
            !!gone &&
            !!rowGone &&
            focused === "Watching" &&
            !!closed,
          detail: J({ text, subtree, gone, rowGone, focused, closed }),
        };
      },
    );
  }

  if (want("S1")) {
    await R.check(
      "S1b the palette offers the focused card's Watch commands: Stop watching while watched, Watch and Watch card and subtree otherwise",
      async () => {
        const titles = async (page) => {
          await call(page, "ui.switcher.open", { query: ">watch" });
          const options = page.getByRole("listbox").getByRole("option");
          await options.first().waitFor({ timeout: 3000 });
          const texts = await options.allInnerTexts();
          await page.keyboard.press("Escape");
          return texts.map((t) => t.replace(/\s+/g, " ").trim());
        };
        const watched = await titles(B.page);
        await call(A.page, "workspace.nav.focus", { cardId: Z });
        const unwatched = await titles(A.page);
        await call(A.page, "workspace.nav.focus", { cardId: Y });
        return {
          ok:
            watched.some((t) => /^Stop watching/.test(t)) &&
            !watched.some((t) => /^Watch\b/.test(t)) &&
            unwatched.some((t) => /^Watch · .*Client Z/.test(t)) &&
            unwatched.some((t) => /^Watch card and subtree · .*Client Z/.test(t)) &&
            !unwatched.some((t) => /^Stop watching/.test(t)),
          detail: J({ watched, unwatched }),
        };
      },
    );
  }

  /** `GET /me/watches` requests in the fake's log so far (watch list re-reads). */
  const watchReads = () => fakeLog.filter((l) => /^GET \/me\/watches/.test(l)).length;

  if (want("S4")) {
    await R.check(
      "S4 a watch B makes on another device (the API) reaches B's page on the user stream (watch.changed): the card menu of Phase 1 reads Stop watching with no re-read of GET /me/watches; its removal (watch.deleted) turns it back to Watch",
      async () => {
        await call(B.page, "workspace.nav.focus", { cardId: Y });
        const reads = watchReads();
        const made = await json("POST", "/me/watches", "b", {
          workspaceId: WS,
          cardId: C,
          subtree: false,
        });
        const stop = await waitFor(async () => {
          const items = await menuItems(await cardMenu(B.page, C));
          await B.page.keyboard.press("Escape");
          return items.some(([l]) => l === "Stop watching") ? items : null;
        }, STREAM_LATENCY_MS);
        await api("DELETE", `/me/watches/${made.id}`, "b");
        const watchAgain = await waitFor(async () => {
          const items = await menuItems(await cardMenu(B.page, C));
          await B.page.keyboard.press("Escape");
          return items.some(([l]) => l === "Watch") ? items : null;
        }, STREAM_LATENCY_MS);
        const reread = watchReads() - reads;
        return {
          ok: !!made.id && !!stop && !!watchAgain && reread === 0,
          detail: J({ made, stop, watchAgain, reread }),
        };
      },
    );
  }

  if (want("S5")) {
    await R.check(
      "S5 B's open Watching list follows access: A revokes B's grant on Project Y and the row turns No access (watch.changed, no re-read); the grant back clears it",
      async () => {
        await call(B.page, "ui.notifications.open");
        const sheet = B.page.locator('[data-sheet="notifications"]');
        const row = sheet.locator(`[data-watch="${Y}"]`);
        await row.waitFor({ timeout: 5000 });
        await sleep(500);
        const reads = watchReads();
        const grants = await json("GET", `/workspaces/${WS}/cards/${Y}/grants`, "a");
        const grant = (grants.items ?? []).find((g) => g.principal.id === "b");
        await api("DELETE", `/workspaces/${WS}/cards/${Y}/grants/${grant?.id ?? "none"}`, "a");
        const lost = await waitFor(
          async () => (await row.getAttribute("data-watch-inaccessible")) !== null,
          STREAM_LATENCY_MS,
        );
        const text = lost ? await row.innerText() : "";
        const reread = watchReads() - reads;
        await api("POST", `/workspaces/${WS}/cards/${Y}/grants`, "a", {
          principal: { kind: "user", id: "b" },
          role: "editor",
        });
        const back = await waitFor(
          async () => (await row.getAttribute("data-watch-inaccessible")) === null,
          STREAM_LATENCY_MS,
        );
        await B.page.keyboard.press("Escape");
        return {
          ok: !!grant && !!lost && /No access/.test(text) && reread === 0 && !!back,
          detail: J({ grant: !!grant, lost, text, reread, back }),
        };
      },
    );
  }

  if (want("C5") || want("C6")) {
    await R.check(
      "C5 A revokes B's grant: the watch lists inaccessible, A's next edit delivers nothing to B",
      async () => {
        const grants = await json("GET", `/workspaces/${WS}/cards/${Y}/grants`, "a");
        const grant = (grants.items ?? []).find((g) => g.principal.id === "b");
        const revoked = await call(A.page, "workspace.share.revoke", {
          cardId: Y,
          grantId: grant?.id ?? "",
        });
        const listed = await waitFor(async () => (await watchesOf("b"))[0]?.inaccessible, 5000);
        const all = (await deliveries()).filter((d) => d.user === "b").length;
        const edit = await renameAndApply(A, Y, "Project Y3");
        await sleep(QUIET_MS);
        const after = (await deliveries()).filter((d) => d.user === "b").length;
        return {
          ok: !revoked.isError && listed === true && edit.ok && after === all,
          detail: J({ revoked: revoked.data, listed, all, after }),
        };
      },
    );
  }

  if (want("C6")) {
    await R.check(
      "C6 B's access back, A deletes Project Y permanently: B gets one card.deleted, and GET /me/watches no longer lists it",
      async () => {
        await call(A.page, "workspace.share.grant", { cardId: Y, userId: "b", role: "viewer" });
        const back = await waitFor(
          async () => (await watchesOf("b"))[0]?.inaccessible === undefined,
          5000,
        );
        await call(A.page, "workspace.nav.focus", { cardId: Z });
        const deleted = await call(A.page, "workspace.card.delete", { cardId: Y });
        const one = await waitFor(
          async () => (await inboxOf("b", "card.deleted")).length === 1,
          STREAM_LATENCY_MS,
          100,
        );
        await sleep(QUIET_MS);
        const inbox = await inboxOf("b", "card.deleted");
        const delivered = await deliveredTo("b", "card.deleted");
        const bWatches = await watchesOf("b");
        const aWatches = await watchesOf("a");
        const ownDeleted = await inboxOf("a", "card.deleted");
        return {
          ok:
            !!back &&
            !deleted.isError &&
            !!one &&
            inbox.length === 1 &&
            /Project Y3/.test(inbox[0].text) &&
            delivered.length === 1 &&
            !bWatches.some((w) => w.cardId === Y) &&
            !aWatches.some((w) => w.cardId === Y) &&
            ownDeleted.length === 0,
          detail: J({
            back,
            inbox: inbox.map((x) => x.text),
            delivered: delivered.length,
            bWatches,
            aWatches,
          }),
        };
      },
    );
  }

  if (want("S3")) {
    await R.check(
      "S3 the Web Components shell: the stage card's menu (its ⋮ Card actions) watches the stage card; the settings sheet lists it and its Stop watching removes it",
      async () => {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        contexts.add(context);
        const page = await context.newPage();
        captureConsole(page, log, "[WC] ");
        await page.goto(`${BASE_URL}${hostPage("wc")}`, { waitUntil: "load" });
        await page.locator("chlorofil-workspace main").first().waitFor({ timeout: 10000 });
        await page.evaluate(
          ([base, ws]) => {
            document.querySelector("chlorofil-workspace").options = {
              backend: {
                baseUrl: base,
                workspaceId: ws,
                getToken: () => Promise.resolve("user:a"),
                pollSeconds: 2,
              },
            };
          },
          [FAKE_URL, WS],
        );
        await page.locator("chlorofil-workspace [data-inbox-button]").waitFor({ timeout: 10000 });
        const open = async () => {
          await page
            .locator("chlorofil-workspace main > header")
            .getByRole("button", { name: "Card actions", exact: true })
            .click();
          const menu = page
            .locator("chlorofil-workspace")
            .getByRole("menu", { name: /^Actions for / });
          await menu.waitFor({ timeout: 3000 });
          return menu;
        };
        const group = await waitFor(
          () =>
            open().catch(async () => {
              await page.keyboard.press("Escape");
              return null;
            }),
          8000,
        );
        const items = await group
          .locator('[role^="menuitem"]')
          .evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.getAttribute("role")]));
        await group.getByRole("menuitem", { name: "Watch" }).click();
        const stored = await waitFor(
          async () => (await watchesOf("a")).find((w) => w.cardId === "root"),
          5000,
        );
        const again = await open();
        const unwatch = await again.getByRole("menuitem", { name: "Stop watching" }).count();
        await page.keyboard.press("Escape");
        await page.evaluate(() =>
          document
            .querySelector("chlorofil-workspace")
            .commands.callTool("ui.notifications.open", {}, "ui"),
        );
        const sheet = page.locator('chlorofil-workspace [data-sheet="notifications"]');
        const row = sheet.locator('[data-watch="root"]');
        await row.waitFor({ timeout: 5000 });
        await row.locator("[data-watch-stop]").click();
        const gone = await waitFor(
          async () => !(await watchesOf("a")).some((w) => w.cardId === "root"),
          5000,
        );
        const rowGone = await waitFor(async () => (await row.count()) === 0, 3000);
        await context.close();
        contexts.delete(context);
        return {
          ok:
            items.some(([t, r]) => t.endsWith("Watch") && r === "menuitem") &&
            items.some(([t, r]) => t.endsWith("Watch subtree") && r === "menuitemcheckbox") &&
            !!stored &&
            stored.subtree === false &&
            unwatch === 1 &&
            !!gone &&
            !!rowGone,
          detail: J({ items, stored, unwatch, gone, rowGone }),
        };
      },
    );
  }

  if (want("C7")) {
    await closeAll();
    await freshFake(["--levels", "L0,L1,L2,L3,L4", "--features", "activity"]);
    const solo = await profile("A2", "a", `#/c/${Z}`);
    await R.check(
      "C7 without features.notifications: no Watch in the card menu nor the palette; workspace.watch refused (Problem not-implemented)",
      async () => {
        const menu = await cardMenu(solo.page, Y);
        const items = await menuItems(menu);
        await solo.page.keyboard.press("Escape");
        await call(solo.page, "ui.switcher.open", { query: ">watch" });
        await solo.page
          .locator('[role="listbox"], [role="dialog"]')
          .first()
          .waitFor({ timeout: 3000 });
        await sleep(300);
        const options = (await solo.page.getByRole("option").allInnerTexts()).filter((t) =>
          /watch/i.test(t),
        );
        await solo.page.keyboard.press("Escape");
        const r = await call(solo.page, "workspace.watch", { cardId: Y, watching: true });
        const asked = fakeLog.some((l) => /\/me\/watches/.test(l));
        return {
          ok:
            items.length > 0 &&
            !items.some(([l]) => /watch/i.test(l ?? "")) &&
            options.length === 0 &&
            r.isError &&
            r.data?.code === "refused" &&
            r.data?.params?.problem === "urn:chlorofil:problem:not-implemented" &&
            !asked,
          detail: J({ items: items.map(([l]) => l), options, r: r.data, asked }),
        };
      },
    );
  }

  await closeAll();
  await stopFake();

  consoleCheck(
    R,
    log.filter(
      (l) =>
        !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12)|net::ERR_ABORTED/.test(
          l.text,
        ),
    ),
  );
  if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
  devApp.close();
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

await run("WATCH", watchersSuite);
await browser.close();
REPORT.finish();
