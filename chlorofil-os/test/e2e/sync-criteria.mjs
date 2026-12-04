/**
 * Phase 8c — sync engine (L2/L3). Exit criteria of plan phases 8b–8d, 8c
 * 1–10 (10: a 2,000-card workspace loads, zooms and drops no keystroke). IDs: E<n> = exit
 * criterion n; S* = scope checks (two trash cards meeting by sync, spec 06-persistence-sync §7 step
 * 7; the stream ticket of a bearer-auth backend, `--auth bearer`). E7's fake cuts the push response
 * off after its headers, so the engine's own retry runs (Chromium resends only a request whose
 * connection closed before any response). The profiles poll every `POLL` seconds (`pollSeconds`).
 * The suite starts and stops the contract fake (contract/fake/server.mjs, `--levels L0,L1,L2,L3`)
 * itself on a free port and reseeds it per block; profiles A and B are two browser contexts on the
 * backend variant built in development mode (test/e2e/out/builds/backend-dev, `?backend=&ws=&poll=`,
 * `window.__chlorofil.registry` for tool calls), served from a loopback port of its own (Chromium
 * local network access). "B offline" is `context.setOffline(true)`; "stop the fake" stops the
 * process (a restarted fake has lost the workspace and every checkpoint). C* = the device cache in
 * IndexedDB and the 401 link (decisions 268, 272): C1 no size warning with a backend, C2 a reload
 * offline of a workspace over localStorage's quota resumes its pending outbox, C3 a failed cache
 * write shows its banner (the page's `IDBObjectStore.put` throws while `window.__refuseCache`), C4
 * a cookie-auth client links the cookie scheme's `loginUrl` on a 401 (`&cookie`: `credentials:
 * "include"`; the capabilities and the pull are rewritten by `context.route`).
 * Usage: npm run test:e2e -- sync-criteria   (env: ONLY=E1,E2,...,C1, DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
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

const R = createReporter("sync-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const FAKE = join(REPO, "contract", "fake", "server.mjs");
const DIST = join(BUILDS, "backend-dev");
const WS = "7d4e0c1a-2b3c-4d5e-8f90-a1b2c3d4e5f6";
const X = "00000000-0000-4000-8000-0000000000a1";
const Y = "00000000-0000-4000-8000-0000000000a2";
const Z = "00000000-0000-4000-8000-0000000000a3";
const P = "00000000-0000-4000-8000-0000000000a4";
const N = "00000000-0000-4000-8000-0000000000a5";
const LEVELS = "L0,L1,L2,L3";
/** The profiles' poll interval in seconds (`pollSeconds`; the default is 30). */
const POLL = 5;
/** Bearer tokens of the fake's users (`--auth bearer`); null = no auth. */
let auth = null;
const authHeaders = (user = "a") => (auth ? { Authorization: `Bearer user:${user}` } : {});

/* ------------------------------------------------------------------ the fake */

const app = await serveBuild(DIST);
const port = await freePort();
const FAKE_URL = `http://127.0.0.1:${port}`;
let fakeLog = [];
let fake = null;

/** Starts the fake on `port` (levels L0–L3); resolves once it listens. */
function startFake(extra = []) {
  fakeLog = [];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      FAKE,
      "--port",
      String(port),
      "--levels",
      LEVELS,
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

const card = (id, title, type = "container", data = {}) => ({
  id,
  title,
  type,
  data,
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
    children: [
      card(X, "Xray"),
      card(Y, "Yankee"),
      card(Z, "Zulu"),
      card(P, "Papa"),
      card(N, "Notes", "note", { text: "start" }),
    ],
  },
};

/** Creates the workspace document `seed` on the (empty) fake. */
async function seedFake(seed = SEED) {
  const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "If-None-Match": "*", ...authHeaders() },
    body: J(seed),
  });
  if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
}

/** A fresh fake (levels L0–L3, `extra` flags) holding `seed`; `--auth bearer` sets `auth`. */
async function freshFake(extra = [], seed = SEED) {
  await stopFake();
  auth = extra.includes("--auth") ? "bearer" : null;
  await startFake(extra);
  await seedFake(seed);
}

/** The server's tree as `{ id, title, data?, children }` (notes carry their data). */
async function serverTree() {
  const res = await fetch(`${FAKE_URL}/workspaces/${WS}/document`, { headers: authHeaders() });
  if (!res.ok) return null;
  const strip = (n) => ({
    id: n.id,
    title: n.title,
    ...(n.type === "note" ? { data: n.data } : {}),
    children: n.children.map(strip),
  });
  return strip((await res.json()).tree).children;
}

/* ------------------------------------------------------------------ the browser */

const log = [];
const browser = await launch();
let n = 0;

/**
 * A profile on the backend-dev build: its own context (own localStorage), every request to the
 * fake recorded as `{ at, method, path, query, type, status?, req }` (preflights excluded), every
 * `chlorofil-sync-status` detail in `window.__syncLog`. The layout is set to classic so the sync
 * indicator is in the top bar (spec 05-shell §1.2). With `auth` the profile is user `name` (lower
 * case). `setup(context)` runs before the page opens (routes, init scripts); `query` is added to
 * the page URL.
 */
async function profile(name, { setup, query = "" } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (setup) await setup(context);
  await context.addInitScript(() => {
    window.__syncLog = [];
    document.addEventListener(
      "chlorofil-sync-status",
      (e) => window.__syncLog.push(e.detail),
      true,
    );
  });
  const page = await context.newPage();
  captureConsole(page, log, `[${name}${++n}] `);
  if (process.env.DEBUG)
    page.on("console", (m) => console.log(`[${name}] ${m.type()} ${m.text()}`));
  const requests = [];
  page.on("request", (req) => {
    if (!req.url().startsWith(FAKE_URL) || req.method() === "OPTIONS") return;
    const url = new URL(req.url());
    requests.push({
      at: Date.now(),
      method: req.method(),
      path: url.pathname,
      query: url.search,
      type: req.resourceType(),
      req,
    });
  });
  page.on("response", (res) => {
    const entry = requests.find((r) => r.req === res.request());
    if (entry) entry.status = res.status();
  });
  const token = auth ? `&token=user:${name.toLowerCase()}` : "";
  await page.goto(
    `${app.url}?backend=${encodeURIComponent(FAKE_URL)}&ws=${WS}&poll=${POLL}${token}${query}`,
    {
      waitUntil: "load",
    },
  );
  await page.waitForFunction(
    () => !!window.__chlorofil?.registry?.listTools("ui").some((t) => t.name === "ui.layout.set"),
    null,
    { timeout: 10000 },
  );
  await call(page, "ui.layout.set", { layout: "classic" });
  await page.locator("main").waitFor({ timeout: 5000 });
  return { name, context, page, requests };
}

/** A registry tool call in `page`, caller `ui`. */
const call = registryCall({ raw: true });

/** The profile's tree under the root as `{ id, title, data?, children }` (tool calls). */
const tree = (page) =>
  page.evaluate(async () => {
    const reg = window.__chlorofil.registry;
    const walk = async (id) => {
      const r = await reg.callTool("workspace.card.list", { parentId: id }, "ui");
      const cards = r.structuredContent?.cards ?? [];
      const out = [];
      for (const c of cards) {
        const m = c.meta;
        const got =
          m.type === "note"
            ? (await reg.callTool("workspace.card.get", { cardId: m.id }, "ui")).structuredContent
            : null;
        out.push({
          id: m.id,
          title: m.title,
          ...(got ? { data: got.data } : {}),
          children: await walk(m.id),
        });
      }
      return out;
    };
    return walk("root");
  });

const noteText = async (page, id) =>
  (await call(page, "workspace.card.get", { cardId: id })).data?.data?.text;
const statuses = (page) => page.evaluate(() => window.__syncLog);
const lastStatus = async (page) => (await statuses(page)).at(-1) ?? null;
const bodyText = (page) => page.locator("body").innerText();
const topBar = (page) => page.locator("header").first().innerText();
const goOnline = (page) => page.evaluate(() => window.dispatchEvent(new Event("online")));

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

/** Waits until both profiles hold the same tree (and, if given, `check(tree)` holds). */
const converge = (A, B, timeout, check = () => true) =>
  waitFor(async () => {
    const [a, b] = [await tree(A.page), await tree(B.page)];
    return J(a) === J(b) && check(a) ? a : null;
  }, timeout);

const find = (nodes, id) => {
  for (const node of nodes ?? []) {
    if (node.id === id) return node;
    const inner = find(node.children, id);
    if (inner) return inner;
  }
  return null;
};
const parentOf = (nodes, id, parent = "root") => {
  for (const node of nodes ?? []) {
    if (node.id === id) return parent;
    const inner = parentOf(node.children, id, node.id);
    if (inner) return inner;
  }
  return null;
};

/** Two fresh profiles on a fresh fake (`extra` flags); the stream of each is open. */
async function pair(extra = []) {
  await freshFake(extra);
  const A = await profile("A");
  const B = await profile("B");
  await waitFor(
    () => [A, B].every((p) => p.requests.some((r) => r.path.endsWith("/sync/stream") && r.status)),
    5000,
  );
  return { A, B };
}

async function closeAll(...profiles) {
  for (const p of profiles) await p.context.close();
}

if (want("E1")) {
  const { A, B } = await pair();
  const before = B.requests.length;
  await call(A.page, "workspace.card.setData", { cardId: N, data: { text: "edited by A" } });
  const t0 = Date.now();
  const seen = await waitFor(async () => (await noteText(B.page, N)) === "edited by A", 5000, 100);
  const ms = Date.now() - t0;
  await R.check("E1a A edits a note; B shows the change within 2s without reload", () => ({
    ok: !!seen && ms <= 2000,
    detail: J({ seen: !!seen, ms }),
  }));
  await sleep(POLL * 1000 + 2000);
  const streams = B.requests.filter((r) => r.path.endsWith("/sync/stream"));
  const later = B.requests.slice(before).filter((r) => r.method === "GET");
  await R.check(
    `E1b B's network: one text/event-stream request (eventsource) and no polling (no GET in ${POLL + 2}s, > the ${POLL}s poll interval)`,
    () => ({
      ok: streams.length === 1 && streams[0].type === "eventsource" && later.length === 0,
      detail: J({
        streams: streams.map((r) => r.type),
        gets: later.map((r) => `${r.path}${r.query}`),
      }),
    }),
  );
  await closeAll(A, B);
}

if (want("E2")) {
  const { A, B } = await pair();
  await stopFake();
  await call(A.page, "workspace.card.rename", { cardId: X, title: "Xray offline A" });
  await call(B.page, "workspace.card.setData", { cardId: N, data: { text: "note offline B" } });
  const pending = await waitFor(
    async () => (await topBar(A.page)).includes("Offline — 1 change pending"),
    5000,
  );
  await startFake();
  const t0 = Date.now();
  await goOnline(A.page);
  await goOnline(B.page);
  const both = await converge(
    A,
    B,
    60000,
    (t) => find(t, X)?.title === "Xray offline A" && find(t, N)?.data?.text === "note offline B",
  );
  const secs = Math.round((Date.now() - t0) / 100) / 10;
  const conflicted = [...(await statuses(A.page)), ...(await statuses(B.page))].some(
    (s) => s.conflicts.length > 0,
  );
  const server = await serverTree();
  await R.check(
    "E2 fake stopped; A renames X, B edits N's note; restart (the fake lost the workspace): both converge within 60s with both changes, no conflict",
    () => ({
      ok:
        !!pending &&
        !!both &&
        !conflicted &&
        find(server, X)?.title === "Xray offline A" &&
        find(server, N)?.data?.text === "note offline B",
      detail: J({ pending: !!pending, both: !!both, secs, conflicted, server: !!server }),
    }),
  );
  await closeAll(A, B);
}

if (want("E3")) {
  const { A, B } = await pair();
  await A.context.setOffline(true);
  await B.context.setOffline(true);
  await call(A.page, "workspace.card.setData", { cardId: N, data: { text: "A's version" } });
  await call(B.page, "workspace.card.setData", { cardId: N, data: { text: "B's version" } });
  await sleep(1500);
  await A.context.setOffline(false);
  await goOnline(A.page);
  await waitFor(async () => (await lastStatus(A.page))?.state === "saved", 10000);
  await B.context.setOffline(false);
  await goOnline(B.page);
  const conflict = await waitFor(
    async () =>
      (await topBar(B.page)).includes("1 conflict") ||
      (await topBar(A.page)).includes("1 conflict"),
    15000,
  );
  const who = (await topBar(B.page)).includes("1 conflict") ? B : A;
  await who.page.getByRole("button", { name: "1 conflict", exact: true }).click();
  const dialog = who.page.getByRole("dialog", { name: "Changed elsewhere too" });
  await dialog.waitFor({ timeout: 3000 });
  await dialog.getByRole("button", { name: "Keep theirs", exact: true }).click();
  const equal = await converge(A, B, 10000);
  const text = await noteText(A.page, N);
  const theirs = who === B ? "A's version" : "B's version";
  await R.check(
    'E3 both offline edit the same note differently; after reconnect one profile shows "1 conflict"; "Keep theirs" there leaves both equal on the other profile\'s version',
    () => ({
      ok: !!conflict && !!equal && text === theirs,
      detail: J({ conflict: !!conflict, who: who.name, equal: !!equal, text, theirs }),
    }),
  );
  await closeAll(A, B);
}

if (want("E4")) {
  const { A, B } = await pair();
  await B.context.setOffline(true);
  const created = await call(B.page, "workspace.card.create", {
    parentId: P,
    title: "Child of Papa",
  });
  await call(A.page, "workspace.card.delete", { cardId: P });
  await sleep(1000);
  await B.context.setOffline(false);
  await goOnline(B.page);
  const notice = await waitFor(
    async () => (await bodyText(B.page)).includes("Card was deleted"),
    15000,
  );
  const rejected = (await statuses(B.page)).some((s) =>
    (s.rejected ?? []).some((r) => r.code === "parent-not-found"),
  );
  const equal = await converge(A, B, 10000, (t) => !find(t, P));
  await R.check(
    'E4 A deletes P; B, offline, adds a child under P; after reconnect B shows "Card was deleted" (parent-not-found) and both trees are equal',
    () => ({
      ok: !created.isError && !!notice && rejected && !!equal,
      detail: J({ created: created.text, notice: !!notice, rejected, equal: !!equal }),
    }),
  );
  await closeAll(A, B);
}

if (want("E5")) {
  const { A, B } = await pair();
  await B.context.setOffline(true);
  const moveB = await call(B.page, "workspace.card.move", { cardId: Y, newParentId: X });
  const moveA = await call(A.page, "workspace.card.move", { cardId: X, newParentId: Y });
  await sleep(1000);
  await B.context.setOffline(false);
  await goOnline(B.page);
  const notice = await waitFor(
    async () =>
      (await bodyText(B.page)).includes("Moved elsewhere") ||
      (await bodyText(A.page)).includes("Moved elsewhere"),
    15000,
  );
  const equal = await converge(
    A,
    B,
    10000,
    (t) => !!find(t, X) && !!find(t, Y) && parentOf(t, X) === Y && parentOf(t, Y) === "root",
  );
  await R.check(
    "E5 A moves X into Y; B, offline, moves Y into X; after reconnect the move-cycle notice shows; both trees equal and acyclic (X in Y, Y at root)",
    () => ({
      ok: !moveA.isError && !moveB.isError && !!notice && !!equal,
      detail: J({ notice: !!notice, equal: !!equal }),
    }),
  );
  await closeAll(A, B);
}

if (want("E6")) {
  const { A, B } = await pair();
  const before = A.requests.length;
  await A.page
    .locator("main h1")
    .focus()
    .catch(() => {});
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await A.page.keyboard.press("Tab");
    reached = await A.page.evaluate(
      (id) => !!document.activeElement?.closest(`main article[data-chlorofil-card="${id}"]`),
      X,
    );
  }
  await A.page.keyboard.press("Alt+Shift+ArrowRight");
  const pushed = await waitFor(
    () => A.requests.slice(before).find((r) => r.path.endsWith("/sync/push")),
    3000,
  );
  const body = pushed ? JSON.parse(pushed.req.postData() ?? "{}") : null;
  const mutations = body?.mutations ?? [];
  const moved = J([Y, X, Z, P, N]);
  const server = await waitFor(async () => {
    const ids = (await serverTree())?.map((c) => c.id);
    return J(ids) === moved ? ids : null;
  }, 5000);
  const order = await waitFor(async () => {
    const ids = (await tree(B.page)).map((c) => c.id);
    return J(ids) === moved ? ids : null;
  }, 5000);
  await R.check(
    "E6 Alt+Shift+→ on a tile: the next push body has exactly one mutation, for that card, and its orderKey sorts it between its new neighbours (the server and B list X between Y and Z)",
    async () => ({
      ok:
        reached &&
        mutations.length === 1 &&
        mutations[0].record.id === X &&
        mutations[0].record.parentId === "root" &&
        !!server &&
        !!order,
      detail: J({
        reached,
        mutations: mutations.map((m) => [m.record.id, m.record.orderKey]),
        server: server ?? (await serverTree())?.map((c) => c.id),
        order: order ?? (await tree(B.page)).map((c) => c.id),
      }),
    }),
  );
  await closeAll(A, B);
}

if (want("E7")) {
  const { A, B } = await pair(["--drop-next-response"]);
  const fakeStart = fakeLog.length;
  const made = await call(A.page, "workspace.card.create", { parentId: "root", title: "Retried" });
  const id = made.data?.id;
  const once = (t) => t.filter((c) => c.title === "Retried").length === 1;
  const both = await converge(A, B, 20000, once);
  await waitFor(
    () =>
      A.requests.filter((r) => r.path.endsWith("/sync/push")).length >= 2 &&
      fakeLog.slice(fakeStart).some((l) => l.startsWith("replay ")),
    15000,
  );
  const server = await serverTree();
  const pushes = A.requests.filter((r) => r.path.endsWith("/sync/push"));
  const ids = pushes.map((r) =>
    JSON.parse(r.req.postData() ?? "{}").mutations?.map((m) => m.mutationId),
  );
  const replay = fakeLog.slice(fakeStart).find((l) => l.startsWith("replay "));
  const cut = fakeLog.slice(fakeStart).some((l) => l.includes("(response cut off)"));
  await R.check(
    "E7 --drop-next-response (the push's response cut off after its headers), then add a card: the engine resends the batch itself (a second push with the same mutationIds); the card exists once in both profiles and on the server; the fake log shows the mutationId replay",
    () => ({
      ok:
        !!id &&
        !!both &&
        once(server ?? []) &&
        cut &&
        pushes.length >= 2 &&
        J(ids[0]) === J(ids[1]) &&
        !!replay &&
        replay.includes(ids[0]?.[0] ?? "-"),
      detail: J({ id, both: !!both, cut, pushes: pushes.map((p) => p.status ?? "-"), replay }),
    }),
  );
  await closeAll(A, B);
}

if (want("E8")) {
  const { A, B } = await pair();
  await stopFake();
  await call(B.page, "workspace.card.rename", { cardId: Z, title: "Zulu offline B" });
  await waitFor(async () => (await topBar(B.page)).includes("Offline — 1 change pending"), 5000);
  const mark = B.requests.length;
  await startFake(["--tombstone-retention", "0"]);
  await seedFake();
  await goOnline(B.page);
  await goOnline(A.page);
  const reset = await waitFor(() => {
    const after = B.requests.slice(mark).filter((r) => r.path.endsWith("/sync/pull"));
    const expired = after.findIndex((r) => r.status === 410);
    return expired >= 0 && after.slice(expired + 1).some((r) => !r.query.includes("checkpoint="));
  }, 15000);
  const kept = await waitFor(async () => {
    const s = await lastStatus(B.page);
    const server = await serverTree();
    const applied = find(server, Z)?.title === "Zulu offline B";
    const listed = (s?.conflicts ?? []).some((c) => c.id === Z);
    return applied || listed ? { applied, listed } : null;
  }, 20000);
  const equal = await converge(A, B, 35000, (t) => find(t, Z)?.title === "Zulu offline B");
  await R.check(
    "E8 restart with --tombstone-retention 0 and a stale checkpoint in B: B gets 410 checkpoint-expired, resyncs from none, and its offline edit is applied (or listed as a conflict), never lost",
    () => ({
      ok: !!reset && !!kept && (kept.listed || !!equal),
      detail: J({ reset: !!reset, kept, equal: !!equal }),
    }),
  );
  await closeAll(A, B);
}

if (want("E9")) {
  const { A, B } = await pair(["--conflict-policy", "server-lww"]);
  await A.context.setOffline(true);
  await B.context.setOffline(true);
  await call(A.page, "workspace.card.setData", { cardId: N, data: { text: "A first" } });
  await call(B.page, "workspace.card.setData", { cardId: N, data: { text: "B later" } });
  await sleep(1500);
  await A.context.setOffline(false);
  await goOnline(A.page);
  await waitFor(async () => (await lastStatus(A.page))?.state === "saved", 10000);
  await B.context.setOffline(false);
  await goOnline(B.page);
  const equal = await converge(A, B, 15000, (t) => find(t, N)?.data?.text === "B later");
  const conflicted = [...(await statuses(A.page)), ...(await statuses(B.page))].some(
    (s) => s.conflicts.length > 0,
  );
  await R.check(
    "E9 --conflict-policy server-lww, the E3 scenario: no conflict; the later push (B) wins in both profiles",
    () => ({
      ok: !!equal && !conflicted,
      detail: J({ equal: !!equal, conflicted, a: find(equal, N)?.data }),
    }),
  );
  await closeAll(A, B);
}

if (want("S1")) {
  const { A, B } = await pair();
  await A.context.setOffline(true);
  await B.context.setOffline(true);
  const ta = await call(A.page, "workspace.card.create", { parentId: "root", type: "trash" });
  const tb = await call(B.page, "workspace.card.create", { parentId: "root", type: "trash" });
  await call(A.page, "workspace.card.trash", { cardId: X });
  await call(B.page, "workspace.card.trash", { cardId: Z });
  await sleep(1500);
  await A.context.setOffline(false);
  await goOnline(A.page);
  await waitFor(async () => (await lastStatus(A.page))?.state === "saved", 10000);
  await B.context.setOffline(false);
  await goOnline(B.page);
  const keep = [ta.data?.id, tb.data?.id].filter(Boolean).sort()[0];
  const equal = await converge(A, B, 20000, (t) => {
    const trashes = t.filter((c) => c.id === ta.data?.id || c.id === tb.data?.id);
    const items = trashes[0]?.children.map((c) => c.id).sort() ?? [];
    return trashes.length === 1 && trashes[0].id === keep && J(items) === J([X, Z].sort());
  });
  const server = await serverTree();
  const serverTrashes = (server ?? []).filter((c) => c.id === ta.data?.id || c.id === tb.data?.id);
  await R.check(
    "S1 two trash cards meeting by sync (spec 06-persistence-sync §7 step 7): one stays (smallest id) holding both trashed items, in both profiles and on the server",
    () => ({
      ok:
        !ta.isError &&
        !tb.isError &&
        !!equal &&
        serverTrashes.length === 1 &&
        serverTrashes[0].id === keep,
      detail: J({ equal: !!equal, server: serverTrashes.map((t) => [t.id, t.children.length]) }),
    }),
  );
  await closeAll(A, B);
}

if (want("S2")) {
  const { A, B } = await pair(["--auth", "bearer"]);
  await call(A.page, "workspace.card.setData", {
    cardId: N,
    data: { text: "edited with a ticket" },
  });
  const t0 = Date.now();
  const seen = await waitFor(
    async () => (await noteText(B.page, N)) === "edited with a ticket",
    5000,
    100,
  );
  const ms = Date.now() - t0;
  const tickets = B.requests.filter((r) => r.path.endsWith("/sync/stream-ticket"));
  const streams = B.requests.filter((r) => r.path.endsWith("/sync/stream"));
  const logged = fakeLog.filter((l) => l.includes("/sync/stream?"));
  await R.check(
    "S2 bearer auth (--auth bearer, feature streamTicket): each stream is opened with a single-use ticket (POST …/sync/stream-ticket 201, then GET …/sync/stream?…ticket= 200, no 401); B sees A's edit within 2s",
    () => ({
      ok:
        !!seen &&
        ms <= 2000 &&
        tickets.length >= 1 &&
        tickets.every((r) => r.status === 201) &&
        streams.length >= 1 &&
        streams.every((r) => r.query.includes("ticket=") && r.status === 200) &&
        logged.length >= 2 &&
        logged.every((l) => l.includes("ticket=<ticket>") && l.endsWith(" 200")),
      detail: J({
        seen: !!seen,
        ms,
        tickets: tickets.map((r) => r.status),
        streams: streams.map((r) => r.status),
        logged,
      }),
    }),
  );
  await closeAll(A, B);
}

if (want("E10")) {
  const PERF = "00000000-0000-4000-8000-0000000000c1";
  const NOTE = "00000000-0000-4000-8000-0000000000c2";
  let k = 0;
  const id = () => `00000000-0000-4000-8000-${String(++k).padStart(12, "0")}`;
  const leaf = (title) => card(id(), title);
  const perfCard = {
    ...card(PERF, "Perf 1"),
    children: Array.from({ length: 100 }, (_, i) => ({
      ...leaf(`Perf 1.${i + 1}`),
      children: Array.from({ length: 5 }, (_, j) => leaf(`Perf 1.${i + 1}.${j + 1}`)),
    })),
  };
  const bulk = Array.from({ length: 14 }, (_, i) => ({
    ...leaf(`Bulk ${i + 2}`),
    children: Array.from({ length: 100 }, (_, j) => leaf(`Bulk ${i + 2}.${j + 1}`)),
  }));
  const big = {
    tree: {
      ...SEED.tree,
      children: [perfCard, card(NOTE, "Typing", "note", { text: "" }), ...bulk],
    },
  };
  let count = -1;
  (function walk(n) {
    count++;
    n.children.forEach(walk);
  })(big.tree);
  await freshFake([], big);
  const A = await profile("A");
  const loaded = await waitFor(
    async () => (await A.page.locator("main article[data-chlorofil-card]").count()) === 16,
    20000,
  );
  let zoomed = false;
  if (loaded) {
    await A.page
      .locator(`main article[data-chlorofil-card="${PERF}"]`)
      .getByRole("button", { name: "Open", exact: true })
      .click();
    zoomed = await A.page
      .waitForFunction(
        () => document.querySelectorAll("main article[data-chlorofil-card]").length === 100,
        null,
        { timeout: 10000 },
      )
      .then(() => true)
      .catch(() => false);
  }
  await R.check(
    `E10a 2,000-card workspace in sync mode (${count} cards, L3): loads, and zoom in root → "Perf 1" shows its 100 tiles`,
    () => ({ ok: !!loaded && zoomed, detail: J({ loaded: !!loaded, zoomed }) }),
  );
  await call(A.page, "workspace.nav.focus", { cardId: NOTE });
  const area = A.page.locator("main textarea").first();
  await area.waitFor({ timeout: 5000 });
  await area.click();
  const typed = "The quick brown fox jumps over the lazy dog 0123456789 typed fast.";
  await A.page.keyboard.type(typed);
  const kept = await waitFor(async () => (await area.inputValue()) === typed, 3000, 100);
  const stored = await waitFor(async () => (await noteText(A.page, NOTE)) === typed, 5000);
  const server = await waitFor(
    async () => find(await serverTree(), NOTE)?.data?.text === typed,
    10000,
  );
  await R.check(
    `E10b typing ${typed.length} characters (no delay) into a note of the 2,000-card workspace drops no keystroke: the textarea, the store and the server hold the whole text`,
    async () => ({
      ok: !!kept && !!stored && !!server,
      detail: J({
        kept: !!kept,
        stored: !!stored,
        server: !!server,
        value: (await area.inputValue()).length,
      }),
    }),
  );
  await closeAll(A);
}

/** The sizeWarning and cacheFailed defaults (shell-common/strings.ts). */
const SIZE_WARNING = "Storage almost full";
const CACHE_FAILED = "Changes not yet synced may not survive a reload";

/** The device cache in IndexedDB: the record count of database `chlorofil-cache` (-1: none). */
const cacheRecords = (page) =>
  page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name);
    if (!names.includes("chlorofil-cache")) return -1;
    return new Promise((resolve) => {
      const open = indexedDB.open("chlorofil-cache");
      open.onerror = () => resolve(-1);
      open.onsuccess = () => {
        const db = open.result;
        if (!db.objectStoreNames.contains("records")) {
          db.close();
          resolve(-1);
          return;
        }
        const count = db.transaction("records").objectStore("records").count();
        count.onsuccess = () => {
          db.close();
          resolve(count.result);
        };
        count.onerror = () => {
          db.close();
          resolve(-1);
        };
      };
    });
  });

/** The `chlorofil:cache:` keys in localStorage. */
const localCacheKeys = (page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("chlorofil:cache:")));

if (want("C1") || want("C2")) {
  const HEAVY = "00000000-0000-4000-8000-0000000000d1";
  const text = "0123456789".repeat(10_000);
  const noteId = (i) => `00000000-0000-4000-8000-0000000d${String(i + 1).padStart(4, "0")}`;
  const notes = Array.from({ length: 70 }, (_, i) =>
    card(noteId(i), `Heavy ${i + 1}`, "note", { text }),
  );
  const heavy = {
    tree: {
      ...SEED.tree,
      children: [...SEED.tree.children, { ...card(HEAVY, "Heavy"), children: notes }],
    },
  };
  const size = J(heavy).length;
  await freshFake(["--max-document-bytes", String(64 * 1024 * 1024)], heavy);
  const A = await profile("A");
  const loaded = await waitFor(async () => (await tree(A.page)).some((c) => c.id === HEAVY), 20000);
  await call(A.page, "workspace.card.rename", { cardId: Y, title: "Yankee online" });
  const saved = await waitFor(async () => (await topBar(A.page)).includes("Saved"), 10000);
  await sleep(1000);
  const sizeBanner = await A.page.getByRole("status").filter({ hasText: SIZE_WARNING }).count();
  if (want("C1")) {
    await R.check(
      `C1 a backend workspace over 4MB (${size} chars): no size warning banner after load and a save (decision 268, spec 05-shell §10)`,
      async () => ({
        ok: !!loaded && !!saved && size > 4 * 1024 * 1024 && sizeBanner === 0,
        detail: J({ loaded: !!loaded, saved: !!saved, size, sizeBanner }),
      }),
    );
  }
  if (want("C2")) {
    await stopFake();
    await call(A.page, "workspace.card.rename", { cardId: X, title: "Xray offline" });
    const pending = await waitFor(
      async () => (await topBar(A.page)).includes("Offline — 1 change pending"),
      10000,
    );
    await sleep(1000);
    await A.page.reload({ waitUntil: "load" });
    await A.page.waitForFunction(() => !!window.__chlorofil?.registry, null, { timeout: 10000 });
    const kept = await waitFor(async () => {
      const t = await tree(A.page);
      return find(t, X)?.title === "Xray offline" && !!find(t, HEAVY) ? t : null;
    }, 20000);
    const still = await waitFor(
      async () => (await topBar(A.page)).includes("Offline — 1 change pending"),
      10000,
    );
    const records = await cacheRecords(A.page);
    const local = await localCacheKeys(A.page);
    await R.check(
      "C2 a workspace over localStorage's quota, fake stopped, rename, reload: the rename and Heavy's notes are shown from the IndexedDB cache, still 1 change pending; localStorage holds no cache entry but the principal (decision 268, spec 06-persistence-sync §1.1)",
      () => ({
        ok:
          !!pending &&
          !!kept &&
          !!still &&
          records > notes.length &&
          local.every((k) => k.endsWith(":principal")),
        detail: J({ pending: !!pending, kept: !!kept, still: !!still, records, local }),
      }),
    );
  }
  await closeAll(A);
}

if (want("C3")) {
  await freshFake();
  const A = await profile("A", {
    setup: (context) =>
      context.addInitScript(() => {
        const put = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (...args) {
          if (window.__refuseCache)
            throw new DOMException("refused by the check", "QuotaExceededError");
          return put.apply(this, args);
        };
      }),
  });
  const banner = () => A.page.getByRole("status").filter({ hasText: CACHE_FAILED });
  const before = await banner().count();
  await A.page.evaluate(() => (window.__refuseCache = true));
  await call(A.page, "workspace.card.rename", { cardId: X, title: "Xray refused" });
  const shown = await waitFor(async () => (await banner().count()) === 1, 5000);
  const flagged = (await statuses(A.page)).some((s) => s.cacheFailed === true);
  await A.page.evaluate(() => (window.__refuseCache = false));
  await call(A.page, "workspace.card.rename", { cardId: X, title: "Xray stored" });
  const gone = await waitFor(async () => (await banner().count()) === 0, 5000);
  await R.check(
    "C3 a cache write the browser refuses: the status carries cacheFailed and a role=status banner says unsynced changes may not survive a reload; the next stored write removes it (decision 268)",
    () => ({
      ok: before === 0 && !!shown && flagged && !!gone,
      detail: J({ before, shown: !!shown, flagged, gone: !!gone }),
    }),
  );
  await closeAll(A);
}

if (want("C4")) {
  await freshFake();
  const BEARER_LOGIN = "https://login.example/bearer";
  const COOKIE_LOGIN = "https://login.example/cookie";
  const A = await profile("A", {
    query: "&cookie",
    setup: async (context) => {
      await context.route(`${FAKE_URL}/capabilities`, async (route) => {
        const response = await route.fetch();
        const caps = await response.json();
        caps.auth = [
          { type: "bearer", loginUrl: BEARER_LOGIN },
          { type: "cookie", loginUrl: COOKIE_LOGIN },
        ];
        await route.fulfill({ response, json: caps });
      });
      await context.route(`${FAKE_URL}/workspaces/*/sync/pull**`, async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          status: 401,
          contentType: "application/problem+json",
          body: J({
            type: "urn:chlorofil:problem:unauthenticated",
            title: "Sign in required",
            status: 401,
          }),
        });
      });
    },
  });
  const alert = A.page.getByRole("alert").filter({ hasText: "Sign in required" });
  const shown = await waitFor(async () => (await alert.count()) === 1, 10000);
  const href = shown
    ? await alert.getByRole("link", { name: "Sign in", exact: true }).getAttribute("href")
    : null;
  await R.check(
    "C4 cookie auth (credentials include), the backend advertises bearer and cookie schemes each with a loginUrl, a 401: the banner's Sign in link is the cookie scheme's loginUrl (decision 272, spec 06-persistence-sync §5.1)",
    () => ({ ok: !!shown && href === COOKIE_LOGIN, detail: J({ shown: !!shown, href }) }),
  );
  await closeAll(A);
}

await stopFake();

consoleCheck(
  R,
  log.filter(
    (l) =>
      !/Failed to load resource|ERR_CONNECTION_REFUSED|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|EventSource|status of 4(04|09|10|12)/.test(
        l.text,
      ),
  ),
);
if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
await browser.close();
app.close();
R.finish();
