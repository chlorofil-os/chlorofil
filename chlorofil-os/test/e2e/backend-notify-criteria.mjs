/**
 * Notifications and the activity backend, provisions and `ctx.call` (plan phase 8e; decisions 110,
 * 111, 126–131) against the contract fake.
 *
 * Profiles are browser contexts on the backend-dev build. C8 (Web Push) runs the production backend
 * build in full Chromium, for the notification permission, with the host page's service worker
 * (test/e2e/fixtures/push-sw.js). A test browser has no push service: `PushManager.subscribe` is
 * stubbed, the fake logs the payload in `/_fake/deliveries`, and the suite dispatches it to the
 * service worker as a `push` event, then a `notificationclick`. It awaits what each handler passes to
 * `waitUntil`, as the browser does: `getNotifications` read while `showNotification` is pending can
 * drop the new notification.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BUILDS,
  OUT,
  consoleCheck,
  createReporter,
  launch,
  J,
  sleep,
  FIXTURES,
  untilWith,
  serveBuild,
  openStage,
  call,
  stageId,
  registryReady,
} from "./lib.mjs";
import { hostPage } from "./hosts.mjs";
import { cardNode, rootNode } from "./seed.mjs";
import { contractFake } from "./fake.mjs";

const R = createReporter("backend-notify-criteria");
const { want } = R;
const browser = await launch();

const WS = "8e8e1d2b-3c4d-4e5f-9a01-b2c3d4e5f6a7";
const Z = "00000000-0000-4000-8000-0000000008e1";
const Y = "00000000-0000-4000-8000-0000000008e2";
const N = "00000000-0000-4000-8000-0000000008e3";
const O = "00000000-0000-4000-8000-0000000008e4";
const P = "00000000-0000-4000-8000-0000000008e5";
const AP = "00000000-0000-4000-8000-0000000008e6";
const LEVELS = "L0,L1,L2,L3,L4";
const FLAGS = ["--features", "activity,notifications", "--groups", "crew=c"];
const APP_HTML = readFileSync(join(FIXTURES, "notifications", "provision-app.html"), "utf8");

const PUSH_SW = join(FIXTURES, "push-sw.js");

const fake = await contractFake("a");
const { api } = fake;
const devApp = await serveBuild(join(BUILDS, "backend-dev"));
const prodApp = await serveBuild(join(BUILDS, "backend"), { files: { "/push-sw.js": PUSH_SW } });

const SEED = {
  tree: rootNode([
    cardNode(Z, "Client Z", [
      cardNode(Y, "Project Y", [cardNode(N, "Spec", [], { type: "note", data: { text: "spec" } })]),
    ]),
    cardNode(O, "Other"),
    cardNode(P, "Probe", [], { type: "fxnt-probe" }),
    cardNode(AP, "Provision app", [], {
      type: "app",
      data: {
        html: APP_HTML,
        connectDomains: [],
        resourceDomains: [],
      },
    }),
  ]),
};

/** A fresh fake holding the seed, created by `user` (anonymously with null). */
async function freshFake(levels = LEVELS, args = FLAGS, user = "a") {
  await fake.start(levels, args);
  await fake.seed(WS, SEED, user);
}

/** Every delivery the fake logged. */
const deliveries = async () => (await fake.json("GET", "/_fake/deliveries")).items;

const log = [];
const contexts = new Set();

const urlFor = (base, user, hash = "") => `${base}${fake.query(WS, { user })}${hash}`;

/** A profile: its own browser context on the backend-dev build as `user`. */
async function profile(name, user, hash = "") {
  const opened = await openStage(browser, {
    url: urlFor(devApp.url, user),
    hash,
    consoleLog: log,
    tag: name,
  });
  contexts.add(opened.context);
  return { ...opened, name, user };
}

async function closeAll() {
  for (const context of contexts) await context.close().catch(() => undefined);
  contexts.clear();
}

const waitFor = untilWith({ timeout: 5000, step: 200 });

/** The bell's unread count in `page` (0 without a count). */
/**
 * The settings form's native controls under the current theme (DS §2.10): the root's and the
 * checkbox's `color-scheme`, the checkbox's `accentColor` against `primary` resolved on a probe
 * in the same tree, and the select's `appearance`.
 */
function controlLook(scope) {
  return scope.evaluate((root) => {
    const box = root.querySelector('[data-field="assignOnCreate"] input');
    const select = root.querySelector('[data-field="priority"] select');
    const probe = document.createElement("span");
    probe.style.color = "hsl(var(--primary))";
    box.after(probe);
    const out = {
      root: getComputedStyle(document.documentElement).colorScheme,
      scheme: getComputedStyle(box).colorScheme,
      accent: getComputedStyle(box).accentColor,
      primary: getComputedStyle(probe).color,
      select: getComputedStyle(select).appearance,
    };
    probe.remove();
    return out;
  });
}

/** True when `look` is `mode`'s scheme with the primary accent and the shell's select arrow. */
const themedControls = (look, mode) =>
  look.scheme === mode && look.accent === look.primary && look.select === "none";

async function bellCount(page) {
  const el = page.locator("[data-inbox-count]");
  return (await el.count()) ? Number(await el.first().getAttribute("data-inbox-count")) : 0;
}
const iso = (ms) => new Date(Date.now() + ms).toISOString();

const PROBE_TYPE = `({
type: "fxnt-probe",
label: "Probe",
icon: { name: "bell" },
defaultData: () => ({}),
isValid: (d) => typeof d === "object" && d !== null && !Array.isArray(d),
acceptsChildren: false,
summarize: () => ({ text: "probe" }),
views: {
  thumbnail: { mount: () => ({ update() {}, unmount() {} }) },
  full: {
    mount(el, ctx) {
      window.__fxntCtx = ctx;
      el.textContent = "Probe view";
      return { update(next) { window.__fxntCtx = next; }, unmount() { window.__fxntCtx = null; } };
    },
  },
},
})`;

let A = null;
let B = null;
let B2 = null;

if (want("C2", "C3", "C4", "C5", "C6", "C7", "C9", "C10", "C11", "S1", "S3", "S4", "S6")) {
  await freshFake();
  A = await profile("A", "a", `#/c/${Y}`);
  await call(A.page, "workspace.share.grant", { cardId: Y, userId: "b", role: "editor" });
  B = await profile("B", "b");
}

if (want("C4")) {
  await R.check(
    "C4 share.granted: A shares Project Y with B; B's bell counts it and the inbox lists it",
    async () => {
      const counted = await waitFor(async () => (await bellCount(B.page)) >= 1, 8000);
      const inbox = await (await api("GET", "/me/notifications", "b")).json();
      await B.page.locator("[data-inbox-button]").first().click();
      const item = B.page.locator('[data-sheet="inbox"] [data-kind="share.granted"]');
      await item.first().waitFor({ timeout: 5000 });
      const text = await item.first().innerText();
      await B.page.keyboard.press("Escape");
      return {
        ok:
          !!counted &&
          inbox.items.some((x) => x.kind === "share.granted" && x.cardId === Y) &&
          /Project Y/.test(text),
        detail: J({ counted, kinds: inbox.items.map((x) => x.kind), text }),
      };
    },
  );
}

if (want("C2")) {
  await R.check(
    "C2 with features.activity the activity card lists B's rename with its actor and the tool's title within the stream latency; A's own entry is You with Undo",
    async () => {
      await call(A.page, "ui.activity.open");
      const dialog = A.page.locator("main").first();
      await dialog.locator("[data-activity-list]").waitFor({ timeout: 8000 });
      await waitFor(
        async () =>
          (await call(B.page, "workspace.card.list", { parentId: Y })).data?.cards?.length === 1,
        8000,
      );
      const started = Date.now();
      const renamed = await call(B.page, "workspace.card.rename", {
        cardId: N,
        title: "Spec v2",
      });
      const entry = await waitFor(
        async () => {
          const rows = await dialog.locator("[data-activity-entry]").allInnerTexts();
          return rows.find((t) => /Rename card/.test(t) && /\bB\b/.test(t) && /Spec v2/.test(t));
        },
        8000,
        100,
      );
      const latency = Date.now() - started;
      await call(A.page, "workspace.card.rename", { cardId: O, title: "Other renamed" });
      const own = await waitFor(
        async () => {
          const first = dialog.locator("[data-activity-entry]").first();
          const text = await first.innerText();
          return /You/.test(text) &&
            /Other renamed/.test(text) &&
            (await first.locator("[data-activity-undo]").count()) === 1
            ? text
            : null;
        },
        8000,
        100,
      );
      const bUndo = await dialog
        .locator("[data-activity-entry]", { hasText: "Spec v2" })
        .locator("[data-activity-undo]")
        .count();
      const server = await (await api("GET", `/workspaces/${WS}/activity`, "a")).json();
      await A.page.keyboard.press("Escape");
      return {
        ok:
          !renamed.isError &&
          !!entry &&
          !!own &&
          bUndo === 0 &&
          server.items.some(
            (e) => e.tool === "workspace.card.rename" && e.actor.id === "b" && e.auditId,
          ),
        detail: J({
          entry,
          latency,
          own,
          bUndo,
          server: server.items.slice(0, 3).map((e) => [e.actor.id, e.tool, e.operation]),
        }),
      };
    },
  );
}

if (want("C3")) {
  B2 = await profile("B2", "b");
  await R.check(
    "C3 workspace.notify from A reaches B's inbox and toast in both of B's contexts over /me/stream; mark-read in one lowers both bells by one",
    async () => {
      const start = await waitFor(async () => {
        const c = await bellCount(B.page);
        return (await bellCount(B2.page)) === c ? { c } : null;
      }, 8000);
      const before = (start?.c ?? 0) + 1;
      const sent = await call(A.page, "workspace.notify", {
        recipients: { principals: ["b"] },
        kind: "e2e.ping",
        level: "info",
        text: "Ping from A",
        cardId: Y,
      });
      const toasts = await waitFor(
        async () => {
          const t1 = await B.page
            .locator("[data-chlorofil-toast]", { hasText: "Ping from A" })
            .count();
          const t2 = await B2.page
            .locator("[data-chlorofil-toast]", { hasText: "Ping from A" })
            .count();
          return t1 === 1 && t2 === 1;
        },
        8000,
        100,
      );
      const counted = await waitFor(
        async () => (await bellCount(B.page)) === before && (await bellCount(B2.page)) === before,
        5000,
      );
      await B2.page.locator("[data-inbox-button]").first().click();
      const row = B2.page.locator('[data-sheet="inbox"] [data-kind="e2e.ping"]');
      await row.first().waitFor({ timeout: 5000 });
      const unread = (await row.first().getAttribute("data-unread")) !== null;
      await row.first().locator("[data-notification-read]").click();
      const synced = await waitFor(async () => (await bellCount(B.page)) === before - 1, 5000, 100);
      const here = await waitFor(async () => (await bellCount(B2.page)) === before - 1, 3000, 100);
      const readHere = await waitFor(
        async () => (await row.first().getAttribute("data-unread")) === null,
        3000,
      );
      await B2.page.keyboard.press("Escape");
      return {
        ok:
          !sent.isError &&
          sent.data?.status === "delivered" &&
          !!toasts &&
          !!counted &&
          unread &&
          !!synced &&
          !!here &&
          !!readHere,
        detail: J({ sent: sent.data, toasts, before, counted, unread, synced, here, readHere }),
      };
    },
  );
}

if (want("C5")) {
  await R.check(
    "C5 a webhook channel's form is validated from configSchema; Test records a signed delivery whose signature verifies; the unknown ticket-desk kind renders its form; its controls follow the theme (color-scheme, primary accent, own select arrow) in dark and light",
    async () => {
      await call(A.page, "ui.notifications.open");
      const sheet = A.page.locator('[data-sheet="notifications"]');
      await sheet.waitFor({ timeout: 5000 });
      const add = sheet.locator('[data-section="channels"] [data-add-channel]');
      await add.locator("select").first().selectOption("webhook");
      await add.getByRole("button", { name: "Add channel" }).click();
      const required = await add.locator('[data-field-error="required"]').count();
      await add.locator('[data-field="url"] input').fill("http://hooks.example.test/x");
      await add.locator('[data-field="secret"] input').fill("short");
      await add.getByRole("button", { name: "Add channel" }).click();
      const invalid = await add.locator('[data-field-error="invalid"]').count();
      const posts = fake.log.filter((l) => l.startsWith("POST /me/notification-channels ")).length;
      const secret = "0123456789abcdef-e2e";
      await add.locator('[data-field="url"] input').fill("https://hooks.example.test/x");
      await add.locator('[data-field="secret"] input').fill(secret);
      await add.getByRole("button", { name: "Add channel" }).click();
      const listed = sheet.locator('[data-section="channels"] [data-channel-kind="webhook"]');
      await listed.waitFor({ timeout: 5000 });
      await listed.getByRole("button", { name: "Send test" }).click();
      const delivery = await waitFor(
        async () => (await deliveries()).find((d) => d.kind === "webhook" && d.test),
        5000,
      );
      const signature = delivery?.headers?.["X-Chlorofil-Signature"] ?? "";
      const verifies =
        signature ===
        `sha256=${createHmac("sha256", secret)
          .update(delivery?.body ?? "")
          .digest("hex")}`;
      const secretShown = (await A.page.content()).includes(secret);
      await add.locator("select").first().selectOption("ticket-desk");
      const fields = await add
        .locator("[data-field]")
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-field")));
      const dark = await controlLook(sheet);
      await sheet.screenshot({ path: join(OUT, "8e-notification-settings-dark.png") });
      await call(A.page, "ui.theme.set", { mode: "light" });
      await A.page.waitForFunction(() => !document.documentElement.classList.contains("dark"));
      const light = await controlLook(sheet);
      await sheet.screenshot({ path: join(OUT, "8e-notification-settings-light.png") });
      await call(A.page, "ui.theme.set", { mode: "dark" });
      const themed =
        dark.root === "dark" &&
        themedControls(dark, "dark") &&
        light.root === "light" &&
        themedControls(light, "light");
      await add.locator('[data-field="queue"] input').fill("OPS");
      await add.locator('[data-field="priority"] select').selectOption("high");
      await add.getByRole("button", { name: "Add channel" }).click();
      const desk = await sheet
        .locator('[data-channel-kind="ticket-desk"]')
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      await A.page.keyboard.press("Escape");
      return {
        ok:
          required === 2 &&
          invalid === 2 &&
          posts === 0 &&
          verifies &&
          !secretShown &&
          J(fields) === J(["queue", "priority", "assignOnCreate"]) &&
          desk &&
          themed,
        detail: J({
          dark,
          light,
          required,
          invalid,
          posts,
          signature: signature.slice(0, 20),
          verifies,
          secretShown,
          fields,
          desk,
        }),
      };
    },
  );
}

if (want("C6")) {
  await R.check(
    "C6 OAuth connect follows redirectUrl to the backend and returns to the Notification settings with the channel listed, the #/settings/channels hash put back to the card's",
    async () => {
      await call(A.page, "ui.notifications.open");
      const sheet = A.page.locator('[data-sheet="notifications"]');
      await sheet.waitFor({ timeout: 5000 });
      await sheet.locator("[data-add-channel] select").first().selectOption("slack");
      await Promise.all([
        A.page.waitForURL(/settings\/channels|\/_fake\/oauth/, { timeout: 10000 }),
        sheet.locator('[data-connect="slack"]').click(),
      ]);
      await registryReady(A.page);
      const back = A.page.locator('[data-sheet="notifications"]');
      await back.waitFor({ timeout: 8000 });
      const slack = await back
        .locator('[data-channel-kind="slack"]')
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      const visited = fake.log.some((l) => l.startsWith("GET /_fake/oauth/authorize"));
      const hash = await A.page.evaluate(() => location.hash);
      await A.page.keyboard.press("Escape");
      return {
        ok: slack && visited && hash !== "#/settings/channels",
        detail: J({ slack, visited, hash }),
      };
    },
  );
}

if (want("C7")) {
  await R.check(
    "C7 B turns e2e.ping × its email channel off in the preferences matrix: the next e2e.ping reaches B's inbox but not the email channel",
    async () => {
      const made = await (
        await api("POST", "/me/notification-channels", "b", {
          kind: "email",
          title: "Mail",
          config: { address: "b@example.com" },
        })
      ).json();
      const ping = (text) =>
        call(A.page, "workspace.notify", {
          recipients: { principals: ["b"] },
          kind: "e2e.ping",
          level: "info",
          text,
        });
      const of = async (text) =>
        (await deliveries()).filter((d) => d.user === "b" && d.text === text);
      await ping("Before prefs");
      const first = await waitFor(async () => {
        const list = await of("Before prefs");
        return list.some((d) => d.channelId === made.id) ? list : null;
      }, 5000);
      await call(B.page, "ui.notifications.open");
      const sheet = B.page.locator('[data-sheet="notifications"]');
      await sheet.waitFor({ timeout: 5000 });
      const box = sheet.locator(`[data-pref-kind="e2e.ping"] [data-pref-channel="${made.id}"]`);
      await box.waitFor({ timeout: 5000 });
      await box.uncheck();
      await sheet.locator("[data-save-preferences]").click();
      await sheet
        .locator("[data-settings-status]", { hasText: "Preferences saved" })
        .waitFor({ timeout: 5000 });
      await B.page.keyboard.press("Escape");
      await ping("After prefs");
      const second = await waitFor(async () => {
        const list = await of("After prefs");
        return list.some((d) => d.channelId === "inApp") ? list : null;
      }, 5000);
      await sleep(300);
      const after = await of("After prefs");
      return {
        ok: !!first && !!second && !after.some((d) => d.channelId === made.id),
        detail: J({
          first: first?.map((d) => d.channelId),
          after: after.map((d) => d.channelId),
        }),
      };
    },
  );
}

if (want("C10")) {
  await R.check(
    "C10a people of Project Y in B's context: A (owner), B (editor), C (viewer via group crew) with id and name; B on a card it cannot read is refused 403",
    async () => {
      await api("POST", `/workspaces/${WS}/cards/${Y}/grants`, "a", {
        principal: { kind: "group", id: "crew" },
        role: "viewer",
      });
      const people = await call(B.page, "workspace.people.list", { cardId: Y });
      const refused = await call(B.page, "workspace.people.list", { cardId: O });
      return {
        ok:
          !people.isError &&
          J(people.data?.items) ===
            J([
              { id: "a", name: "A" },
              { id: "b", name: "B" },
              { id: "c", name: "C" },
            ]) &&
          refused.isError &&
          refused.data?.code === "refused" &&
          refused.data?.params?.problem === "urn:chlorofil:problem:forbidden",
        detail: J({ people: people.data, refused: refused.data }),
      };
    },
  );
}

if (want("C11")) {
  await R.check(
    "C11 a card view's ctx.call schedules a notification delivered at deliverAt; workspace.card.delete is refused; another card is outsideScope",
    async () => {
      await A.page.evaluate(
        (src) => window.__chlorofil.registerCardType((0, eval)(src)),
        PROBE_TYPE,
      );
      await call(A.page, "workspace.nav.focus", { cardId: P });
      await A.page.waitForFunction(() => !!window.__fxntCtx, null, { timeout: 5000 });
      const deliverAt = iso(2000);
      const out = await A.page.evaluate(
        async ([at, other]) => {
          const ctx = window.__fxntCtx;
          const plain = (r) => (r && r.kind === "refusal" ? { code: r.code } : r);
          return {
            scheduled: plain(
              await ctx.call("workspace.notify", {
                recipients: { principals: ["b"] },
                kind: "e2e.card",
                level: "info",
                text: "From the card",
                deliverAt: at,
                key: "card-k1",
              }),
            ),
            deleted: plain(await ctx.call("workspace.card.delete", { cardId: ctx.id })),
            outside: plain(
              await ctx.call("workspace.notify", {
                recipients: { principals: ["b"] },
                kind: "e2e.card",
                level: "info",
                text: "x",
                cardId: other,
              }),
            ),
          };
        },
        [deliverAt, Y],
      );
      const delivery = await waitFor(
        async () =>
          (await deliveries()).find(
            (d) => d.notificationKind === "e2e.card" && d.channelId === "inApp",
          ),
        6000,
      );
      const skew = delivery ? Math.abs(Date.parse(delivery.at) - Date.parse(deliverAt)) : null;
      const inbox = await (await api("GET", "/me/notifications", "b")).json();
      const item = inbox.items.find((x) => x.kind === "e2e.card");
      return {
        ok:
          out.scheduled?.status === "scheduled" &&
          out.deleted?.code === "notExposed" &&
          out.outside?.code === "outsideScope" &&
          skew !== null &&
          skew <= 1000 &&
          item?.cardId === P,
        detail: J({ out, skew, item: item && { cardId: item.cardId, text: item.text } }),
      };
    },
  );

  await R.check(
    "C11b an iframe app gets the same through the appHost bridge: the allow-list in tools/list, a scheduled delivery, delete refused, another card outside its scope",
    async () => {
      await call(A.page, "workspace.nav.focus", { cardId: AP });
      const frameEl = A.page.locator("main iframe[data-chlorofil-app]");
      await frameEl.waitFor({ timeout: 10000 });
      const frame = await waitFor(
        async () => (await frameEl.elementHandle())?.contentFrame(),
        5000,
      );
      await frame.waitForSelector("body[data-ready=true]", { timeout: 10000 });
      const tools = (await frame.locator("#tools").innerText()).split(" ");
      const deliverAt = iso(2000);
      await frame.evaluate(
        ([at, other]) => {
          document.body.dataset.deliverAt = at;
          document.body.dataset.other = other;
        },
        [deliverAt, Y],
      );
      for (const id of ["notify", "del", "outside", "people"])
        await frame.locator(`#${id}`).click();
      const read = async (id) =>
        JSON.parse((await frame.locator(`#r-${id}`).innerText()) || "null");
      const results = await waitFor(async () => {
        const r = {
          notify: await read("notify"),
          del: await read("del"),
          outside: await read("outside"),
          people: await read("people"),
        };
        return Object.values(r).every(Boolean) ? r : null;
      }, 8000);
      const delivery = await waitFor(
        async () =>
          (await deliveries()).find(
            (d) => d.notificationKind === "e2e.app" && d.channelId === "inApp",
          ),
        6000,
      );
      const skew = delivery ? Math.abs(Date.parse(delivery.at) - Date.parse(deliverAt)) : null;
      const provisions = ["workspace.notify", "workspace.notify.cancel", "workspace.people.list"];
      return {
        ok:
          provisions.every((t) => tools.includes(t)) &&
          !tools.some((t) => t.startsWith("workspace.card.")) &&
          results?.notify.isError === false &&
          results.notify.data?.status === "scheduled" &&
          results.del.isError === true &&
          results.del.data?.code === "notExposed" &&
          results.outside.isError === true &&
          results.outside.data?.code === "outsideScope" &&
          results.people.isError === false &&
          Array.isArray(results.people.data?.items) &&
          skew !== null &&
          skew <= 1000,
        detail: J({ tools, results, skew }),
      };
    },
  );
}

if (want("S1")) {
  await R.check(
    "S1 the Web Components shell with the backend: the bell counts B's unread, the inbox sheet lists them, the settings sheet renders the ticket-desk form from configSchema with theme-following controls (dark scheme, primary accent, own select arrow)",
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
              getToken: () => Promise.resolve("user:b"),
              pollSeconds: 2,
            },
          };
        },
        [fake.url, WS],
      );
      const count = await waitFor(async () => {
        const c = Number(
          await page
            .locator("chlorofil-workspace [data-inbox-count]")
            .getAttribute("data-inbox-count"),
        );
        return c > 0 ? c : null;
      }, 10000);
      await page.locator("chlorofil-workspace [data-inbox-button]").click();
      const items = await page
        .locator('chlorofil-workspace [data-sheet="inbox"] [data-notification]')
        .count();
      await page.keyboard.press("Escape");
      await page.evaluate(() =>
        document
          .querySelector("chlorofil-workspace")
          .commands.callTool("ui.notifications.open", {}, "ui"),
      );
      const sheet = page.locator('chlorofil-workspace [data-sheet="notifications"]');
      await sheet.waitFor({ timeout: 5000 });
      const mine = sheet.locator('[data-section="channels"]');
      await mine.locator("#chlorofil-channel-kind").selectOption("ticket-desk");
      const fields = await mine
        .locator("[data-field]")
        .evaluateAll((els) => els.map((e) => e.getAttribute("data-field")));
      const look = await controlLook(sheet);
      await mine.getByRole("button", { name: "Add channel" }).click();
      const required = await mine.locator('[data-field-error="required"]').count();
      await context.close();
      contexts.delete(context);
      return {
        ok:
          !!count &&
          items >= 1 &&
          J(fields) === J(["queue", "priority", "assignOnCreate"]) &&
          required === 2 &&
          themedControls(look, "dark"),
        detail: J({ count, items, fields, required, look }),
      };
    },
  );
}

if (want("S5")) {
  await R.check(
    "S5 the Web Components settings sheet keeps an open channel edit's draft when the list is read again (another channel removed), and Save returns focus to Edit",
    async () => {
      const channel = async (title) =>
        (
          await api("POST", "/me/notification-channels", "b", {
            kind: "email",
            title,
            config: { address: "b@example.com" },
          })
        ).json();
      const first = await channel("Draft one");
      const second = await channel("Draft two");
      const { context, page } = await openStage(browser, {
        hash: hostPage("wc") + fake.query(WS, { user: "b" }),
        consoleLog: log,
        tag: "WC",
      });
      contexts.add(context);
      await page.locator("chlorofil-workspace [data-inbox-button]").waitFor({ timeout: 15000 });
      await page.evaluate(() =>
        document
          .querySelector("chlorofil-workspace")
          .commands.callTool("ui.notifications.open", {}, "ui"),
      );
      const mine = page.locator(
        'chlorofil-workspace [data-sheet="notifications"] [data-section="channels"]',
      );
      const row = (id) => mine.locator(`[data-channel="${id}"]`);
      await row(first.id).locator("[data-channel-edit]").click();
      const name = row(first.id).locator("[data-edit-channel] input").first();
      await name.fill("Kept draft");
      await row(second.id).getByRole("button", { name: "Remove" }).click();
      await row(second.id).waitFor({ state: "detached", timeout: 5000 });
      const draft = await name.inputValue({ timeout: 2000 }).catch(() => null);
      await row(first.id).locator("[data-channel-save]").press("Enter");
      const back = await waitFor(
        () =>
          row(first.id)
            .locator("[data-channel-edit]")
            .evaluate((el) => el.getRootNode().activeElement === el),
        3000,
      );
      await api("DELETE", `/me/notification-channels/${first.id}`, "b");
      await context.close();
      contexts.delete(context);
      return { ok: draft === "Kept draft" && !!back, detail: J({ draft, back: !!back }) };
    },
  );
}

/** A notification from A to `user` through the API. */
const notifyApi = (user, kind, text) =>
  api("POST", `/workspaces/${WS}/notifications`, "a", {
    recipients: { principals: [user] },
    kind,
    level: "info",
    text,
  });
/** UTC `HH:MM` at `ms` from now. */
const hhmm = (ms) => new Date(Date.now() + ms).toISOString().slice(11, 16);
/** `GET /me/notifications` reads in the fake's log so far (inbox re-reads). */
const inboxReads = () => fake.log.filter((l) => /^GET \/me\/notifications\?/.test(l)).length;

if (want("S3")) {
  await R.check(
    "S3 workspace channels in the React settings for the root's owner: add a webhook, edit its title and turn it off (the secret kept: the test delivery still verifies), send test, remove; an editor of one card sees no workspace section",
    async () => {
      await call(A.page, "ui.notifications.open");
      const sheet = A.page.locator('[data-sheet="notifications"]');
      const section = sheet.locator('[data-section="workspace-channels"]');
      await section.waitFor({ timeout: 5000 });
      const add = section.locator("[data-add-channel]");
      await add.locator("select").first().selectOption("webhook");
      const secret = "workspace-secret-0123";
      await add.locator('[data-field="url"] input').fill("https://hooks.example.test/team");
      await add.locator('[data-field="secret"] input').fill(secret);
      await add.getByRole("button", { name: "Add channel" }).click();
      const row = section.locator('[data-channel-kind="webhook"]');
      await row.waitFor({ timeout: 5000 });
      const id = await row.getAttribute("data-channel");
      await row.locator("[data-channel-edit]").click();
      const form = row.locator("[data-edit-channel]");
      await form.waitFor({ timeout: 5000 });
      const secretShown = await form.locator('[data-field="secret"] input').inputValue();
      await form.locator("input").first().fill("Team hook");
      await form.locator("[data-channel-enabled]").uncheck();
      await form.locator("[data-channel-save]").click();
      const off = await section
        .locator(`[data-channel="${id}"][data-channel-off]`, { hasText: "Team hook" })
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      const saved = await sheet
        .locator("[data-settings-status]", { hasText: "Team hook saved" })
        .count();
      const listed = (
        await (await api("GET", `/workspaces/${WS}/notification-channels`, "a")).json()
      ).items.find((c) => c.id === id);
      await section
        .locator(`[data-channel="${id}"]`)
        .getByRole("button", { name: "Send test" })
        .click();
      const delivery = await waitFor(
        async () => (await deliveries()).find((d) => d.channelId === id && d.test),
        5000,
      );
      const verifies =
        delivery?.headers?.["X-Chlorofil-Signature"] ===
        `sha256=${createHmac("sha256", secret)
          .update(delivery?.body ?? "")
          .digest("hex")}`;
      await section
        .locator(`[data-channel="${id}"]`)
        .getByRole("button", { name: "Remove" })
        .click();
      const removed = await waitFor(async () => {
        const list = await (
          await api("GET", `/workspaces/${WS}/notification-channels`, "a")
        ).json();
        return list.items.every((c) => c.id !== id) &&
          (await section.locator(`[data-channel="${id}"]`).count()) === 0
          ? true
          : null;
      }, 5000);
      await A.page.keyboard.press("Escape");
      await call(B.page, "ui.notifications.open");
      const bSheet = B.page.locator('[data-sheet="notifications"]');
      await bSheet.locator('[data-section="channels"]').waitFor({ timeout: 5000 });
      await sleep(1000);
      const bSection = await bSheet.locator('[data-section="workspace-channels"]').count();
      await B.page.keyboard.press("Escape");
      return {
        ok:
          !!id &&
          secretShown === "" &&
          off &&
          saved === 1 &&
          listed?.title === "Team hook" &&
          listed?.enabled === false &&
          listed?.config?.url === "https://hooks.example.test/team" &&
          listed?.config?.secret === undefined &&
          verifies &&
          !!removed &&
          bSection === 0,
        detail: J({ id, secretShown, off, saved, listed, verifies, removed, bSection }),
      };
    },
  );
}

if (want("S4")) {
  await R.check(
    "S4 the fake honours digest and quiet hours: hourly holds D's email deliveries (inbox at once) and POST /_fake/flush sends one digest with both; inside quiet hours (UTC) the email is held and flushed marked quiet; a channel test is never held",
    async () => {
      await api("POST", `/workspaces/${WS}/cards/root/grants`, "a", {
        principal: { kind: "user", id: "d" },
        role: "viewer",
      });
      const mail = await (
        await api("POST", "/me/notification-channels", "d", {
          kind: "email",
          title: "D mail",
          config: { address: "d@example.com" },
        })
      ).json();
      const ofD = async (text) =>
        (await deliveries()).filter((x) => x.user === "d" && x.text.includes(text));
      await api("PUT", "/me/notification-preferences", "d", { matrix: {}, digest: "hourly" });
      await notifyApi("d", "e2e.digest", "Digest one");
      await notifyApi("d", "e2e.digest", "Digest two");
      await sleep(300);
      const inbox = (await ofD("Digest")).filter((x) => x.channelId === "inApp").length;
      const early = (await ofD("Digest")).filter((x) => x.channelId === mail.id).length;
      const held = (await fake.json("GET", "/_fake/held")).items.filter((h) => h.user === "d");
      await api("POST", "/_fake/flush");
      const digest = (await deliveries()).filter(
        (x) => x.user === "d" && x.channelId === mail.id && x.digest === "hourly",
      );
      await api("PUT", "/me/notification-preferences", "d", {
        matrix: {},
        digest: "instant",
        quietHours: { start: hhmm(-3_600_000), end: hhmm(3_600_000), tz: "UTC" },
      });
      await notifyApi("d", "e2e.quiet", "Quiet one");
      await api("POST", `/me/notification-channels/${mail.id}/test`, "d");
      await sleep(300);
      const quietInbox = (await ofD("Quiet one")).filter((x) => x.channelId === "inApp").length;
      const quietEarly = (await ofD("Quiet one")).filter((x) => x.channelId === mail.id).length;
      const tested = (await deliveries()).some((x) => x.channelId === mail.id && x.test);
      await api("POST", "/_fake/flush");
      const quietLate = (await ofD("Quiet one")).filter(
        (x) => x.channelId === mail.id && x.quiet === true,
      ).length;
      await api("PUT", "/me/notification-preferences", "d", { matrix: {}, digest: "instant" });
      return {
        ok:
          inbox === 2 &&
          early === 0 &&
          held.length === 2 &&
          held.every((h) => h.digest === "hourly") &&
          digest.length === 1 &&
          digest[0].notificationIds?.length === 2 &&
          quietInbox === 1 &&
          quietEarly === 0 &&
          tested &&
          quietLate === 1,
        detail: J({
          inbox,
          early,
          held,
          digest: digest.map((x) => x.notificationIds),
          quietInbox,
          quietEarly,
          tested,
          quietLate,
        }),
      };
    },
  );
}

if (want("S6")) {
  await R.check(
    "S6 the user stream resumes: B's stream cut, a notification sent meanwhile is replayed after lastEventId (bell counts it, no inbox re-read); with the feed forgotten the resume gets user.reset and B reads the inbox again",
    async () => {
      const start = await bellCount(B.page);
      await notifyApi("b", "e2e.replay", "Replay one");
      const seen = await waitFor(async () => (await bellCount(B.page)) > start, 8000);
      const reads = inboxReads();
      const resumes = fake.log.filter((l) => /^GET \/me\/stream\?lastEventId=/.test(l)).length;
      await api("POST", "/_fake/user-streams/close?user=b");
      await notifyApi("b", "e2e.replay", "Replay two");
      const counted = await waitFor(async () => (await bellCount(B.page)) > start + 1, 10000);
      const replayed = await waitFor(
        () => fake.log.some((l) => /^user replay b [1-9]/.test(l)),
        5000,
      );
      const resumed =
        fake.log.filter((l) => /^GET \/me\/stream\?lastEventId=/.test(l)).length > resumes;
      await sleep(1000);
      const noReread = inboxReads() === reads;
      await api("POST", "/_fake/user-streams/close?user=b&forget=true");
      const reset = await waitFor(() => fake.log.some((l) => l === "user reset b"), 10000);
      const reread = await waitFor(() => inboxReads() > reads, 5000);
      return {
        ok: !!seen && !!counted && !!replayed && resumed && noReread && !!reset && !!reread,
        detail: J({ seen, counted, replayed, resumed, noReread, reset, reread }),
      };
    },
  );
}

if (want("C9")) {
  await R.check(
    "C9a workspace.notify with deliverAt 2 s ahead and key k1, every browser context closed: delivered at deliverAt (± 1 s) and listed in B's inbox on the next open",
    async () => {
      const deliverAt = iso(2000);
      const made = await call(A.page, "workspace.notify", {
        recipients: { principals: ["b"] },
        kind: "e2e.sched",
        level: "info",
        text: "Due soon",
        deliverAt,
        key: "k1",
      });
      await closeAll();
      const delivery = await waitFor(
        async () =>
          (await deliveries()).find((d) => d.notificationKind === "e2e.sched" && d.user === "b"),
        6000,
      );
      const skew = delivery ? Math.abs(Date.parse(delivery.at) - Date.parse(deliverAt)) : null;
      B = await profile("B", "b");
      await B.page.locator("[data-inbox-button]").first().click();
      const listed = await B.page
        .locator('[data-sheet="inbox"] [data-kind="e2e.sched"]', { hasText: "Due soon" })
        .waitFor({ timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
      await B.page.keyboard.press("Escape");
      return {
        ok: made.data?.status === "scheduled" && skew !== null && skew <= 1000 && listed,
        detail: J({ made: made.data, skew, listed }),
      };
    },
  );

  await R.check(
    "C9b posting k1 again before it is due replaces it: one delivery, the second text",
    async () => {
      A = await profile("A", "a");
      const one = await call(A.page, "workspace.notify", {
        recipients: { principals: ["b"] },
        kind: "e2e.sched2",
        level: "info",
        text: "first",
        deliverAt: iso(3000),
        key: "k1",
      });
      const two = await call(A.page, "workspace.notify", {
        recipients: { principals: ["b"] },
        kind: "e2e.sched2",
        level: "info",
        text: "second",
        deliverAt: iso(2000),
        key: "k1",
      });
      await closeAll();
      await sleep(4500);
      const got = (await deliveries()).filter(
        (d) => d.notificationKind === "e2e.sched2" && d.channelId === "inApp",
      );
      return {
        ok:
          one.data?.status === "scheduled" &&
          two.data?.replaced === true &&
          got.length === 1 &&
          got[0].text === "second",
        detail: J({ one: one.data, two: two.data, got: got.map((d) => d.text) }),
      };
    },
  );

  await R.check(
    "C9c workspace.notify.cancel { key: k1 } before it is due leaves no delivery; a second cancel is 404 (notFound)",
    async () => {
      A = await profile("A", "a");
      const made = await call(A.page, "workspace.notify", {
        recipients: { principals: ["b"] },
        kind: "e2e.sched3",
        level: "info",
        text: "never",
        deliverAt: iso(2000),
        key: "k1",
      });
      const cancel = await call(A.page, "workspace.notify.cancel", { key: "k1" });
      const again = await call(A.page, "workspace.notify.cancel", { key: "k1" });
      await closeAll();
      await sleep(3000);
      const got = (await deliveries()).filter((d) => d.notificationKind === "e2e.sched3");
      const second404 = fake.log.filter((l) =>
        /^DELETE \/workspaces\/[^ ]+\/notifications\/scheduled\/k1 404$/.test(l),
      ).length;
      return {
        ok:
          made.data?.status === "scheduled" &&
          !cancel.isError &&
          again.isError &&
          again.data?.code === "notFound" &&
          got.length === 0 &&
          second404 === 1,
        detail: J({ cancel: cancel.isError, again: again.data, got: got.length, second404 }),
      };
    },
  );

  await R.check(
    "C9d workspace.notify.batch (decision 306): three reminders in one POST …/notifications/batch; the two for B are delivered at deliverAt (± 1 s), the one to a principal without access is a 400 problem in its place",
    async () => {
      A = await profile("A", "a");
      const posts = () =>
        fake.log.filter((l) => /^POST \/workspaces\/[^ ]+\/notifications(\/batch)? /.test(l));
      const before = posts().length;
      const deliverAt = iso(2000);
      const reminder = (key, text, principal = "b") => ({
        recipients: { principals: [principal] },
        kind: "e2e.batch",
        level: "info",
        text,
        deliverAt,
        key,
      });
      const made = await call(A.page, "workspace.notify.batch", {
        items: [reminder("kb1", "one"), reminder("kb2", "two"), reminder("kb3", "three", "nobody")],
      });
      const sent = posts().slice(before);
      await closeAll();
      const got = await waitFor(async () => {
        const list = (await deliveries()).filter(
          (d) => d.notificationKind === "e2e.batch" && d.channelId === "inApp",
        );
        return list.length >= 2 ? list : null;
      }, 6000);
      await sleep(500);
      const all = (await deliveries()).filter(
        (d) => d.notificationKind === "e2e.batch" && d.channelId === "inApp",
      );
      const skews = (got ?? []).map((d) => Math.abs(Date.parse(d.at) - Date.parse(deliverAt)));
      const results = made.data?.results ?? [];
      return {
        ok:
          !made.isError &&
          sent.length === 1 &&
          / 200$/.test(sent[0] ?? "") &&
          /\/notifications\/batch /.test(sent[0] ?? "") &&
          results.length === 3 &&
          results[0]?.receipt?.status === "scheduled" &&
          results[1]?.receipt?.key === "kb2" &&
          results[2]?.problem?.status === 400 &&
          made.data?.failed === 1 &&
          all.length === 2 &&
          all.every((d) => d.user === "b") &&
          J(all.map((d) => d.text).sort()) === J(["one", "two"]) &&
          skews.every((x) => x <= 1000),
        detail: J({ made: made.data, sent, all: all.map((d) => [d.user, d.text]), skews }),
      };
    },
  );
}

/* ================================================================== Web Push (production build) */

const PUSH_STUB = () => {
  const subscription = {
    endpoint: "https://push.example.test/send/e2e",
    expirationTime: null,
    options: { userVisibleOnly: true },
    getKey: () => null,
    toJSON() {
      return {
        endpoint: this.endpoint,
        expirationTime: null,
        keys: {
          p256dh:
            "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U",
          auth: "tBHItJI5svbpez7KI4CCXg",
        },
      };
    },
    unsubscribe: async () => true,
  };
  let current = null;
  PushManager.prototype.subscribe = async function () {
    current = subscription;
    return subscription;
  };
  PushManager.prototype.getSubscription = async function () {
    return current;
  };
};

if (want("C8")) {
  if (!A) await freshFake();
  await closeAll();
  await api("POST", `/workspaces/${WS}/cards/${Y}/grants`, "a", {
    principal: { kind: "user", id: "b" },
    role: "editor",
  });
  await R.check(
    "C8 Web Push (production build, fake VAPID key, the fixture service worker): Turn on push posts the subscription; the service worker shows the pushed notification and its click opens the card",
    async () => {
      const pushBrowser = await launch({ channel: "chromium" });
      try {
        const { context, page } = await openStage(pushBrowser, {
          url: urlFor(prodApp.url, "a"),
          dev: false,
          permissions: ["notifications"],
          initScripts: [PUSH_STUB],
          consoleLog: log,
          tag: "push",
        });
        contexts.add(context);
        await page.evaluate(async () => {
          await navigator.serviceWorker.register("/push-sw.js");
          await navigator.serviceWorker.ready;
        });
        await page.goto(urlFor(prodApp.url, "a", "#/settings/channels"), { waitUntil: "load" });
        const sheet = page.locator('[data-sheet="notifications"]');
        await sheet.waitFor({ timeout: 10000 });
        await sheet.locator("[data-push-enable]").click();
        await sheet
          .locator("[data-settings-status]", { hasText: "Push is on" })
          .waitFor({ timeout: 5000 });
        const subscribed = await waitFor(
          () => fake.log.some((l) => l === "push subscribed a"),
          3000,
        );
        await page.keyboard.press("Escape");
        await api("POST", `/workspaces/${WS}/notifications`, "b", {
          recipients: { principals: ["a"] },
          kind: "e2e.push",
          level: "info",
          text: "Look at Project Y",
          cardId: Y,
        });
        const push = await waitFor(
          async () =>
            (await deliveries()).find(
              (d) => d.kind === "webPush" && d.user === "a" && d.notificationKind === "e2e.push",
            ),
          5000,
        );
        const worker = await waitFor(() => context.serviceWorkers()[0], 5000);
        const shown = await worker.evaluate(async (payload) => {
          const event = new PushEvent("push", { data: JSON.stringify(payload) });
          const pending = [];
          event.waitUntil = (promise) => pending.push(promise);
          self.dispatchEvent(event);
          await Promise.all(pending);
          const list = await self.registration.getNotifications();
          return list.map((x) => ({ title: x.title, body: x.body, data: x.data }));
        }, push?.payload ?? {});
        const before = await stageId(page);
        await worker.evaluate(async () => {
          const [first] = await self.registration.getNotifications();
          if (!first) return;
          const event = new NotificationEvent("notificationclick", { notification: first });
          const pending = [];
          event.waitUntil = (promise) => pending.push(promise);
          self.dispatchEvent(event);
          await Promise.all(pending);
        });
        const opened = await waitFor(async () => (await stageId(page)) === Y, 5000, 100);
        contexts.delete(context);
        return {
          ok:
            !!subscribed &&
            !!push &&
            shown.length === 1 &&
            shown[0].body === "Look at Project Y" &&
            shown[0].data?.cardId === Y &&
            before !== Y &&
            !!opened,
          detail: J({ subscribed, payload: push?.payload, shown, before, opened }),
        };
      } finally {
        await pushBrowser.close();
      }
    },
  );
}

if (want("C2", "C10", "S2")) {
  await closeAll();
  await freshFake("L0,L1,L2,L3", ["--auth", "bearer", "--features", "notifications"]);
  const solo = await profile("A3", "a");
  if (want("C10")) {
    await R.check(
      "C10b at L3 with bearer auth workspace.people.list returns the caller only",
      async () => {
        const people = await call(solo.page, "workspace.people.list", { cardId: Y });
        return {
          ok: J(people.data?.items) === J([{ id: "a", name: "A" }]),
          detail: J(people.data),
        };
      },
    );
  }
  if (want("C2")) {
    await R.check(
      "C2b without features.activity the activity card is this device's log, as in 5e (its first entry the card's own creation)",
      async () => {
        await call(solo.page, "ui.activity.open");
        const dialog = solo.page.locator("main").first();
        await dialog.locator("[data-activity-list]").waitFor({ timeout: 5000 });
        const first = await dialog.locator("[data-activity-entry]").first().innerText();
        await call(solo.page, "workspace.card.rename", { cardId: O, title: "Local rename" });
        const entry = await waitFor(async () => {
          const first = dialog.locator("[data-activity-entry]").first();
          const text = await first.innerText();
          return /You/.test(text) &&
            /Local rename/.test(text) &&
            (await first.locator("[data-activity-undo]").count()) === 1
            ? text
            : null;
        }, 5000);
        const asked = fake.log.some((l) => /\/activity/.test(l));
        await solo.page.keyboard.press("Escape");
        return {
          ok: /You/.test(first) && /Activity/.test(first) && !!entry && !asked,
          detail: J({ first, entry, asked }),
        };
      },
    );
  }
  await closeAll();
  await freshFake("L0,L1,L2,L3", [], null);
  const anonymous = await profile("A4", null);
  if (want("C10")) {
    await R.check("C10c with auth none workspace.people.list is { items: [] }", async () => {
      const people = await call(anonymous.page, "workspace.people.list", {});
      return {
        ok: !people.isError && J(people.data) === J({ items: [] }),
        detail: J(people.data),
      };
    });
  }
  if (want("S2")) {
    await R.check(
      "S2 without notifications workspace.notify is refused (Problem not-implemented) and no bell shows",
      async () => {
        const r = await call(anonymous.page, "workspace.notify", {
          recipients: { principals: ["b"] },
          kind: "e2e.x",
          level: "info",
          text: "x",
        });
        const bell = await anonymous.page.locator("[data-inbox-button]").count();
        return {
          ok:
            r.isError &&
            r.data?.code === "refused" &&
            r.data?.params?.problem === "urn:chlorofil:problem:not-implemented" &&
            bell === 0,
          detail: J({ r: r.data, bell }),
        };
      },
    );
  }
}

if (want("S5")) {
  await closeAll();
  await freshFake("L0,L1", ["--auth", "bearer", "--features", "activity"]);
  const doc = await profile("D5", "a");
  await R.check(
    "S5 document mode (L1 without L2) with features.activity: a rename's PUT …/document carries meta, so the backend's activity entry keeps the tool, the audit id and the user actor",
    async () => {
      const made = await call(doc.page, "workspace.card.create", {
        parentId: "root",
        type: "note",
        title: "Doc note",
      });
      await sleep(800);
      const renamed = await call(doc.page, "workspace.card.rename", {
        cardId: made.data?.id ?? "",
        title: "Doc rename",
      });
      let seen = null;
      const entry = await waitFor(async () => {
        const list = await (await api("GET", `/workspaces/${WS}/activity?limit=5`, "a")).json();
        seen = list;
        return list.items?.find((e) => e.summary?.includes("Doc rename"));
      }, 8000);
      return {
        ok:
          !renamed.isError &&
          entry?.tool === "workspace.card.rename" &&
          entry.operation === "update" &&
          entry.actor?.kind === "user" &&
          typeof entry.auditId === "string",
        detail: J(entry ?? { renamed, seen }),
      };
    },
  );
}

if (want("S7")) {
  await closeAll();
  await freshFake();
  const late = await profile("L7", "a");
  await fake.stop();
  await late.page.reload({ waitUntil: "load" });
  await registryReady(late.page);
  await late.page.locator("main").waitFor({ timeout: 10000 });
  const hasTool = (name) =>
    late.page.evaluate(
      (n) => window.__chlorofil.registry.listTools("ui").some((t) => t.name === n),
      name,
    );
  await R.check(
    "S7 capabilities that arrive after load (backend down at reload) turn on the bell, the share tools, workspace.notify and the server activity feed without a remount",
    async () => {
      const before = {
        bell: await late.page.locator("[data-inbox-button]").count(),
        share: await hasTool("workspace.share.grant"),
        inbox: await hasTool("ui.inbox.open"),
      };
      await freshFake();
      const after = await waitFor(async () => {
        const state = {
          bell: await late.page.locator("[data-inbox-button]").count(),
          share: await hasTool("workspace.share.grant"),
          inbox: await hasTool("ui.inbox.open"),
        };
        return state.bell > 0 && state.share && state.inbox ? state : null;
      }, 40000);
      const notified = await call(late.page, "workspace.notify", {
        recipients: { principals: ["a"] },
        kind: "e2e.late",
        level: "info",
        text: "Late capabilities",
      });
      const writable = await waitFor(
        () =>
          late.page.evaluate(
            () =>
              window.__chlorofil.registry.checkCall(
                "workspace.card.create",
                { parentId: "root", type: "note" },
                "ui",
              ) === true,
          ),
        10000,
      );
      const opened = await call(late.page, "ui.activity.open");
      const listShown = await late.page
        .locator("main [data-activity-list]")
        .first()
        .waitFor({ timeout: 15000 })
        .then(
          () => true,
          () => false,
        );
      const feed = await waitFor(
        () => fake.log.some((l) => /^GET \/workspaces\/[^ /]+\/activity\?/.test(l)),
        15000,
      );
      await late.page.keyboard.press("Escape");
      return {
        ok:
          before.bell === 0 &&
          !before.share &&
          !before.inbox &&
          !!after &&
          !notified.isError &&
          !!writable &&
          !opened.isError &&
          listShown &&
          !!feed,
        detail: J({
          before,
          after,
          notified: notified.data,
          writable,
          opened,
          listShown,
          feed,
        }),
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
prodApp.close();

await browser.close();
R.finish();
