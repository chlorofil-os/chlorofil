/**
 * Backend, share (L4): grants, link tokens and read-only roles against the contract fake. Covers
 * plan Phase 8d (decisions 126–131), spec 06-persistence-sync §9.
 *
 * One browser; each block keeps its own contexts and seeds and starts the contract fake
 * (contract/fake/server.mjs) afresh on a free port with that block's levels and features. Every ID
 * carries the tag `SHARE` (the four backend suites share their IDs: E1, S1, C2, …), e.g. `SHARE W1`. A
 * throw that escapes the suite fails `SHARE setup/flow`. Needs the backend-dev build.
 * Usage: npm run test:e2e -- backend-share-criteria   (env: ONLY=SHARE E3,SHARE W1,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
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

const REPORT = createReporter("backend-share-criteria");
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
 * Phase 8d — share (L4). Exit criteria of plan phases 8b–8d, 8d 1–4. IDs:
 * E<n> = exit criterion n; S* = scope checks (inherited grant rows, link expiry, the read-only
 * dialog of a non-owner, the assistant path of `workspace.share.*`, a card made unreadable while
 * shown, two principals one after the other in one profile; plan decision 82). The suite starts
 * and stops the contract fake (contract/fake/server.mjs) itself on a free port: `--levels
 * L0,L1,L2,L3,L4` for E1–E3 and S6, `L0,L1,L2,L3` for E4. Profiles A (`user:a`, the owner: the
 * seed is written with its token) and B (`user:b`) are two browser contexts on the backend
 * variant built in development mode (test/e2e/out/builds/backend-dev, `?backend=&ws=&token=&poll=2`,
 * `window.__chlorofil.registry` for tool calls), served from a loopback port of its own
 * (Chromium local network access). The Share dialog is driven through the UI. W1 repeats the
 * owner's dialog (grant, create and revoke a link) in the Web Components shell: elements.html on
 * the dev server (BASE_URL) with `?backend=&ws=&token=user:a&poll=`, at L4.
 */
async function shareSuite() {
  const R = tagged("SHARE", (id) => true);
  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const FAKE = join(REPO, "contract", "fake", "server.mjs");
  const DIST = join(BUILDS, "backend-dev");
  const WC_PAGE = hostPage("wc");
  const WS = "8e5f1d2b-3c4d-4e5f-9a01-b2c3d4e5f6a7";
  const Z = "00000000-0000-4000-8000-0000000000b1";
  const Y = "00000000-0000-4000-8000-0000000000b2";
  const N = "00000000-0000-4000-8000-0000000000b3";
  const O = "00000000-0000-4000-8000-0000000000b4";
  const L4 = "L0,L1,L2,L3,L4";
  const L3 = "L0,L1,L2,L3";
  const POLL = 2;

  const app = await serveBuild(DIST);
  const port = await freePort();
  const FAKE_URL = `http://127.0.0.1:${port}`;
  let fakeLog = [];
  let fake = null;

  /** Starts the fake on `port` at `levels`; resolves once it listens. */
  function startFake(levels) {
    fakeLog = [];
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [FAKE, "--port", String(port), "--levels", levels]);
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
          card(Y, "Project Y", [card(N, "Spec", [], "note", { text: "spec text" })]),
        ]),
        card(O, "Other"),
      ],
    },
  };

  /** A request to the fake as `user` (`user:<name>` bearer token). */
  const api = (method, path, user = "a", body) =>
    fetch(`${FAKE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer user:${user}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });

  /** A fresh fake at `levels` holding the seed, created by user a (its owner at L4). */
  async function freshFake(levels) {
    await stopFake();
    await startFake(levels);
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

  /** The server's document as user a: `{ id: { title, data } }` for every card. */
  async function serverCards() {
    const res = await api("GET", `/workspaces/${WS}/document`);
    if (!res.ok) return null;
    const out = {};
    const walk = (n) => {
      out[n.id] = { title: n.title, data: n.data };
      n.children.forEach(walk);
    };
    walk((await res.json()).tree);
    return out;
  }

  const items = async (path, user = "a") => {
    const res = await api("GET", path, user);
    return res.ok ? (await res.json()).items : null;
  };

  const log = [];
  let n = 0;

  const urlFor = (user, hash = "") =>
    `${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=${POLL}${user ? `&token=user:${user}` : ""}${hash}`;

  /** Opens a page of `context` at `hash`; resolves once the registry and the stage are up. */
  async function openPage(context, name, user, hash = "") {
    const page = await context.newPage();
    captureConsole(page, log, `[${name}${++n}] `);
    if (process.env.DEBUG)
      page.on("console", (m) => console.log(`[${name}] ${m.type()} ${m.text()}`));
    await page.goto(urlFor(user, hash), { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    await page.locator("main").waitFor({ timeout: 5000 });
    return page;
  }

  /** A profile: its own context (own localStorage), clipboard permissions, user `user`. */
  async function profile(name, user, hash = "") {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await openPage(context, name, user, hash);
    return { name, user, context, page };
  }

  const call = registryCall({ raw: true });

  /** `registry.checkCall` in `page`: true, or the refusal's code. */
  const check = (page, tool, args) =>
    page.evaluate(
      ([t, a]) => {
        const r = window.__chlorofil.registry.checkCall(t, a, "ui");
        return r === true ? true : r.code;
      },
      [tool, args],
    );

  /** The profile's cards under `id` as `[{ id, title }]`. */
  const children = async (page, id = "root") =>
    ((await call(page, "workspace.card.list", { parentId: id })).data?.cards ?? []).map((c) => ({
      id: c.meta.id,
      title: c.meta.title,
    }));

  const stageId = (page) => page.locator("main").getAttribute("data-chlorofil-card");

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

  /** Focuses `id` in `page` and waits for the stage to show it. */
  async function focus(page, id) {
    await call(page, "workspace.nav.focus", { cardId: id });
    await waitFor(async () => (await stageId(page)) === id, 5000, 100);
  }

  /** Opens the Share dialog of the stage card through its toolbar button. */
  async function openShare(page, title) {
    await page.locator("main").getByRole("button", { name: "Share", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: `Share ${title}` });
    await dialog.waitFor({ timeout: 5000 });
    await dialog.getByText(/^Your role: /).waitFor({ timeout: 5000 });
    return dialog;
  }

  async function closeDialog(page) {
    await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached", timeout: 3000 });
  }

  let A = null;
  let B = null;
  let linkUrl = null;

  if (want("E1") || want("E2") || want("E3")) {
    await freshFake(L4);
    A = await profile("A", "a", `#/c/${Y}`);
    await waitFor(async () => (await stageId(A.page)) === Y, 5000);
  }

  if (want("E1")) {
    const dialog = await openShare(A.page, "Project Y");
    await dialog.getByLabel("Email", { exact: true }).fill("b@example.com");
    await dialog.getByLabel("Role", { exact: true }).selectOption("viewer");
    await dialog.getByRole("button", { name: "Add", exact: true }).click();
    const row = await waitFor(
      async () => (await dialog.getByRole("listitem", { name: "b@example.com" }).count()) === 1,
      5000,
    );
    const grants = await items(`/workspaces/${WS}/cards/${Y}/grants`);
    await closeDialog(A.page);

    B = await profile("B", "b");
    const top = await waitFor(async () => {
      const list = await children(B.page);
      return list.length === 1 && list[0].id === Y ? list : null;
    }, 10000);
    const root = (await call(B.page, "workspace.card.get", { cardId: "root" })).data?.meta;
    await R.check(
      "E1a A grants B viewer on Project Y (Share dialog, People → Add); B sees a synthetic root (the workspace title) containing only Project Y",
      () => ({
        ok:
          !!row &&
          grants?.some((g) => g.principal.email === "b@example.com" && g.role === "viewer") &&
          !!top &&
          root?.title === "Workspace",
        detail: J({
          row: !!row,
          grants: grants?.map((g) => [g.principal.email ?? g.principal.id, g.role]),
          top,
          root: root?.title,
        }),
      }),
    );

    const refusals = await waitFor(async () => {
      const r = {
        add: await check(B.page, "workspace.card.create", { parentId: Y }),
        rename: await check(B.page, "workspace.card.rename", { cardId: Y, title: "Mine" }),
        beginRename: await check(B.page, "ui.card.beginRename", { cardId: Y }),
        move: await check(B.page, "workspace.card.move", { cardId: N, newParentId: "root" }),
        movePicker: await check(B.page, "ui.movePicker.open", { cardId: Y }),
        delete: await check(B.page, "workspace.card.delete", { cardId: Y }),
      };
      return Object.values(r).every((v) => v === "readOnly") ? r : null;
    }, 10000);
    const tile = B.page.locator(`article[data-chlorofil-card="${Y}"]`);
    await tile.waitFor({ timeout: 5000 });
    const draggable = await tile.getAttribute("draggable");
    const tileTitleButtons = await tile.locator("[data-tile-title] button").count();
    await focus(B.page, Y);
    const addButton = B.page.locator("main").getByRole("button", { name: "Add card" }).first();
    const addDisabled = await addButton.getAttribute("aria-disabled");
    const shown = await addButton.isVisible();
    const headingButtons = await B.page.locator("main h1 button").count();
    await B.page.locator("main").getByRole("button", { name: "Card actions" }).first().click();
    const menu = B.page.getByRole("menu");
    await menu.waitFor({ timeout: 3000 });
    const item = (name) => menu.getByRole("menuitem", { name, exact: true });
    const menuState = {
      rename: await item("Rename").getAttribute("aria-disabled"),
      move: await item("Move to…").getAttribute("aria-disabled"),
      share: await item("Share…").count(),
      copyLink: await item("Copy link").count(),
    };
    await B.page.keyboard.press("Escape");
    await R.check(
      "E1b Add, Rename, Move and Delete on Project Y are disabled for B: tools refuse readOnly (rename, beginRename, move picker included); the tile is not draggable and its title not editable; the stage title is not editable; Add shown with aria-disabled; card menu Rename and Move to… disabled; menu row 3 is Share… (L4)",
      () => ({
        ok:
          !!refusals &&
          draggable === "false" &&
          tileTitleButtons === 0 &&
          addDisabled === "true" &&
          shown &&
          headingButtons === 0 &&
          menuState.rename === "true" &&
          menuState.move === "true" &&
          menuState.share === 1 &&
          menuState.copyLink === 0,
        detail: J({
          refusals,
          draggable,
          tileTitleButtons,
          addDisabled,
          shown,
          headingButtons,
          menuState,
        }),
      }),
    );

    await focus(B.page, N);
    const area = B.page.locator("main textarea").first();
    const readOnly = await area.evaluate((el) => el.readOnly);
    await area.click();
    await B.page.keyboard.type(" typed by B");
    await sleep(1500);
    const local = (await call(B.page, "workspace.card.get", { cardId: N })).data?.data?.text;
    const server = (await serverCards())?.[N]?.data?.text;
    await R.check(
      "E1c typing in Project Y's note in B does not persist (read-only textarea; B's state and the server keep the text)",
      () => ({
        ok: readOnly && local === "spec text" && server === "spec text",
        detail: J({ readOnly, local, server }),
      }),
    );
  }

  if (want("E2")) {
    const dialog = await openShare(A.page, "Project Y");
    await dialog.getByLabel("Link role", { exact: true }).selectOption("editor");
    await dialog.getByRole("button", { name: "Create link", exact: true }).click();
    const input = dialog.getByLabel("New link", { exact: true });
    await input.waitFor({ timeout: 5000 });
    linkUrl = await input.inputValue();
    const clip = await A.page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
    const token = /#\/s\/([^/?#]+)$/.exec(linkUrl ?? "")?.[1];
    B ??= await profile("B", "b");
    await B.page.close();
    const landed = await openPage(B.context, "B", "b", `#/s/${token}`);
    const hash = await waitFor(async () => {
      const h = await landed.evaluate(() => location.hash);
      return h === `#/w/${WS}/c/${Y}` && (await stageId(landed)) === Y ? h : null;
    }, 15000);
    const renamable = await waitFor(
      async () =>
        (await check(landed, "workspace.card.rename", { cardId: Y, title: "x" })) === true,
      10000,
    );
    const renamed = await call(landed, "workspace.card.rename", {
      cardId: Y,
      title: "Project Y by B",
    });
    const saved = await waitFor(
      async () => (await serverCards())?.[Y]?.title === "Project Y by B",
      10000,
    );
    await R.check(
      "E2a A creates an editor link on Project Y; B opens the copied #/s/<token> URL: lands on Project Y, the URL becomes #/w/<ws>/c/<uuid>, B can rename (the server has it)",
      () => ({
        ok:
          !!token &&
          linkUrl === `${app.url}#/s/${token}` &&
          clip === linkUrl &&
          !!hash &&
          !!renamable &&
          !renamed.isError &&
          !!saved,
        detail: J({
          linkUrl,
          clip: clip === linkUrl,
          hash,
          renamable: !!renamable,
          renamed: renamed.text,
          saved: !!saved,
        }),
      }),
    );

    await dialog.getByRole("button", { name: "Revoke", exact: true }).first().click();
    const revoked = await waitFor(
      async () => (await items(`/workspaces/${WS}/cards/${Y}/links`))?.length === 0,
      5000,
    );
    await closeDialog(A.page);
    await landed.close();
    const again = await openPage(B.context, "B", "b", `#/s/${token}`);
    const expired = await waitFor(
      async () => (await again.locator("body").innerText()).includes("This link has expired"),
      10000,
      100,
    );
    const after = await again.evaluate(() => location.hash);
    await R.check(
      'E2b A revokes the link; B opening it again sees "This link has expired" and focus goes to root (#/w/<ws>)',
      () => ({
        ok: !!revoked && !!expired && after === `#/w/${WS}`,
        detail: J({ revoked: !!revoked, expired: !!expired, hash: after }),
      }),
    );
  }

  if (want("E3")) {
    await focus(A.page, "root");
    const dialog = await openShare(A.page, "Workspace");
    const own = dialog.getByRole("listitem", { name: "a", exact: true });
    await own.waitFor({ timeout: 5000 });
    await own.getByRole("button", { name: "Remove", exact: true }).click();
    const removeMsg = await waitFor(
      async () => (await dialog.getByRole("alert").innerText()).trim(),
      5000,
    );
    await own.getByLabel("Role of a", { exact: true }).selectOption("editor");
    const downgradeMsg = await waitFor(
      async () => (await dialog.getByRole("alert").innerText()).trim(),
      5000,
    );
    const shownRole = await waitFor(async () => {
      const v = await own.getByLabel("Role of a", { exact: true }).inputValue();
      return v === "owner" ? v : null;
    }, 5000);
    const grants = await items(`/workspaces/${WS}/cards/root/grants`);
    const owners = grants?.filter((g) => g.role === "owner").map((g) => g.principal.id);
    const message = "The workspace needs at least one owner.";
    await R.check(
      "E3 A tries to remove (and to downgrade) the workspace's only owner grant: the dialog shows the last-owner message and nothing changes",
      () => ({
        ok:
          removeMsg === message &&
          downgradeMsg === message &&
          shownRole === "owner" &&
          J(owners) === J(["a"]),
        detail: J({ removeMsg, downgradeMsg, shownRole, owners }),
      }),
    );
    await closeDialog(A.page);
  }

  if (want("S1") && A) {
    await focus(A.page, N);
    const dialog = await openShare(A.page, "Spec");
    const rowB = dialog.getByRole("listitem", { name: "b@example.com", exact: true });
    const rowA = dialog.getByRole("listitem", { name: "a", exact: true });
    await rowB.waitFor({ timeout: 5000 });
    const rows = {
      b: (await rowB.innerText()).includes("from Project Y"),
      a: (await rowA.innerText()).includes("from Workspace"),
      bSelect: await rowB.getByLabel("Role of b@example.com", { exact: true }).isDisabled(),
      bRemove: await rowB.getByRole("button", { name: "Remove", exact: true }).isDisabled(),
    };
    await closeDialog(A.page);
    await R.check(
      'S1 inherited grant rows: the Share dialog of Spec (inside Project Y) lists B\'s grant "from Project Y" and A\'s "from Workspace", not editable there (role select and Remove disabled)',
      () => ({ ok: Object.values(rows).every(Boolean), detail: J(rows) }),
    );
  }

  if (want("S2") && A) {
    await focus(A.page, Y);
    const dialog = await openShare(A.page, "Project Y");
    const tomorrow = await A.page.evaluate(() => {
      const d = new Date(Date.now() + 86400000);
      const pad = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    });
    await dialog.getByLabel("Link role", { exact: true }).selectOption("viewer");
    await dialog.getByLabel("Expires (optional)", { exact: true }).fill(tomorrow);
    await dialog.getByRole("button", { name: "Create link", exact: true }).click();
    await dialog.getByLabel("New link", { exact: true }).waitFor({ timeout: 5000 });
    const row = await waitFor(async () => {
      const texts = await dialog.getByRole("listitem").allInnerTexts();
      return texts.find((t) => t.startsWith("Viewer · Expires ")) ?? null;
    }, 5000);
    const listed = await items(`/workspaces/${WS}/cards/${Y}/links`);
    const expiresAt = listed?.find((l) => l.role === "viewer")?.expiresAt ?? null;
    const local = expiresAt
      ? await A.page.evaluate((iso) => {
          const d = new Date(iso);
          const pad = (n) => String(n).padStart(2, "0");
          return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }, expiresAt)
      : null;
    await closeDialog(A.page);
    const res = await api("POST", `/workspaces/${WS}/cards/${Y}/links`, "a", {
      role: "editor",
      expiresAt: new Date(Date.now() + 1500).toISOString(),
    });
    const short = res.ok ? (await res.json()).token : null;
    await sleep(2500);
    const page = await openPage(B.context, "B", "b", `#/s/${short}`);
    const expired = await waitFor(
      async () => (await page.locator("body").innerText()).includes("This link has expired"),
      10000,
      100,
    );
    const role = await check(page, "workspace.card.rename", { cardId: Y, title: "x" });
    await page.close();
    await R.check(
      'S2 link expiry: a link created with an expiry date is listed "Viewer · Expires <date>" (the server has the end of that local day); a link redeemed after its expiresAt shows "This link has expired" and gives no role',
      () => ({
        ok: !!row && local === `${tomorrow}T23:59` && !!short && !!expired && role === "readOnly",
        detail: J({ row, expiresAt, local, tomorrow, expired: !!expired, role }),
      }),
    );
  }

  if (want("S3") && B) {
    const made = await api("POST", `/workspaces/${WS}/cards/${Y}/links`, "a", { role: "viewer" });
    B.page = await openPage(B.context, "B", "b", `#/c/${Y}`);
    await waitFor(async () => (await stageId(B.page)) === Y, 10000);
    const dialog = await openShare(B.page, "Project Y");
    await dialog
      .getByRole("listitem", { name: "b@example.com", exact: true })
      .waitFor({ timeout: 5000 });
    const text = await dialog.innerText();
    const removes = dialog.getByRole("button", { name: "Remove", exact: true });
    const revokes = dialog.getByRole("button", { name: "Revoke", exact: true });
    const state = {
      role: text.includes("Your role: Viewer"),
      ownersOnly: text.includes("Only owners can change who has access."),
      email: await dialog.getByLabel("Email", { exact: true }).count(),
      create: await dialog.getByRole("button", { name: "Create link", exact: true }).count(),
      removes: await removes.count(),
      removesDisabled: (await Promise.all((await removes.all()).map((b) => b.isDisabled()))).every(
        Boolean,
      ),
      revokes: await revokes.count(),
      revokesDisabled: (await Promise.all((await revokes.all()).map((b) => b.isDisabled()))).every(
        Boolean,
      ),
      copyLink: await dialog.getByRole("button", { name: "Copy link", exact: true }).count(),
    };
    await closeDialog(B.page);
    await R.check(
      'S3 the Share dialog for a non-owner (B, viewer on Project Y) is read-only: "Your role: Viewer", "Only owners can change who has access.", no Add form, no Create link, Remove and Revoke disabled, Copy link offered',
      () => ({
        ok:
          state.role &&
          state.ownersOnly &&
          state.email === 0 &&
          state.create === 0 &&
          state.removes >= 1 &&
          state.removesDisabled &&
          made.status === 201 &&
          state.revokes >= 1 &&
          state.revokesDisabled &&
          state.copyLink === 1,
        detail: J(state),
      }),
    );
  }

  if (want("S4") && A) {
    await focus(A.page, "root");
    const listed = await A.page.evaluate(() =>
      window.__chlorofil.registry
        .listTools("assistant")
        .map((t) => t.name)
        .filter((n) => n.includes("share")),
    );
    const granted = await call(
      A.page,
      "workspace.share.grant",
      { cardId: O, email: "c@example.com", role: "editor" },
      "assistant",
    );
    const onServer = (await items(`/workspaces/${WS}/cards/${O}/grants`))?.find(
      (g) => g.principal.email === "c@example.com",
    );
    const link = await call(
      A.page,
      "workspace.share.createLink",
      { cardId: O, role: "viewer" },
      "assistant",
    );
    const pending = call(
      A.page,
      "workspace.share.revoke",
      { cardId: O, grantId: granted.data?.id ?? "-" },
      "assistant",
    );
    const allow = A.page.getByRole("dialog").getByRole("button", { name: "Allow", exact: true });
    const asked = await allow.click({ timeout: 3000 }).then(
      () => true,
      () => false,
    );
    const revoked = await pending;
    const after = await items(`/workspaces/${WS}/cards/${O}/grants`);
    const refused = await call(
      A.page,
      "workspace.share.grant",
      { cardId: O, role: "viewer" },
      "assistant",
    );
    await R.check(
      "S4 assistant path: the assistant sees workspace.share.grant / .revoke / .createLink (not ui.share.open); grant reaches the server, createLink returns a #/s/<token> URL, revoke asks for confirmation (destructive) then removes the grant; a grant without email or userId is refused",
      () => ({
        ok:
          J([...listed].sort()) ===
            J([
              "workspace.share.copyLink",
              "workspace.share.createLink",
              "workspace.share.grant",
              "workspace.share.revoke",
            ]) &&
          !granted.isError &&
          onServer?.role === "editor" &&
          !link.isError &&
          /#\/s\/[^/]+$/.test(link.data?.url ?? "") &&
          asked &&
          !revoked.isError &&
          !after?.some((g) => g.principal.email === "c@example.com") &&
          refused.isError,
        detail: J({
          listed,
          granted: granted.data,
          onServer: onServer?.role,
          url: link.data?.url,
          asked,
          revoked: revoked.text,
          left: after?.length,
          refused: refused.text,
        }),
      }),
    );
  }

  if (want("S5") && A && B) {
    const grant = (await items(`/workspaces/${WS}/cards/${Y}/grants`))?.find(
      (g) => g.principal.email === "b@example.com",
    );
    const before = await children(B.page);
    const t0 = Date.now();
    const res = await api("DELETE", `/workspaces/${WS}/cards/${Y}/grants/${grant?.id ?? "-"}`);
    const gone = await waitFor(async () => {
      const list = await children(B.page);
      return list.length === 0 && (await stageId(B.page)) === "root" ? list : null;
    }, 15000);
    const secs = Math.round((Date.now() - t0) / 100) / 10;
    await R.check(
      `S5 A removes B's grant on Project Y while B shows it: within a few poll ticks (${POLL}s) B's focused card answers no role, B drops it (re-reads the workspace) and shows the empty synthetic root`,
      () => ({
        ok: before.some((c) => c.id === Y) && res.status === 204 && !!gone,
        detail: J({ before, status: res.status, gone: !!gone, secs }),
      }),
    );
  }

  for (const p of [A, B]) if (p) await p.context.close();

  if (want("S6")) {
    await freshFake(L4);
    const granted = await api("POST", `/workspaces/${WS}/cards/${Y}/grants`, "a", {
      principal: { kind: "user", id: "b" },
      role: "editor",
    });
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const cacheEntries = (page) =>
      page.evaluate(async () => {
        const local = Object.keys(localStorage)
          .filter((k) => k.startsWith("chlorofil:cache:"))
          .map((k) => ({ key: k, a: (localStorage.getItem(k) ?? "").includes("Client Z") }));
        const names = (await indexedDB.databases()).map((d) => d.name);
        if (!names.includes("chlorofil-cache")) return local;
        const scopes = await new Promise((resolve) => {
          const seen = new Map();
          const open = indexedDB.open("chlorofil-cache");
          open.onerror = () => resolve(seen);
          open.onsuccess = () => {
            const db = open.result;
            const cursor = db.transaction("records").objectStore("records").openCursor();
            cursor.onsuccess = () => {
              const at = cursor.result;
              if (!at) {
                db.close();
                resolve(seen);
                return;
              }
              const a = JSON.stringify(at.value ?? null).includes("Client Z");
              seen.set(at.key[0], (seen.get(at.key[0]) ?? false) || a);
              at.continue();
            };
            cursor.onerror = () => {
              db.close();
              resolve(seen);
            };
          };
        });
        return [...local, ...[...scopes].map(([key, a]) => ({ key, a }))];
      });
    const pageA = await openPage(context, "A", "a");
    const sawAll = await waitFor(async () => {
      const ids = (await children(pageA)).map((c) => c.id);
      return ids.includes(Z) && ids.includes(O);
    }, 10000);
    const renamed = await call(pageA, "workspace.card.rename", { cardId: O, title: "Other by A" });
    const auditKeys = (page) =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((k) => k.startsWith("chlorofil:audit:")),
      );
    const auditA = await waitFor(async () => {
      const keys = await auditKeys(pageA);
      return keys.length > 0 ? keys : null;
    }, 5000);
    const cachedA = await waitFor(async () => {
      const entries = await cacheEntries(pageA);
      return entries.some((e) => e.a) ? entries : null;
    }, 10000);
    await pageA.close();

    const pageB = await context.newPage();
    captureConsole(pageB, log, `[B${++n}] `);
    await pageB.addInitScript(() => {
      window.__sawA = false;
      new MutationObserver(() => {
        if (document.body?.textContent?.includes("Client Z")) window.__sawA = true;
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await pageB.goto(urlFor("b"), { waitUntil: "load" });
    await pageB.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    const onlyY = await waitFor(async () => {
      const list = await children(pageB);
      return list.length === 1 && list[0].id === Y ? list : null;
    }, 10000);
    await sleep(POLL * 1000 + 500);
    const after = await children(pageB);
    const z = await call(pageB, "workspace.card.get", { cardId: Z });
    const sawA = await pageB.evaluate(() => window.__sawA);
    const cachedB = await cacheEntries(pageB);
    const historyB = (await call(pageB, "workspace.history.list", {})).data?.entries ?? null;
    const undoB = await check(pageB, "workspace.undo", {});
    const auditB = await auditKeys(pageB);
    const keysA = (cachedA ?? []).map((e) => e.key).filter((k) => !k.endsWith(":principal"));
    await R.check(
      "S6 one browser profile, A then B (editor on Project Y): B never shows A's cards (Client Z, Other), the cache and audit log are per principal and A's are deleted when B boots; B's history lists none of A's calls and undo is refused",
      () => ({
        ok:
          granted.status === 201 &&
          !!sawAll &&
          !!cachedA &&
          !!onlyY &&
          after.length === 1 &&
          after[0].id === Y &&
          z.isError &&
          !sawA &&
          keysA.length > 0 &&
          keysA.every((k) => !cachedB.some((e) => e.key === k)) &&
          cachedB.every((e) => !e.a) &&
          cachedB.some((e) => !e.key.endsWith(":principal")) &&
          !renamed.isError &&
          !!auditA &&
          auditA.every((k) => !auditB.includes(k)) &&
          Array.isArray(historyB) &&
          historyB.length === 0 &&
          undoB !== true,
        detail: J({
          granted: granted.status,
          sawAll,
          cachedA,
          onlyY,
          after,
          sawA,
          cachedB,
          auditA,
          auditB,
          historyB,
          undoB,
        }),
      }),
    );
    await context.close();
  }

  if (want("W1")) {
    await freshFake(L4);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: ["clipboard-read", "clipboard-write"],
    });
    try {
      const page = await context.newPage();
      captureConsole(page, log, `[W${++n}] `);
      await page.goto(
        `${BASE_URL}${WC_PAGE}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=${POLL}&token=user:a#/c/${Y}`,
        { waitUntil: "load" },
      );
      await page.waitForFunction(
        () => !!document.querySelector("chlorofil-workspace")?.commands,
        null,
        { timeout: 15000 },
      );
      await waitFor(async () => (await stageId(page)) === Y, 10000, 100);
      const dialog = await openShare(page, "Project Y");
      const role = (await dialog.getByText(/^Your role: /).innerText()).trim();
      await dialog.getByLabel("Email", { exact: true }).fill("b@example.com");
      await dialog.getByLabel("Role", { exact: true }).selectOption("viewer");
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
      const row = await waitFor(
        async () => (await dialog.getByRole("listitem", { name: "b@example.com" }).count()) === 1,
        5000,
      );
      const grants = await items(`/workspaces/${WS}/cards/${Y}/grants`);
      await dialog.getByLabel("Link role", { exact: true }).selectOption("editor");
      await dialog.getByRole("button", { name: "Create link", exact: true }).click();
      const input = dialog.getByLabel("New link", { exact: true });
      await input.waitFor({ timeout: 5000 });
      const link = await input.inputValue();
      const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
      const links = await items(`/workspaces/${WS}/cards/${Y}/links`);
      await dialog.getByRole("button", { name: "Revoke", exact: true }).first().click();
      const revoked = await waitFor(
        async () => (await items(`/workspaces/${WS}/cards/${Y}/links`))?.length === 0,
        5000,
      );
      await closeDialog(page);
      await R.check(
        'W1 Web Components shell (elements.html with ?backend=&token=) against the fake at L4: the stage toolbar\'s Share opens the Share dialog of Project Y ("Your role: Owner"); People → Add grants b@example.com viewer (the row shows, the server has the grant); Create link (editor) shows and copies a #/s/<token> URL the server lists; Revoke removes it; Close closes',
        () => ({
          ok:
            role === "Your role: Owner" &&
            !!row &&
            grants?.some((g) => g.principal.email === "b@example.com" && g.role === "viewer") &&
            /#\/s\/[^/?#]+$/.test(link) &&
            clip === link &&
            links?.length === 1 &&
            links[0].role === "editor" &&
            !!revoked,
          detail: J({
            role,
            row: !!row,
            grants: grants?.map((g) => [g.principal.email ?? g.principal.id, g.role]),
            link,
            clip: clip === link,
            links: links?.map((l) => l.role),
            revoked: !!revoked,
          }),
        }),
      );
    } catch (e) {
      R.record("W1 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await context.close();
    }
  }

  if (want("W2")) {
    await freshFake(L4);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      captureConsole(page, log, `[W${++n}] `);
      await page.goto(
        `${BASE_URL}${WC_PAGE}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=${POLL}&token=user:a#/c/${Y}`,
        { waitUntil: "load" },
      );
      await page.waitForFunction(
        () => !!document.querySelector("chlorofil-workspace")?.commands,
        null,
        { timeout: 15000 },
      );
      await waitFor(async () => (await stageId(page)) === Y, 10000, 100);
      const dialog = await openShare(page, "Project Y");
      await dialog.getByLabel("Email", { exact: true }).fill("b@example.com");
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
      const role = dialog.getByRole("listitem", { name: "b@example.com" }).locator("select");
      await role.waitFor({ timeout: 5000 });
      await role.focus();
      await role.selectOption("editor");
      const changed = await waitFor(
        async () =>
          (await items(`/workspaces/${WS}/cards/${Y}/grants`))?.some(
            (g) => g.principal.email === "b@example.com" && g.role === "editor",
          ),
        5000,
      );
      const kept = await waitFor(
        () => role.evaluate((el) => el.value === "editor" && el.getRootNode().activeElement === el),
        3000,
      );
      await R.check(
        "W2 Web Components shell: a person's role select keeps keyboard focus when its change draws the Share dialog again",
        () => ({ ok: !!changed && !!kept, detail: J({ changed: !!changed, kept: !!kept }) }),
      );
    } catch (e) {
      R.record("W2 setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
      if (process.env.DEBUG) console.log(e);
    } finally {
      await context.close();
    }
  }

  if (want("E4")) {
    await freshFake(L3);
    const C = await profile("A", "a", `#/c/${Y}`);
    await waitFor(async () => (await stageId(C.page)) === Y, 5000);
    await C.page.evaluate(() => navigator.clipboard.writeText(""));
    const button = C.page
      .locator("main")
      .getByRole("button", { name: "Share", exact: true })
      .first();
    await button.click();
    const label = await waitFor(
      () => C.page.locator("main").getByRole("button", { name: "Link copied" }).count(),
      2000,
      50,
    );
    const clip = await C.page.evaluate(() =>
      navigator.clipboard.readText().catch((e) => `ERR ${e}`),
    );
    const dialogs = await C.page.getByRole("dialog").count();
    await C.page.locator("main").getByRole("button", { name: "Card actions" }).first().click();
    const menu = C.page.getByRole("menu");
    await menu.waitFor({ timeout: 3000 });
    const menuLink = {
      copyLink: await menu.getByRole("menuitem", { name: "Copy link", exact: true }).count(),
      share: await menu.getByRole("menuitem", { name: "Share…", exact: true }).count(),
    };
    await C.page.keyboard.press("Escape");
    const shareCalls = fakeLog.filter((l) => /\/(permissions|grants|links)/.test(l));
    await R.check(
      'E4 fake at L3 (no L4): Share copies the card link as without a backend (clipboard = <origin><path>#/w/<ws>/c/<uuid>, "Link copied", no dialog, no share request; card menu row 3 is Copy link)',
      () => ({
        ok:
          clip === `${app.url}#/w/${WS}/c/${Y}` &&
          !!label &&
          dialogs === 0 &&
          shareCalls.length === 0 &&
          menuLink.copyLink === 1 &&
          menuLink.share === 0,
        detail: J({ clip, label: !!label, dialogs, shareCalls, menuLink }),
      }),
    );
    await C.context.close();
  }

  await stopFake();

  consoleCheck(
    R,
    log.filter(
      (l) =>
        !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12)/.test(
          l.text,
        ),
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

await run("SHARE", shareSuite);
await browser.close();
REPORT.finish();
