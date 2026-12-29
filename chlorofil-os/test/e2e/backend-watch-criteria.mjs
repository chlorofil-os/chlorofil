/**
 * Card watchers (plan phase 8f; decisions 103, 110, 130) against the contract fake. Users A (owner)
 * and B (editor on Project Y) are browser contexts on the backend-dev build; S3 uses the Web
 * Components host page. Deliveries are read from the fake's `GET /_fake/deliveries`.
 */
import { join } from "node:path";
import {
  BUILDS,
  consoleCheck,
  createReporter,
  launch,
  J,
  sleep,
  untilWith,
  serveBuild,
  openStage,
  call,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";
import { cardNode, rootNode } from "./seed.mjs";
import { contractFake } from "./fake.mjs";

const R = createReporter("backend-watch-criteria");
const { want } = R;
const browser = await launch();

const WS = "8f8f1d2b-3c4d-4e5f-9a01-b2c3d4e5f6a7";
const Z = "00000000-0000-4000-8000-0000000008f1";
const Y = "00000000-0000-4000-8000-0000000008f2";
const C = "00000000-0000-4000-8000-0000000008f3";
const G = "00000000-0000-4000-8000-0000000008f4";
const O = "00000000-0000-4000-8000-0000000008f5";
const STREAM_LATENCY_MS = 5000;
const QUIET_MS = 2500;

const fake = await contractFake("a");
const { api, json } = fake;
const devApp = await serveBuild(join(BUILDS, "backend-dev"));

const SEED = {
  tree: rootNode([
    cardNode(Z, "Client Z", [
      cardNode(Y, "Project Y", [
        cardNode(C, "Phase 1", [cardNode(G, "Task", [], { type: "note", data: { text: "t" } })]),
      ]),
    ]),
    cardNode(O, "Other"),
  ]),
};

/** A fresh fake at every level with `features`, holding the seed created by user a. */
async function freshFake(features) {
  await fake.start("L0,L1,L2,L3,L4", ["--features", features]);
  await fake.seed(WS, SEED);
}

/** Every delivery the fake logged. */
const deliveries = async () => (await json("GET", "/_fake/deliveries")).items;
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

const urlFor = (user) => devApp.url + fake.query(WS, { user });

/** A profile: its own browser context on the backend-dev build as `user`. */
async function profile(name, user, hash = "") {
  const opened = await openStage(browser, { url: urlFor(user), hash, consoleLog: log, tag: name });
  contexts.add(opened.context);
  return { ...opened, name, user };
}

async function closeAll() {
  for (const context of contexts) await context.close().catch(() => undefined);
  contexts.clear();
}

const waitFor = untilWith({ timeout: 5000, step: 200 });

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

if (want("C2", "C3", "C4", "C5", "C6", "S1", "S2", "S3", "S4", "S5")) {
  await freshFake("activity,notifications");
  A = await profile("A", "a", `#/c/${Y}`);
  await call(A.page, "workspace.share.grant", { cardId: Y, userId: "b", role: "editor" });
  B = await profile("B", "b", `#/c/${Y}`);
}

if (want("S1", "C2")) {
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
      const has = (items, label, role) => (items ?? []).some(([l, r]) => l === label && r === role);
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
      const subtree = await waitFor(async () => (await watchesOf("b"))[0]?.subtree === true, 5000);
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

if (want("C4", "S2")) {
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
        async () => (await deliveredTo("b", "card.changed", "webhook")).length === hooksBefore + 1,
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
const watchReads = () => fake.log.filter((l) => /^GET \/me\/watches/.test(l)).length;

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

if (want("C5", "C6")) {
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
      const { context, page } = await openStage(browser, {
        hash: hostPage("wc"),
        consoleLog: log,
        tag: "WC",
      });
      contexts.add(context);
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
        [fake.url, WS],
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
  await freshFake("activity");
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
      const asked = fake.log.some((l) => /\/me\/watches/.test(l));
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
await fake.stop();

consoleCheck(
  R,
  log.filter(
    (l) =>
      !/Failed to load resource|ERR_CONNECTION_REFUSED|EventSource|status of 4(01|03|04|09|10|12)|net::ERR_ABORTED/.test(
        l.text,
      ),
  ),
);
devApp.close();

await browser.close();
R.finish();
