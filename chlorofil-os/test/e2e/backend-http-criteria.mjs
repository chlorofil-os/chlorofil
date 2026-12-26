/**
 * Backend, HTTP storage: the HTTP storage adapter in document mode (L0/L1) against the contract
 * fake. Covers plan Phase 8b (decisions 101, 110, 111), plan decision 82, spec
 * 06-persistence-sync §8.
 *
 * One browser; each block keeps its own contexts and seeds and starts the contract fake
 * (contract/fake/server.mjs) afresh on a free port with that block's levels and features. Every ID
 * carries the tag `HTTP` (the four backend suites share their IDs: E1, S1, C2, …), e.g. `HTTP E1`. A
 * throw that escapes the suite fails `HTTP setup/flow`. Needs the backend build.
 * Usage: npm run test:e2e -- backend-http-criteria   (env: ONLY=HTTP E1,HTTP S2,..., DEBUG=1)
 */
import { execFileSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  BASE_URL,
  BUILDS,
  OUT,
  REPO,
  V3_KEY,
  DEVICE_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  launch,
  plusAdd,
  settleStage,
  J,
  sleep,
  freePort,
  serveBuild,
} from "./lib.mjs";

const REPORT = createReporter("backend-http-criteria");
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
 * Phase 8b — HttpStorageAdapter, document mode (L0/L1). Exit criteria of
 * plan phases 8b–8d, 8b 1–4 and 7 (8, Schemathesis, is `npm run contract:fuzz`).
 * IDs: E<n> = exit criterion n; S* = scope checks (schemas published at L1, the conflict dialog's
 * Keep theirs, Import through `POST …/import` with `features.import`, spec 06-persistence-sync §8).
 * The suite starts and stops the contract fake (contract/fake/server.mjs) itself on a free port;
 * profiles A and B are two browser contexts on the backend variant build
 * (test/e2e/out/builds/backend, `?backend=&ws=`), served from a loopback port of its own: Chromium's local network access blocks a routed page from
 * fetching loopback. The profiles poll every `POLL` seconds (`?poll=`, the mount option
 * `backend.pollSeconds`; default 30s), so E3 and E4 have margin inside the spec's windows.
 */
async function httpStorageSuite() {
  const R = tagged("HTTP", (id) => true);
  const POLL = 5;
  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const FAKE = join(REPO, "contract", "fake", "server.mjs");
  const DIST = join(BUILDS, "backend");
  const WS = "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10";
  const X = "00000000-0000-4000-8000-000000000001";
  const Y = "00000000-0000-4000-8000-000000000002";
  const Z = "00000000-0000-4000-8000-000000000003";
  const I1 = "00000000-0000-4000-8000-0000000000a1";
  const I2 = "00000000-0000-4000-8000-0000000000a2";

  const app = await serveBuild(DIST);
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  const fakeLog = [];
  let fake = null;

  /** Starts the fake on `port`; resolves once it listens. */
  function startFake(levels = "L0", extra = []) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [
        FAKE,
        "--port",
        String(port),
        "--levels",
        levels,
        ...extra,
      ]);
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

  const container = (title, id) => ({
    id,
    title,
    type: "container",
    data: {},
    autoTitle: false,
    capabilities: {},
    children: [],
  });
  const SEED = {
    tree: {
      id: "root",
      title: "Workspace",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children: [container("Xray", X), container("Yankee", Y), container("Zulu", Z)],
    },
    ui: {
      focusId: "root",
      expandedRows: ["root"],
      recent: [],
      pinned: [],
      theme: "dark",
      shellLayout: "classic",
    },
  };

  /** Creates the workspace document on the (empty) fake. */
  async function seedFake() {
    const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-None-Match": "*" },
      body: J(SEED),
    });
    if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
  }

  async function serverDoc() {
    const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`);
    return res.ok ? res.json() : null;
  }

  const log = [];
  let n = 0;

  /**
   * A profile on the backend build: its own context (own localStorage), every request to the fake
   * recorded as `{ at, method, path, headers, status? }` (preflights excluded). Its device prefs
   * start in the classic layout, whose top bar holds the sync indicator: the layout is a device
   * pref (decision 250), so the seed's `ui.shellLayout` no longer sets it.
   */
  async function profile(name) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    captureConsole(page, log, `[${name}${++n}] `);
    if (process.env.DEBUG)
      page.on("console", (m) => console.log(`[${name}] ${m.type()} ${m.text()}`));
    const requests = [];
    page.on("request", (req) => {
      if (!req.url().startsWith(FAKE_URL) || req.method() === "OPTIONS") return;
      requests.push({
        at: Date.now(),
        method: req.method(),
        path: new URL(req.url()).pathname,
        headers: req.headers(),
        req,
      });
    });
    page.on("response", (res) => {
      const entry = requests.find((r) => r.req === res.request());
      if (entry) entry.status = res.status();
    });
    await context.addInitScript((key) => {
      if (localStorage.getItem(key) === null) {
        localStorage.setItem(key, JSON.stringify({ shellLayout: "classic" }));
      }
    }, DEVICE_KEY);
    await page.goto(`${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=${POLL}`, {
      waitUntil: "load",
    });
    await settleStage(page);
    return { context, page, requests };
  }

  /** The tile's title: the title box in its bar (decision 181). */
  const tileTitle = (page, id) =>
    page
      .locator(`main article[data-chlorofil-card="${id}"] [data-tile-title]`)
      .innerText({ timeout: 3000 })
      .then((t) => t.trim().split("\n").at(-1));

  async function renameTile(page, id, text) {
    const art = page.locator(`main article[data-chlorofil-card="${id}"]`);
    const input = art.locator("[data-tile-title] input");
    if ((await input.count()) === 0) await art.locator("[data-tile-title] button").click();
    await input.waitFor({ timeout: 2000 });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(text);
    const at = Date.now();
    await page.keyboard.press("Enter");
    return at;
  }

  /** The classic top bar's text (the sync indicator sits in it, spec 05-shell §1.2). */
  const topBar = (page) => page.locator("header").first().innerText();

  async function waitFor(fn, timeout, step = 250) {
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

  const waitText = (page, text, timeout) =>
    waitFor(async () => (await topBar(page)).includes(text), timeout);
  const waitTitle = (page, id, title, timeout) =>
    waitFor(async () => (await tileTitle(page, id)) === title, timeout);

  if (want("E1")) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    captureConsole(page, log, "[E1] ");
    const origin = new URL(BASE_URL).origin;
    const foreign = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      if (url.origin !== origin || /^\/(capabilities|workspaces)/.test(url.pathname)) {
        foreign.push(`${req.method()} ${req.url()}`);
      }
    });
    await page.goto(BASE_URL, { waitUntil: "load" });
    await settleStage(page);
    await plusAdd(page, page.locator("main > header"));
    await page.waitForFunction(() => document.activeElement?.tagName === "INPUT", null, {
      timeout: 3000,
    });
    await page.keyboard.type("Local card");
    await page.keyboard.press("Enter");
    const stored = await waitFor(
      () => page.evaluate((k) => localStorage.getItem(k)?.includes("Local card"), V3_KEY),
      3000,
    );
    await R.check(
      "E1 no backend configured: the local adapter stores the workspace (chlorofil:workspace) and no request goes to any backend",
      () => ({ ok: !!stored && foreign.length === 0, detail: J({ stored, foreign }) }),
    );
    await context.close();
  }

  await startFake("L0");
  await seedFake();

  if (want("E2") || want("E3") || want("E4")) {
    const A = await profile("A");
    const first = A.requests.slice(0, 2).map((r) => `${r.method} ${r.path}`);
    await R.check("E2a with baseUrl: GET /capabilities, then GET …/document", () => ({
      ok: first[0] === "GET /capabilities" && first[1] === `GET /workspaces/${WS}/document`,
      detail: J(first),
    }));
    const before = A.requests.length;
    const enter = await renameTile(A.page, X, "Xray renamed");
    await sleep(2000);
    const puts = A.requests.slice(before).filter((r) => r.method === "PUT");
    const put = puts[0];
    await R.check(
      "E2b rename: exactly one PUT …/document, with If-Match, ≤ 1s after the last keystroke",
      () => ({
        ok:
          puts.length === 1 &&
          put.path === `/workspaces/${WS}/document` &&
          /^".+"$/.test(put.headers["if-match"] ?? "") &&
          put.at - enter <= 1000,
        detail: J({
          puts: puts.length,
          ifMatch: put?.headers["if-match"],
          ms: put ? put.at - enter : null,
          status: put?.status,
        }),
      }),
    );
    const saved = await waitText(A.page, "Saved", 3000);
    const doc = await serverDoc();
    await R.check('E2c the indicator reads "Saved"; the server has the new title', () => ({
      ok: !!saved && doc?.tree.children[0].title === "Xray renamed",
      detail: J({ bar: saved ? "Saved" : null, server: doc?.tree.children[0].title }),
    }));
    await A.page.getByRole("button", { name: "Workspace menu", exact: true }).click();
    const menu = A.page.getByRole("menu", { name: "Workspace menu" });
    await menu.waitFor({ timeout: 2000 });
    const menuText = await menu.innerText();
    await A.page.keyboard.press("Escape");
    await R.check('E2d the workspace menu [⋯] status line reads "Saved"', () => ({
      ok: menuText.trim().endsWith("Saved"),
      detail: J(menuText.split("\n").slice(-2)),
    }));

    if (want("E3")) {
      const B = await profile("B");
      await A.page.reload({ waitUntil: "load" });
      await settleStage(A.page);
      const bStart = B.requests.length;
      await renameTile(A.page, X, "Xray by A");
      await waitText(A.page, "Saved", 3000);
      await renameTile(B.page, Y, "Yankee by B");
      const merged = await waitFor(
        () =>
          B.requests.slice(bStart).some((r) => r.method === "PUT" && r.status === 412) &&
          B.requests.slice(bStart).filter((r) => r.method === "PUT" && r.status === 200).length,
        5000,
      );
      const t0 = Date.now();
      const bBoth = await waitFor(
        async () =>
          (await tileTitle(B.page, X)) === "Xray by A" &&
          (await tileTitle(B.page, Y)) === "Yankee by B",
        5000,
      );
      const aBoth = await waitFor(
        async () =>
          (await tileTitle(A.page, X)) === "Xray by A" &&
          (await tileTitle(A.page, Y)) === "Yankee by B",
        32000,
      );
      const secs = Math.round((Date.now() - t0) / 100) / 10;
      await R.check(
        "E3a A renames X, B (not yet polled) renames Y: B's save gets 412 and merges; both profiles show both titles within 30s",
        () => ({
          ok: !!merged && !!bBoth && !!aBoth,
          detail: J({ merged: !!merged, bBoth: !!bBoth, aBoth: !!aBoth, secs }),
        }),
      );

      await A.page.reload({ waitUntil: "load" });
      await B.page.reload({ waitUntil: "load" });
      await settleStage(A.page);
      await settleStage(B.page);
      await renameTile(A.page, X, "Xray A wins?");
      await waitText(A.page, "Saved", 3000);
      await renameTile(B.page, X, "Xray B wins");
      const conflict = await waitText(B.page, "1 conflict", 5000);
      const shown = await tileTitle(B.page, X);
      await R.check(
        'E3b both rename X: one profile shows "1 conflict" (B, the later save), with the server\'s title applied',
        async () => ({
          ok: !!conflict && shown === "Xray A wins?",
          detail: J({ bar: (await topBar(B.page)).slice(-60), shown }),
        }),
      );
      await B.page.getByRole("button", { name: "1 conflict", exact: true }).click();
      const dialog = B.page.getByRole("dialog", { name: "Changed elsewhere too" });
      await dialog.waitFor({ timeout: 2000 });
      const item = dialog.getByRole("listitem", { name: "Xray A wins?" });
      const fields = await item.innerText();
      await item.getByRole("button", { name: "Keep mine", exact: true }).click();
      const bMine = await waitTitle(B.page, X, "Xray B wins", 3000);
      const closed = await waitFor(async () => !(await dialog.isVisible()), 2000);
      const bSaved = await waitText(B.page, "Saved", 5000);
      const aMine = await waitTitle(A.page, X, "Xray B wins", 32000);
      await R.check(
        'E3c "Keep mine" in B: B\'s title wins in both profiles; the dialog closes; B reads "Saved"',
        () => ({
          ok: !!bMine && !!aMine && !!closed && !!bSaved && fields.includes("title"),
          detail: J({ bMine: !!bMine, aMine: !!aMine, closed: !!closed, bSaved: !!bSaved, fields }),
        }),
      );

      if (want("S1")) {
        await A.page.reload({ waitUntil: "load" });
        await B.page.reload({ waitUntil: "load" });
        await settleStage(A.page);
        await settleStage(B.page);
        await renameTile(A.page, Z, "Zulu by A");
        await waitText(A.page, "Saved", 3000);
        await renameTile(B.page, Z, "Zulu by B");
        await waitText(B.page, "1 conflict", 5000);
        await B.page.getByRole("button", { name: "1 conflict", exact: true }).click();
        const d = B.page.getByRole("dialog", { name: "Changed elsewhere too" });
        await d.waitFor({ timeout: 2000 });
        await d.getByRole("button", { name: "Keep theirs", exact: true }).click();
        const gone = await waitFor(async () => !(await d.isVisible()), 2000);
        const saved = await waitText(B.page, "Saved", 3000);
        const title = await tileTitle(B.page, Z);
        await R.check(
          'S1 "Keep theirs": the server\'s title stays, the conflict is dismissed',
          () => ({
            ok: !!gone && !!saved && title === "Zulu by A",
            detail: J({ gone: !!gone, saved: !!saved, title }),
          }),
        );
      }

      if (want("S5")) {
        await A.page.reload({ waitUntil: "load" });
        await B.page.reload({ waitUntil: "load" });
        await settleStage(A.page);
        await settleStage(B.page);
        const zulu = A.page.locator(`main article[data-chlorofil-card="${Z}"]`);
        await zulu.getByRole("button", { name: "Card actions", exact: true }).click();
        await A.page.getByRole("menuitem", { name: "Delete", exact: true }).click();
        const confirm = A.page
          .getByRole("dialog", { name: "Delete card?" })
          .getByRole("button", { name: "Delete", exact: true });
        if (
          await confirm.waitFor({ timeout: 800 }).then(
            () => true,
            () => false,
          )
        ) {
          await confirm.click();
        }
        await waitText(A.page, "Saved", 3000);
        await renameTile(B.page, Z, "Zulu edited in B");
        const notice = await waitFor(
          async () =>
            (await B.page.locator("body").innerText()).includes(
              "Zulu edited in B was deleted on another device; your change to it was not kept.",
            ),
          5000,
        );
        const gone = await waitFor(
          async () =>
            (await B.page.locator(`main article[data-chlorofil-card="${Z}"]`).count()) === 0,
          3000,
        );
        const bSaved = await waitText(B.page, "Saved", 3000);
        await R.check(
          "S5 B edits a card A deleted: delete wins, B shows the dropped-edit notice (spec 06-persistence-sync §7)",
          () => ({
            ok: !!notice && !!gone && !!bSaved,
            detail: J({ notice: !!notice, gone: !!gone, bSaved: !!bSaved }),
          }),
        );
      }

      if (want("E4")) {
        await stopFake();
        await renameTile(A.page, Y, "Yankee offline");
        const offline = await waitText(A.page, "Offline — 1 change pending", 5000);
        await R.check('E4a fake stopped, rename: "Offline — 1 change pending"', async () => ({
          ok: !!offline,
          detail: J((await topBar(A.page)).slice(-60)),
        }));
        await A.page.reload({ waitUntil: "load" });
        await settleStage(A.page);
        const kept = await tileTitle(A.page, Y);
        const stillOffline = await waitText(A.page, "Offline — 1 change pending", 3000);
        await R.check("E4b reload while offline: the rename is still shown, still pending", () => ({
          ok: kept === "Yankee offline" && !!stillOffline,
          detail: J({ kept, bar: stillOffline ? "offline pending" : null }),
        }));
        await sleep(18000);
        await startFake("L0");
        const t1 = Date.now();
        await A.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        const quick = await waitText(A.page, "Saved", 3000);
        await R.check(
          "S3 loaded offline (no capabilities yet), backoff ~16s: a poll (visibilitychange) reconnects at once — Saved ≤ 3s",
          () => ({ ok: !!quick, detail: J({ ms: Date.now() - t1 }) }),
        );
        const bSees = await waitTitle(B.page, Y, "Yankee offline", 75000);
        await R.check("E4d profile B shows the rename", async () => ({
          ok: !!bSees,
          detail: J({ b: await tileTitle(B.page, Y), secs: Math.round((Date.now() - t1) / 1000) }),
        }));
      }
      await B.context.close();
    }
    await A.context.close();
  }

  if (want("S2")) {
    await stopFake();
    await startFake("L0,L1");
    await seedFake();
    const C = await profile("C");
    const put = await waitFor(
      () => C.requests.find((r) => r.method === "PUT" && r.path.endsWith("/schemas") && r.status),
      5000,
    );
    let body = null;
    try {
      body = JSON.parse(put?.req.postData() ?? "null");
    } catch {}
    const note = body?.types?.note;
    await R.check(
      "S2 L1 with features.schemasWrite: PUT …/schemas (If-Match) publishes types with acceptsChildren and actions",
      () => ({
        ok:
          put?.status === 200 &&
          /^".+"$/.test(put.headers["if-match"] ?? "") &&
          note?.acceptsChildren === false &&
          typeof note.actions?.append?.title === "string" &&
          body?.types?.container?.acceptsChildren === "any",
        detail: J({ status: put?.status, types: Object.keys(body?.types ?? {}), note }),
      }),
    );
    await C.context.close();
  }

  if (want("S4")) {
    await stopFake();
    await startFake("L0", ["--max-document-bytes", String(J(SEED).length + 40)]);
    await seedFake();
    const D = await profile("D");
    await D.page.evaluate(() => {
      window.__saveErrors = 0;
      document.addEventListener("chlorofil-save-error", () => window.__saveErrors++);
    });
    await renameTile(D.page, X, "X".repeat(150));
    const alert = await waitFor(() => D.page.getByRole("alert").isVisible(), 5000);
    await sleep(2 * POLL * 1000 + 2000);
    const puts = D.requests.filter((r) => r.method === "PUT");
    const gets = D.requests.filter((r) => r.method === "GET" && r.path.endsWith("/document"));
    const events = await D.page.evaluate(() => window.__saveErrors);
    const still = await D.page.getByRole("alert").isVisible();
    await R.check(
      "S4 PUT refused 413: one PUT, the banner stays across successful polls, one chlorofil-save-error (no flapping per poll)",
      () => ({
        ok:
          !!alert &&
          puts.length === 1 &&
          puts[0].status === 413 &&
          gets.length >= 2 &&
          events === 1 &&
          still,
        detail: J({ puts: puts.map((p) => p.status), gets: gets.length, events, still }),
      }),
    );
    await D.context.close();
  }

  /** An export file of a root with the cards "Imported one" and "Imported two". */
  function exportFileOf(name) {
    const file = join(OUT, name);
    const tree = {
      ...SEED.tree,
      title: "Imported workspace",
      children: [container("Imported one", I1), container("Imported two", I2)],
    };
    writeFileSync(
      file,
      J({ format: "chlorofil.workspace", exportedAt: new Date().toISOString(), tree }),
    );
    return file;
  }

  /** Workspace menu → Import… → `file` → Replace. */
  async function importFile(page, file) {
    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser", { timeout: 5000 }),
      (async () => {
        await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
        await page.getByRole("menuitem", { name: "Import…" }).click();
      })(),
    ]);
    await chooser.setFiles(file);
    const dialog = page.getByRole("dialog");
    await dialog.waitFor({ timeout: 3000 });
    await dialog.getByRole("button", { name: "Replace" }).click();
    await dialog.waitFor({ state: "detached", timeout: 2000 });
  }

  const titlesOf = (doc) => (doc?.tree.children ?? []).map((c) => c.title);

  /** The workspace menu's status line (both layouts; sync mode starts in `cards`, no top bar). */
  async function menuStatus(page) {
    await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
    const menu = page.getByRole("menu", { name: "Workspace menu" });
    await menu.waitFor({ timeout: 2000 });
    const text = await menu.innerText();
    await page.keyboard.press("Escape");
    return text.trim().split("\n").at(-1);
  }

  if (want("S6")) {
    for (const [id, levels, mode] of [
      ["S6a", "L0", "document mode"],
      ["S6b", "L0,L1,L2", "sync mode"],
    ]) {
      await stopFake();
      await startFake(levels, ["--features", "import"]);
      await seedFake();
      const P = await profile(id);
      const before = P.requests.length;
      await importFile(P.page, exportFileOf(`fxbe-${id}.json`));
      const posted = await waitFor(
        () => P.requests.find((r) => r.method === "POST" && r.path.endsWith("/import") && r.status),
        5000,
      );
      await sleep(1500);
      const saved = await waitFor(async () => (await menuStatus(P.page)) === "Saved", 5000, 500);
      const after = P.requests.slice(before).map((r) => `${r.method} ${r.path} ${r.status ?? "-"}`);
      const pushes = P.requests.slice(before).filter((r) => r.path.endsWith("/sync/push"));
      const doc = await serverDoc();
      await P.page.reload({ waitUntil: "load" });
      await settleStage(P.page);
      const shown = [await tileTitle(P.page, I1), await tileTitle(P.page, I2)];
      await R.check(
        `${id} ${mode}, features.import: Import sends one POST …/import (If-Match, 200) and no card mutations; the server holds the imported tree; Saved; a reload shows it`,
        () => ({
          ok:
            posted?.status === 200 &&
            /^".+"$/.test(posted.headers["if-match"] ?? "") &&
            pushes.length === 0 &&
            !!saved &&
            J(titlesOf(doc)) === J(["Imported one", "Imported two"]) &&
            J(shown) === J(["Imported one", "Imported two"]),
          detail: J({ requests: after, server: titlesOf(doc), shown, saved: !!saved }),
        }),
      );
      await P.context.close();
    }
  }
  await stopFake();

  if (want("E7")) {
    const grep = (args) => {
      try {
        return execFileSync("grep", args, { cwd: REPO, encoding: "utf8" });
      } catch (e) {
        return e.status === 1 ? "" : `grep failed: ${e.message}`;
      }
    };
    const fetches = grep([
      "-rnE",
      "fetch\\(|new EventSource",
      "chlorofil-os/src",
      "--include=*.ts",
      "--include=*.tsx",
    ])
      .split("\n")
      .filter((l) => l && !l.includes("src/core/browser/"));
    await R.check("E7a fetch( / new EventSource only in src/core/browser/", () => ({
      ok: fetches.length === 0,
      detail: J(fetches),
    }));
    const bare = grep([
      "-rnE",
      "from ['\"][^.]",
      "chlorofil-os/src/core/sync",
      "chlorofil-os/src/core/browser/http.ts",
      "chlorofil-os/src/core/contract",
    ]).trim();
    await R.check("E7b core/sync, browser/http.ts, core/contract: relative imports only", () => ({
      ok: bare === "",
      detail: bare.slice(0, 300),
    }));
  }

  consoleCheck(
    R,
    log.filter(
      (l) => !/Failed to load resource|ERR_CONNECTION_REFUSED|status of 4(04|12)/.test(l.text),
    ),
  );
  if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
  app.close();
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

await run("HTTP", httpStorageSuite);
await browser.close();
REPORT.finish();
