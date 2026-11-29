/**
 * Card history read from a backend (spec 06-persistence-sync §11), against the contract fake.
 *
 * One browser; each block keeps its own contexts and seeds. The Web Components side's IDs carry the tag `HB` (`HB W1`–`HB W4`), as does the console check. A throw that escapes the suite
 * fails `HB setup/flow`. Needs the backend-dev build.
 * Usage: npm run test:e2e -- history-backend-criteria   (env: ONLY=R1,HB W1,..., DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  untilWith,
  until,
  BUILDS,
  REPO,
  freePort,
  serveBuild,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";

const REPORT = createReporter("history-backend-criteria");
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
 * Backend card history (spec 06-persistence-sync §11, spec 07-commands §7.3, decision 162), the
 * backend side of Phase 13c's history. `workspace.card.history` reads the backend's versions
 * through `services.history` when the backend serves feature `history`; a restore of a backend
 * version looks its `rev` up through at most 10 pages (200 versions each) of the card's history
 * (`serverHistoryOf`, src/shell-common/bootParts.ts).
 *
 * Runs against the contract fake (contract/fake/server.mjs on a free port, levels L0–L3,
 * `--features history`), a workspace seeded with one card whose title the suite then writes 240
 * times over the fake's `PATCH …/cards/{id}`, so the card has more than one page of versions.
 * React: the backend-dev build (test/e2e/out/builds/backend-dev); Web Components: elements.html on the
 * dev server with `?backend=`. IDs per shell (R = React, W = Web Components):
 *   <S>1 `workspace.card.history` lists the backend's versions (ids = the fake's revs, newest
 *        first, the card's title per version);
 *   <S>2 the card menu's History lists them; Restore on the second row writes that version back
 *        (pushed to the backend as a new version); the toast's Undo reverts it;
 *   <S>3 `workspace.card.history.restore` with a rev on the second page of the card's history
 *        restores it;
 *   <S>4 an unknown rev is refused `invalidArguments`.
 */
async function historyBackendSuite() {
  const R = tagged("HB", (id) => /^(W|console)/.test(id));
  const want = (id) => !ONLY || ONLY.has(R.name(id));
  const wantShell = (s) => [1, 2, 3, 4].some((n) => want(`${s}${n}`));
  const WC_PAGE = hostPage("wc");
  const FAKE = join(REPO, "contract", "fake", "server.mjs");
  const DIST = join(BUILDS, "backend-dev");
  const WS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4e01";
  const CARD = "00000000-0000-4000-8000-000000000e01";
  const WRITES = 240;
  const PAGE = 200;

  const log = [];

  const until = untilWith({ timeout: 6000 });

  /** In-page: the registry of either shell (`window.__thb.registry()`). */
  const PAGE_HELPERS = () => {
    const registry = () =>
      window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
    window.__thb = { registry };
  };

  /** A tool call as `caller`: `{ isError, code, text, data }`. */
  const call = (page, name, args = {}, caller = "ui") =>
    page.evaluate(
      async ([n, a, c]) => {
        const r = await window.__thb.registry().callTool(n, a, c);
        const s = r.structuredContent ?? null;
        return {
          isError: !!r.isError,
          code: r.isError ? (s?.code ?? null) : null,
          text: r.content[0]?.text ?? "",
          data: s,
        };
      },
      [name, args, caller],
    );

  const titleOf = async (page) =>
    (await call(page, "workspace.card.get", { cardId: CARD })).data?.meta?.title;

  let fake = null;
  let fakeLog = [];
  let fakeUrl = "";

  /**
   * Starts the contract fake (L0–L3, feature history), stopping a running one first: an orphaned
   * fake keeps the suite's process alive after it finishes.
   */
  async function startFake() {
    await stopFake();
    fakeLog = [];
    const port = await freePort();
    fakeUrl = `http://127.0.0.1:${port}`;
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [
        FAKE,
        "--port",
        String(port),
        "--levels",
        "L0,L1,L2,L3",
        "--features",
        "history",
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

  /**
   * Seeds the workspace (a root holding card `CARD` titled "v0"), then writes titles v1…v`WRITES`.
   */
  async function seed() {
    const res = await fetch(`${fakeUrl}/workspaces/${WS}/document`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-None-Match": "*" },
      body: J({
        tree: {
          id: "root",
          title: "Workspace",
          type: "container",
          data: {},
          autoTitle: false,
          capabilities: { canDelete: false, canResize: false, canMove: false },
          children: [
            {
              id: CARD,
              title: "v0",
              type: "container",
              data: {},
              autoTitle: false,
              capabilities: {},
              children: [],
            },
          ],
        },
      }),
    });
    if (res.status !== 201) throw new Error(`seeding the fake: ${res.status}`);
    for (let i = 1; i <= WRITES; i += 1) {
      const write = await fetch(`${fakeUrl}/workspaces/${WS}/cards/${CARD}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/merge-patch+json", "If-Match": "*" },
        body: J({ title: `v${i}` }),
      });
      if (!write.ok) throw new Error(`writing v${i}: ${write.status}`);
    }
  }

  /** One page of the card's versions as the fake serves it: `{ items, next }`. */
  async function fakeHistory(limit, cursor) {
    const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
    const res = await fetch(`${fakeUrl}/workspaces/${WS}/cards/${CARD}/history?${query}`);
    if (!res.ok) throw new Error(`history: ${res.status}`);
    return res.json();
  }

  /** The title of the card's newest version on the fake. */
  const fakeNewest = async () => (await fakeHistory(1)).items[0]?.record?.title;

  /** A profile on the shell page `open`, waiting until the card holds the last title written. */
  async function profile(open) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    await context.addInitScript(PAGE_HELPERS);
    const page = await context.newPage();
    captureConsole(page, log, `[hb] `);
    await page.goto(open, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__thb?.registry(), null, { timeout: 15000 });
    await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
    await until(async () => (await titleOf(page)) === `v${WRITES}`, 10000);
    await frames(page, 2);
    return { context, page };
  }

  /**
   * The criteria in one shell (`s` = "R" or "W") on a fresh fake; `urlOf(fakeUrl)` the shell's
   * page.
   */
  async function historyFlow(s, urlOf) {
    await startFake();
    await seed();
    const { context, page } = await profile(urlOf(fakeUrl));
    try {
      if (want(`${s}1`)) {
        const listed = await until(async () => {
          const r = await call(page, "workspace.card.history", { cardId: CARD, limit: 50 });
          return (r.data?.entries?.length ?? 0) > 0 ? r.data.entries : null;
        }, 8000);
        const served = await fakeHistory(50);
        await R.check(
          `${s}1 workspace.card.history lists the backend's versions: ids are the fake's revs newest first, each with the card's title at that version and the fields changed`,
          () => ({
            ok:
              listed?.length === 50 &&
              J(listed.map((e) => e.id)) === J(served.items.map((v) => v.rev)) &&
              listed[0]?.cards?.[0]?.title === `v${WRITES}` &&
              listed[1]?.cards?.[0]?.title === `v${WRITES - 1}` &&
              J(listed[0]?.changes) === J([{ cardId: CARD, fields: ["title"] }]),
            detail: J({
              n: listed?.length ?? null,
              first: listed?.[0] ?? null,
              servedFirst: served.items[0]?.rev ?? null,
            }),
          }),
        );
      }

      if (want(`${s}2`)) {
        await call(page, "ui.cardMenu.open", { cardId: CARD });
        const menu = page.getByRole("menu", { name: /^Actions for / });
        await menu.waitFor({ timeout: 5000 });
        await menu.getByRole("menuitem", { name: "History", exact: true }).click();
        const rows = page.locator("[data-history-entry]");
        const shown = await until(async () => (await rows.count()) === 50, 6000);
        const ids = await rows.evaluateAll((els) =>
          els.slice(0, 2).map((el) => el.getAttribute("data-history-entry")),
        );
        const served = await fakeHistory(2);
        await rows.nth(1).locator("[data-history-restore]").click();
        const restored = await until(async () => (await titleOf(page)) === `v${WRITES - 1}`);
        const pushed = await until(async () => (await fakeNewest()) === `v${WRITES - 1}`, 8000);
        await page.keyboard.press("Escape");
        await frames(page, 2);
        const toast = page
          .locator("[data-chlorofil-toast]")
          .filter({ hasText: "Restored an earlier version" })
          .last();
        await toast.waitFor({ timeout: 4000 });
        await toast.getByRole("button", { name: "Undo" }).click();
        const undone = await until(async () => (await titleOf(page)) === `v${WRITES}`);
        const undonePushed = await until(async () => (await fakeNewest()) === `v${WRITES}`, 8000);
        await R.check(
          `${s}2 the card menu's History lists the backend's versions (rows keyed by rev); Restore on the second row writes v${WRITES - 1} back, pushed to the backend as a new version; the toast's Undo reverts it there too`,
          () => ({
            ok:
              !!shown &&
              J(ids) === J(served.items.map((v) => v.rev)) &&
              !!restored &&
              !!pushed &&
              !!undone &&
              !!undonePushed,
            detail: J({ shown, ids, restored, pushed, undone, undonePushed }),
          }),
        );
      }

      if (want(`${s}3`)) {
        const first = await fakeHistory(PAGE);
        const second = first.next ? await fakeHistory(PAGE, first.next) : { items: [] };
        const target = second.items.find((v) => v.record.title === "v5");
        const onFirst = !!target && first.items.some((v) => v.rev === target.rev);
        const r = target
          ? await call(page, "workspace.card.history.restore", {
              cardId: CARD,
              entryId: target.rev,
            })
          : null;
        const restored = await until(async () => (await titleOf(page)) === "v5");
        const pushed = await until(async () => (await fakeNewest()) === "v5", 8000);
        await R.check(
          `${s}3 workspace.card.history.restore with a rev on the second page of the card's history (beyond the first ${PAGE} versions) restores that version and pushes it`,
          () => ({
            ok:
              !!target &&
              !onFirst &&
              r?.isError === false &&
              r.data?.restored === true &&
              !!restored &&
              !!pushed,
            detail: J({
              target: target?.rev ?? null,
              onFirst,
              firstPage: first.items.length,
              result: r && { isError: r.isError, code: r.code, data: r.data },
              restored,
              pushed,
            }),
          }),
        );
      }

      if (want(`${s}4`)) {
        const before = await titleOf(page);
        const r = await call(page, "workspace.card.history.restore", {
          cardId: CARD,
          entryId: "no-such-rev",
        });
        const after = await titleOf(page);
        await R.check(
          `${s}4 a restore of a rev the backend's history does not have is refused invalidArguments and changes nothing`,
          () => ({
            ok: r.isError && r.code === "invalidArguments" && before === after,
            detail: J({ code: r.code, before, after }),
          }),
        );
      }
    } finally {
      await context.close().catch(() => {});
    }
  }

  let app = null;
  try {
    if (wantShell("R")) {
      app = await serveBuild(DIST);
      const { url } = app;
      await historyFlow("R", (at) => `${url}?backend=${encodeURIComponent(at)}&ws=${WS}&poll=1`);
    }
  } catch (e) {
    R.record("R setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  }
  try {
    if (wantShell("W")) {
      await historyFlow(
        "W",
        (at) => `${BASE_URL}${WC_PAGE}?backend=${encodeURIComponent(at)}&ws=${WS}&poll=1`,
      );
    }
  } catch (e) {
    R.record("W setup/flow", false, `threw: ${String(e?.message ?? e).split("\n")[0]}`);
    if (process.env.DEBUG) console.log(e);
  } finally {
    await stopFake();
    app?.close();
  }

  consoleCheck(
    R,
    log.filter(
      (l) =>
        !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12|13)/.test(
          l.text,
        ),
    ),
  );
  if (process.env.DEBUG) for (const line of fakeLog) console.log(`fake: ${line}`);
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

await run("HB", historyBackendSuite);
await browser.close();
REPORT.finish();
