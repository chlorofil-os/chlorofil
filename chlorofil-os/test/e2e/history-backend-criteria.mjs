/**
 * Card history read from a backend (`features.history`; spec 06-persistence-sync §11, 07-commands
 * §7.3) on the backend-dev build (R) and the Web Components host page (W). The seeded card is written
 * 240 times, so its history has more than one page of versions.
 */
import { join } from "node:path";
import {
  BASE_URL,
  consoleCheck,
  createReporter,
  frames,
  launch,
  J,
  untilWith,
  BUILDS,
  serveBuild,
  openStage,
  call,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";
import { cardNode, rootNode } from "./seed.mjs";
import { contractFake } from "./fake.mjs";

const R = createReporter("history-backend-criteria");
const { want } = R;
const browser = await launch();

const idsOf = (s) => [1, 2, 3, 4].map((n) => `${s}${n}`);
const DIST = join(BUILDS, "backend-dev");
const WS = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4e01";
const CARD = "00000000-0000-4000-8000-000000000e01";
const WRITES = 240;
const PAGE = 200;

const log = [];

const until = untilWith({ timeout: 6000 });

const fake = await contractFake();

const titleOf = async (page) =>
  (await call(page, "workspace.card.get", { cardId: CARD })).data?.meta?.title;

/** Seeds the workspace (a root holding card `CARD` titled "v0"), then writes titles v1…v`WRITES`. */
async function seed() {
  await fake.seed(WS, { tree: rootNode([cardNode(CARD, "v0")]) });
  for (let i = 1; i <= WRITES; i += 1) {
    const patch = { "Content-Type": "application/merge-patch+json", "If-Match": "*" };
    const path = `/workspaces/${WS}/cards/${CARD}`;
    const write = await fake.api("PATCH", path, null, { title: `v${i}` }, patch);
    if (!write.ok) throw new Error(`writing v${i}: ${write.status}`);
  }
}

/** One page of the card's versions as the fake serves it: `{ items, next }`. */
async function fakeHistory(limit, cursor) {
  const query = new URLSearchParams({ limit: String(limit), ...(cursor ? { cursor } : {}) });
  const res = await fetch(`${fake.url}/workspaces/${WS}/cards/${CARD}/history?${query}`);
  if (!res.ok) throw new Error(`history: ${res.status}`);
  return res.json();
}

/** The title of the card's newest version on the fake. */
const fakeNewest = async () => (await fakeHistory(1)).items[0]?.record?.title;

/** A profile on `url`, waiting until the card holds the last title written. */
async function profile(url) {
  const opened = await openStage(browser, {
    url,
    viewport: { width: 1400, height: 900 },
    consoleLog: log,
  });
  await until(async () => (await titleOf(opened.page)) === `v${WRITES}`, 10000);
  await frames(opened.page, 2);
  return opened;
}

/**
 * The criteria in one shell (`s` = "R" or "W") on a fresh fake; `base` the shell's
 * page.
 */
async function historyFlow(s, base) {
  await fake.start("L0,L1,L2,L3", ["--features", "history"]);
  await seed();
  const { context, page } = await profile(base + fake.query(WS, { poll: 1 }));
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

const app = want(...idsOf("R")) ? await serveBuild(DIST) : null;
await R.run(idsOf("R"), () => historyFlow("R", app.url), "R");
await R.run(idsOf("W"), () => historyFlow("W", BASE_URL + hostPage("wc")), "W");
await fake.stop();
app?.close();

consoleCheck(
  R,
  log.filter(
    (l) =>
      !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12|13)/.test(
        l.text,
      ),
  ),
);

await browser.close();
R.finish();
