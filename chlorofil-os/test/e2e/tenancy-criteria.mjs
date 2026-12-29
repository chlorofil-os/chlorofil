/**
 * Multi-workspace M5 — tenants and members in the shell (spec 05-shell §1.3, decisions 317–320),
 * against the contract fake (contract/fake/server.mjs, tenants `acme` and `globex`, admin `admin`
 * in both, decision 312) on every host `E2E_SHELL` names (default `react` and `wc`; `shellHosts`).
 * The React host is the backend variant in development mode (test/e2e/out/builds/backend-dev)
 * served from a loopback port of its own, the others their dev-server host pages; both take
 * `?backend=&ws=&token=user:<name>&poll=2`. Registry calls and state reads go through
 * `window.__chlorofil.registry`, else the `<chlorofil-workspace>` element's `commands`.
 * IDs (each prefixed with the host): T1 the workspace menu's Tenants group and the tenant picker
 * switch tenants, a single-tenant user sees neither; T2 the Members tab lists a workspace's root
 * grants and, for an admin, the tenant's members; T3 changing a role in either scope reaches the
 * backend, demoting the last admin shows `lastAdmin` inline; T4 removing a member's root grant
 * moves that member's open tab off with "You no longer have access"; T5 losing the last workspace
 * shows the empty state, whose New workspace opens one; T6 a workspace deleted on the backend
 * (410 `workspace-gone`) moves the tab off with "This workspace was deleted"; T7 the same in
 * document mode (L0/L1, decision 320); T8 a tab that started without the backend offers the share
 * tools and redeems a share link once the backend answers (decision 129); T9 after a workspace
 * switch a server notice keeps its card. On all six framework shells: T10 a refused tenant switch
 * or role change puts the select back; T11 the Members tab appears in a dialog opened before the
 * backend answered; T12 an open rename field survives a list change; T13 the New workspace form's
 * root type select (`?rootTypes=`); T14 the empty state says why the last workspace is gone. T15,
 * without a backend: no tenant chrome at all.
 * Usage: npm run test:e2e -- tenancy-criteria   (env: ONLY=T1,T2,..., E2E_SHELL, DEBUG=1)
 */
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  BASE_URL,
  BUILDS,
  REPO,
  captureConsole,
  createReporter,
  J,
  launch,
  untilWith,
  freePort,
  serveBuild,
} from "./lib.mjs";
import { shellHosts } from "./hosts.mjs";

const R = createReporter("tenancy-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const FAKE = join(REPO, "contract", "fake", "server.mjs");
const DIST = join(BUILDS, "backend-dev");
const HOSTS = shellHosts();
const until = untilWith({ timeout: 10000, swallow: true });

const log = [];
const browser = await launch({ e2eWorkspace: false });
const app = HOSTS.some((h) => h.id === "react") ? await serveBuild(DIST) : null;

/** Starts the fake on `port` with `levels` and `extra` flags; resolves once it listens. */
function startFake(port, levels, extra = []) {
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
        if (process.env.DEBUG) console.log(`fake: ${line}`);
        if (line.startsWith("listening")) {
          clearTimeout(timer);
          resolve(child);
        }
      }
    });
  });
}

/** A fake on a free port: its base URL, a fetch as a bearer user, and its stop. */
async function fake(levels, extra = []) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const child = await startFake(port, levels, extra);
  const api = async (method, path, body, user = "admin") => {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: {
        Authorization: `Bearer user:${user}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: J(body) }),
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { status: res.status, json };
  };
  return { url, api, stop: () => child.kill("SIGTERM") };
}

/** The page URL of `host` against the fake at `backend`, as `user`, opening `ws`. */
function pageUrl(host, backend, user, ws) {
  const query = `backend=${encodeURIComponent(backend)}&ws=${ws}&token=user:${user}&poll=2`;
  return host.id === "react" ? `${app.url}?${query}` : `${BASE_URL}${host.path}?${query}`;
}

/** A new context and page at `url`, once its registry answers. */
async function openPage(url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  captureConsole(page, log);
  if (process.env.DEBUG) page.on("console", (m) => console.log(`[page] ${m.type()} ${m.text()}`));
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(
    () =>
      !!(window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands),
    null,
    { timeout: 20000 },
  );
  return { context, page };
}

/** The tenants and the directory as the page's registry lists them. */
const state = (page) =>
  page.evaluate(async () => {
    const reg =
      window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
    const t = await reg.callTool("workspace.tenant.list", {}, "ui");
    const d = await reg.callTool("workspace.directory.list", {}, "ui");
    const tenants = t.structuredContent?.tenants ?? [];
    const workspaces = d.structuredContent?.workspaces ?? [];
    return {
      tenant: tenants.find((x) => x.active)?.id ?? null,
      tenants: tenants.map((x) => x.id),
      active: workspaces.find((w) => w.active)?.id ?? null,
      ids: workspaces.map((w) => w.id),
    };
  });

/** Opens the workspace menu. */
async function openMenu(page) {
  await page.getByRole("button", { name: "Workspace menu", exact: true }).first().click();
  await page.locator("[data-menu-item]").first().waitFor({ state: "visible", timeout: 5000 });
}

/** Opens Manage workspaces through the menu; its dialog locator. */
async function openManage(page) {
  await openMenu(page);
  await page.locator('[data-menu-item][data-label="Manage workspaces…"]').first().click();
  const dialog = page.locator('[data-dialog="workspaces"], dialog[open]').filter({
    has: page.locator("[data-workspace-row], [data-workspaces-tab]"),
  });
  await dialog.first().waitFor({ state: "visible", timeout: 5000 });
  return dialog.first();
}

/** Closes whatever dialog or menu is open. */
async function escape(page) {
  await page.keyboard.press("Escape");
  await page.waitForTimeout(150);
}

/** Whether `text` shows anywhere on the page (toasts included, open shadow roots pierced). */
const shows = (page, text) =>
  page
    .getByText(text, { exact: false })
    .first()
    .isVisible()
    .catch(() => false);

const A1 = "a0000000-0000-4000-8000-0000000000a1";
const A2 = "a0000000-0000-4000-8000-0000000000a2";
const G1 = "c0000000-0000-4000-8000-0000000000c1";
const W1 = "d0000000-0000-4000-8000-0000000000d1";
const W2 = "d0000000-0000-4000-8000-0000000000d2";
const CARD = "e0000000-0000-4000-8000-0000000000e1";

/** A card under the root as the backend's `CardWrite`. */
const newCard = (cardId, title) => ({
  id: cardId,
  parentId: "root",
  orderKey: "V",
  type: "container",
  title,
  autoTitle: false,
  data: {},
});

/** The names of the tools the page's registry offers its user; empty before it booted. */
const toolNames = (page) =>
  page.evaluate(() => {
    const reg =
      window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
    return (reg?.listTools("ui") ?? []).map((tool) => tool.name);
  });

/** The open workspace's focused card, the root's cards and the notices. */
const stage = (page) =>
  page.evaluate(() => {
    const { store } = window.__chlorofil?.mount ?? document.querySelector("chlorofil-workspace");
    const { ui, tree, notices } = store.getState();
    return {
      focusId: ui.focusId,
      cardIds: tree.children.map((c) => c.id),
      notices: (notices ?? []).map((n) => ({ text: n.text, cardId: n.cardId ?? null })),
    };
  });

/** The root grant of `user` on workspace `ws`, as the fake lists it; null when none. */
async function rootGrant(api, ws, user) {
  const res = await api("GET", `/workspaces/${ws}/cards/root/grants`);
  const items = res.json?.items ?? res.json ?? [];
  return (Array.isArray(items) ? items : []).find(
    (g) => g.principal?.kind === "user" && g.principal?.id === user,
  );
}

/** `user`'s role in tenant `t` on the fake; null when not a member. */
async function tenantRole(api, t, user) {
  const res = await api("GET", `/tenants/${t}/members`);
  const items = res.json?.items ?? [];
  return items.find((m) => m.userId === user)?.role ?? null;
}

for (const host of HOSTS) {
  const id = (n) => `${host.id} ${n}`;
  const backend = await fake("L0,L1,L2,L3,L4", [
    "--features",
    "directoryEvents",
    "--tenants",
    "acme=admin:admin+b",
  ]);
  const { api } = backend;
  const pages = [];
  try {
    for (const [ws, title, tenantId] of [
      [A1, "Alpha", "acme"],
      [A2, "Beta", "acme"],
      [G1, "Gamma", "globex"],
    ]) {
      await api("POST", "/workspaces", { id: ws, title, tenantId });
    }
    for (const ws of [A1, A2]) {
      await api("POST", `/workspaces/${ws}/cards/root/grants`, {
        principal: { kind: "user", id: "b" },
        role: "editor",
      });
    }
    const admin = await openPage(pageUrl(host, backend.url, "admin", A1));
    pages.push(admin);
    const { page } = admin;
    await until(async () => ((await state(page)).active === A1 ? true : null));

    if (want("T1")) {
      await openMenu(page);
      const acme = page.locator('[data-menu-item][data-label="Acme"]').first();
      const globex = page.locator('[data-menu-item][data-label="Globex"]').first();
      const menu = {
        role: await acme.getAttribute("role").catch(() => null),
        acmeChecked: await acme.getAttribute("aria-checked").catch(() => null),
        globex: await globex.isVisible().catch(() => false),
        label: await shows(page, "Tenants · Admin"),
      };
      await globex.click().catch(() => undefined);
      const switched = await until(async () => {
        const s = await state(page);
        return s.tenant === "globex" && s.active === G1 ? s : null;
      });
      await page.waitForTimeout(300);
      const dialog = await openManage(page);
      const picker = dialog.locator("[data-tenant-picker]");
      const pickerShown = await picker.isVisible().catch(() => false);
      await picker.selectOption("acme").catch(() => undefined);
      const back = await until(async () => {
        const s = await state(page);
        return s.tenant === "acme" && s.ids.includes(A1) ? s : null;
      });
      await escape(page);
      R.record(
        id(
          "T1 the Tenants group (Tenants · Admin, a menuitemradio per tenant, the active checked) and the tenant picker switch tenants (decision 317)",
        ),
        menu.role === "menuitemradio" &&
          menu.acmeChecked === "true" &&
          menu.globex &&
          menu.label &&
          !!switched &&
          pickerShown &&
          !!back,
        J({ menu, switched, pickerShown, back }),
      );
    }

    await until(async () => {
      const s = await state(page);
      if (s.active === A1) return true;
      await page.evaluate(async (ws) => {
        const reg =
          window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
        await reg.callTool("workspace.directory.open", { workspaceId: ws }, "ui");
      }, A1);
      return null;
    });

    let dialog = null;
    if (want("T2") || want("T3") || want("T4")) {
      dialog = await openManage(page);
      await dialog.locator('[data-workspaces-tab="members"]').click();
    }

    if (want("T2")) {
      const panel = dialog.locator("[data-members-panel]");
      const workspaceRows = await until(async () => {
        const ids = await panel
          .locator("[data-member-row]")
          .evaluateAll((rows) => rows.map((r) => r.getAttribute("data-member-row")));
        return ids.includes("b") ? ids : null;
      });
      const scopeShown = await dialog.locator("[data-member-scope]").isVisible();
      await dialog.locator("[data-member-scope]").selectOption("tenant");
      const tenantRows = await until(async () => {
        if ((await panel.getAttribute("data-members-panel")) !== "tenant") return null;
        const rows = await panel
          .locator("[data-member-row]")
          .evaluateAll((els) =>
            els.map((r) => [
              r.getAttribute("data-member-row"),
              r.querySelector("[data-member-role]")?.value ?? null,
            ]),
          );
        return rows.some(([u]) => u === "admin") && rows.some(([u]) => u === "b") ? rows : null;
      });
      const you = await panel
        .locator('[data-member-row="admin"]')
        .getByText("You", { exact: true })
        .isVisible()
        .catch(() => false);
      R.record(
        id(
          "T2 the Members tab lists the workspace's root grants and, for a tenant admin, the tenant's members with their roles and You (decision 318)",
        ),
        !!workspaceRows &&
          scopeShown &&
          !!tenantRows &&
          tenantRows.find(([u]) => u === "admin")?.[1] === "admin" &&
          tenantRows.find(([u]) => u === "b")?.[1] === "member" &&
          you,
        J({ workspaceRows, scopeShown, tenantRows, you }),
      );
    }

    if (want("T3")) {
      const panel = dialog.locator("[data-members-panel]");
      await dialog.locator("[data-member-scope]").selectOption("tenant");
      await until(async () =>
        (await panel.getAttribute("data-members-panel")) === "tenant" &&
        (await panel.locator('[data-member-row="b"]').count()) > 0
          ? true
          : null,
      );
      await panel.locator('[data-member-row="b"] [data-member-role]').selectOption("admin");
      const promoted = await until(async () =>
        (await tenantRole(api, "acme", "b")) === "admin" ? true : null,
      );
      await until(async () =>
        (await panel.locator('[data-member-row="b"] [data-member-role]').inputValue()) === "admin"
          ? true
          : null,
      );
      await panel.locator('[data-member-row="b"] [data-member-role]').selectOption("member");
      const demoted = await until(async () =>
        (await tenantRole(api, "acme", "b")) === "member" ? true : null,
      );
      await until(async () =>
        (await panel.locator('[data-member-row="b"] [data-member-role]').inputValue()) === "member"
          ? true
          : null,
      );
      await panel.locator('[data-member-row="admin"] [data-member-role]').selectOption("member");
      const lastAdmin = await until(async () => {
        const text = await panel
          .locator('[data-member-error][role="alert"]')
          .textContent()
          .catch(() => null);
        return text?.includes("The tenant needs at least one admin") ? text : null;
      });
      const stillAdmin = await tenantRole(api, "acme", "admin");
      await dialog.locator("[data-member-scope]").selectOption("workspace");
      await until(async () =>
        (await panel.getAttribute("data-members-panel")) === "workspace" &&
        (await panel.locator('[data-member-row="b"]').count()) > 0
          ? true
          : null,
      );
      await panel.locator('[data-member-row="b"] [data-member-role]').selectOption("viewer");
      const viewer = await until(async () =>
        (await rootGrant(api, A1, "b"))?.role === "viewer" ? true : null,
      );
      R.record(
        id(
          "T3 a role change reaches the backend in both scopes; demoting the last admin shows lastAdmin inline and changes nothing (decision 318)",
        ),
        !!promoted && !!demoted && !!lastAdmin && stillAdmin === "admin" && !!viewer,
        J({ promoted, demoted, lastAdmin, stillAdmin, viewer }),
      );
    }

    if (want("T4") || want("T5")) {
      const member = await openPage(pageUrl(host, backend.url, "b", A1));
      pages.push(member);
      const bPage = member.page;
      const opened = await until(async () => {
        const s = await state(bPage);
        return s.active === A1 && s.ids.includes(A2) ? s : null;
      });
      await openMenu(bPage);
      const noTenants =
        (await bPage.locator('[data-menu-item][data-label="Acme"]').count()) === 0 &&
        !(await shows(bPage, "Tenants ·"));
      await escape(bPage);

      if (want("T4")) {
        if (!dialog) {
          dialog = await openManage(page);
          await dialog.locator('[data-workspaces-tab="members"]').click();
        }
        const panel = dialog.locator("[data-members-panel]");
        const scope = dialog.locator("[data-member-scope]");
        if (await scope.isVisible().catch(() => false)) await scope.selectOption("workspace");
        const row = panel.locator('[data-member-row="b"]');
        await row.waitFor({ state: "visible", timeout: 8000 }).catch(() => undefined);
        await row.locator("[data-member-remove]").click();
        const revoked = await until(async () => ((await rootGrant(api, A1, "b")) ? null : true));
        const rowGone = await until(async () => ((await row.count()) === 0 ? true : null));
        const movedOff = await until(async () => {
          const s = await state(bPage);
          return s.active === A2 && !s.ids.includes(A1) ? s : null;
        }, 15000);
        const notice = await until(async () =>
          (await shows(bPage, "You no longer have access")) ? true : null,
        );
        R.record(
          id(
            'T4 Remove on a member row revokes the root grant; the member\'s open tab moves off with "You no longer have access"; a single-tenant member sees no tenant chrome (decisions 252, 317, 318)',
          ),
          !!opened && noTenants && !!revoked && !!rowGone && !!movedOff && !!notice,
          J({ opened: !!opened, noTenants, revoked, rowGone, movedOff, notice }),
        );
      }
      await escape(page);

      if (want("T5")) {
        const others = (await state(bPage)).ids;
        for (const ws of others) await api("DELETE", `/workspaces/${ws}`);
        const empty = bPage.locator("[data-empty-tenant]");
        const shown = await until(
          async () => ((await empty.isVisible().catch(() => false)) ? true : null),
          15000,
        );
        const title = await empty.textContent().catch(() => null);
        const tenantAttr = await empty.getAttribute("data-empty-tenant").catch(() => null);
        await bPage.keyboard.press("Escape");
        await bPage.waitForTimeout(200);
        const stays = await empty.isVisible().catch(() => false);
        await empty.getByRole("textbox", { name: "Workspace title" }).fill("Fresh");
        await empty.getByRole("button", { name: "New workspace…" }).click();
        const created = await until(async () => {
          const s = await state(bPage);
          return s.active && s.ids.length === 1 ? s : null;
        });
        const closed = await until(async () =>
          (await empty.count()) === 0 || !(await empty.isVisible().catch(() => false))
            ? true
            : null,
        );
        R.record(
          id(
            'T5 losing the last workspace shows the empty state ("No workspaces in Acme"), which Escape does not close; its New workspace opens a new one (decision 319)',
          ),
          !!shown &&
            (title ?? "").includes("No workspaces in Acme") &&
            tenantAttr === "acme" &&
            stays &&
            !!created &&
            !!closed,
          J({ shown, title, tenantAttr, stays, created, closed }),
        );
      }
    }
  } finally {
    for (const p of pages) await p.context.close().catch(() => undefined);
    backend.stop();
  }

  for (const [n, levels, label] of [
    ["T6", "L0,L1,L2,L3,L4", "sync mode (decision 314)"],
    ["T7", "L0,L1", "document mode (decision 320)"],
  ]) {
    if (!want(n)) continue;
    const gone = await fake(levels);
    let opened = null;
    try {
      for (const [ws, title] of [
        [W1, "One"],
        [W2, "Two"],
      ]) {
        await gone.api("POST", "/workspaces", { id: ws, title, tenantId: "acme" });
      }
      opened = await openPage(pageUrl(host, gone.url, "admin", W1));
      const { page } = opened;
      const before = await until(async () => {
        const s = await state(page);
        return s.active === W1 && s.ids.includes(W2) ? s : null;
      });
      await page.waitForTimeout(500);
      const deleted = await gone.api("DELETE", `/workspaces/${W1}`);
      const after = await until(async () => {
        const s = await state(page);
        return s.active === W2 && !s.ids.includes(W1) ? s : null;
      }, 15000);
      const notice = await until(async () =>
        (await shows(page, "This workspace was deleted")) ? true : null,
      );
      R.record(
        id(
          `${n} a workspace deleted on the backend (410 workspace-gone) moves the open tab off with "This workspace was deleted", ${label}`,
        ),
        !!before && deleted.status < 300 && !!after && !!notice,
        J({ before: !!before, deleted: deleted.status, after, notice }),
      );
    } finally {
      await opened?.context.close().catch(() => undefined);
      gone.stop();
    }
  }

  if (want("T8")) {
    const late = await fake("L0,L1,L2,L3,L4", ["--features", "directoryEvents"]);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      await late.api("POST", "/workspaces", { id: W1, title: "One", tenantId: "acme" });
      await late.api("POST", `/workspaces/${W1}/cards`, newCard(CARD, "Linked"));
      const link = await late.api("POST", `/workspaces/${W1}/cards/${CARD}/links`, {
        role: "viewer",
      });
      const page = await context.newPage();
      await page.goto(pageUrl(host, late.url, "admin", W1), { waitUntil: "load" });
      const cached = await until(async () =>
        (await stage(page)).cardIds.includes(CARD) ? true : null,
      );
      await page.waitForTimeout(1000);
      await context.route(`${late.url}/**`, (route) => route.abort());
      await page.reload({ waitUntil: "load" });
      const early = await until(async () => {
        const names = await toolNames(page);
        return names.includes("ui.card.dock") ? names : null;
      }, 20000);
      await context.unroute(`${late.url}/**`);
      const shared = await until(
        async () => ((await toolNames(page)).includes("ui.share.open") ? true : null),
        20000,
      );
      await page.evaluate((token) => {
        location.hash = `#/s/${token}`;
      }, link.json?.token);
      const focused = await until(async () => {
        const { focusId } = await stage(page);
        return focusId === CARD ? focusId : null;
      });
      const after = { ...(await stage(page)), hash: await page.evaluate(() => location.hash) };
      R.record(
        id(
          "T8 a tab that started without the backend offers the share tools once it answers, and redeems a #/s/<token> link (decision 129)",
        ),
        !!early && !early.includes("ui.share.open") && !!shared && !!link.json?.token && !!focused,
        J({ early: !!early, shared, token: !!link.json?.token, cached, focused, after }),
      );
    } finally {
      await context.close().catch(() => undefined);
      late.stop();
    }
  }

  if (want("T9")) {
    const notifying = await fake("L0,L1,L2,L3,L4", ["--features", "notifications"]);
    let opened = null;
    try {
      for (const [ws, title] of [
        [W1, "One"],
        [W2, "Two"],
      ]) {
        await notifying.api("POST", "/workspaces", { id: ws, title, tenantId: "acme" });
      }
      await notifying.api("POST", `/workspaces/${W2}/cards`, newCard(CARD, "Noticed"));
      await notifying.api("POST", `/workspaces/${W2}/cards/root/grants`, {
        principal: { kind: "user", id: "b" },
        role: "editor",
      });
      opened = await openPage(pageUrl(host, notifying.url, "admin", W1));
      const { page } = opened;
      await until(async () => ((await state(page)).active === W1 ? true : null));
      await page.evaluate(async (ws) => {
        const reg =
          window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
        await reg.callTool("workspace.directory.open", { workspaceId: ws }, "ui");
      }, W2);
      const switched = await until(async () =>
        (await stage(page)).cardIds.includes(CARD) ? true : null,
      );
      const notice = await until(async () => {
        await notifying.api(
          "POST",
          `/workspaces/${W2}/notifications`,
          {
            recipients: { principals: ["admin"] },
            kind: "e2e.notice",
            level: "info",
            text: "Look at it",
            cardId: CARD,
          },
          "b",
        );
        await page.waitForTimeout(300);
        return (await stage(page)).notices.find((n) => n.text === "Look at it") ?? null;
      });
      R.record(
        id(
          "T9 after a workspace switch a server notice about a card of the open workspace keeps its card (spec 05-shell §5.1)",
        ),
        !!switched && notice?.cardId === CARD,
        J({ switched, notice }),
      );
    } finally {
      await opened?.context.close().catch(() => undefined);
      notifying.stop();
    }
  }
}

for (const host of want("T15") ? HOSTS : []) {
  const { context, page } = await openPage(BASE_URL + host.path);
  await openMenu(page);
  const group =
    (await page.locator('[data-menu-item][data-label="Local"]').count()) +
    (await page.getByText("Tenants ·").count());
  await escape(page);
  const dialog = await openManage(page);
  await dialog.locator("[data-workspace-row]").first().waitFor({ timeout: 5000 });
  const chrome = await dialog
    .locator("[data-workspaces-tab], [data-tenant-picker], [data-empty-tenant]")
    .count();
  R.record(
    `${host.id} T15 locally (one tenant, no L4) the workspace menu has no Tenants group and Manage workspaces no tenant picker, no Members tab, no empty state (decisions 317–319)`,
    group === 0 && chrome === 0,
    J({ group, chrome }),
  );
  await context.close();
}

for (const host of shellHosts(["react", "wc", "vue", "svelte", "solid", "lit"])) {
  const id = (n) => `${host.id} ${n}`;
  const pages = async (levels, extra, spaces) => {
    const own = await fake(levels, extra);
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    for (const [ws, title, tenantId] of spaces) {
      await own.api("POST", "/workspaces", { id: ws, title, tenantId });
    }
    const page = await context.newPage();
    await page.goto(pageUrl(host, own.url, "admin", spaces[0][0]), { waitUntil: "load" });
    await until(async () => ((await state(page)).active === spaces[0][0] ? true : null), 20000);
    const close = async () => {
      await context.close().catch(() => undefined);
      own.stop();
    };
    return { ...own, context, page, close };
  };

  if (want("T10")) {
    const own = await pages(
      "L0,L1,L2,L3,L4",
      ["--tenants", "acme=admin:admin+b"],
      [
        [A1, "Alpha", "acme"],
        [G1, "Gamma", "globex"],
      ],
    );
    try {
      const { page, context } = own;
      const dialog = await openManage(page);
      const picker = dialog.locator("[data-tenant-picker]");
      const listing = (url) =>
        url.pathname === "/workspaces" && url.searchParams.get("tenant") === "globex";
      await context.route(listing, (route) => route.abort());
      const failed = page.waitForEvent("requestfailed", { timeout: 10000 }).then(
        () => true,
        () => false,
      );
      await picker.selectOption("globex");
      const refused = await failed;
      const tenant = await until(async () =>
        (await picker.inputValue()) === "acme" ? "acme" : null,
      );
      const active = (await state(page)).tenant;
      await context.unroute(listing);

      await dialog.locator('[data-workspaces-tab="members"]').click();
      const panel = dialog.locator("[data-members-panel]");
      await dialog.locator("[data-member-scope]").selectOption("tenant");
      const role = panel.locator('[data-member-row="admin"] [data-member-role]');
      await until(async () => ((await role.inputValue()) === "admin" ? true : null));
      await role.selectOption("member");
      const alert = await until(async () =>
        (await panel.locator("[data-member-error]").count()) > 0 ? true : null,
      );
      const kept = await until(async () => ((await role.inputValue()) === "admin" ? true : null));
      R.record(
        id(
          "T10 a refused tenant switch and a refused role change put the select back to the value in force (spec 05-shell §1.3)",
        ),
        refused && tenant === "acme" && active === "acme" && !!alert && !!kept,
        J({ refused, tenant, active, alert, kept, shown: await role.inputValue() }),
      );
    } catch (error) {
      R.record(id("T10 a refused choice puts the select back"), false, String(error).slice(0, 300));
    } finally {
      await own.close();
    }
  }

  if (want("T11")) {
    const own = await pages(
      "L0,L1,L2,L3,L4",
      ["--features", "directoryEvents"],
      [[W1, "One", "acme"]],
    );
    try {
      const { page, context, url } = own;
      await page.waitForTimeout(1000);
      await context.route(`${url}/**`, (route) => route.abort());
      await page.reload({ waitUntil: "load" });
      await until(async () => ((await state(page)).active === W1 ? true : null), 20000);
      const dialog = await openManage(page);
      const tab = dialog.locator('[data-workspaces-tab="members"]');
      const early = await tab.count();
      await context.unroute(`${url}/**`);
      const offered = await until(async () => ((await tab.isVisible()) ? true : null), 20000);
      await tab.click({ timeout: 2000 }).catch(() => undefined);
      const panel = await until(async () =>
        (await dialog.locator('[data-members-panel] [data-member-row="admin"]').count()) > 0
          ? true
          : null,
      );
      R.record(
        id(
          "T11 Manage workspaces opened before the backend answered gains its Members tab once member writes are offered (decision 318)",
        ),
        early === 0 && !!offered && !!panel,
        J({ early, offered, panel }),
      );
    } catch (error) {
      R.record(id("T11 the Members tab appears late"), false, String(error).slice(0, 300));
    } finally {
      await own.close();
    }
  }

  if (want("T12")) {
    const own = await pages(
      "L0,L1,L2,L3,L4",
      ["--features", "directoryEvents"],
      [
        [W1, "One", "acme"],
        [W2, "Two", "acme"],
      ],
    );
    try {
      const { page, api } = own;
      const dialog = await openManage(page);
      const row = dialog.locator(`[data-workspace-row="${W2}"]`);
      await row.getByRole("button", { name: "Rename", exact: true }).click();
      const field = row.getByRole("textbox", { name: "Rename", exact: true });
      await field.fill("Draft");
      await api("POST", "/workspaces", { id: G1, title: "Three", tenantId: "acme" });
      const listed = await until(async () => ((await state(page)).ids.includes(G1) ? true : null));
      await page.waitForTimeout(500);
      const title = async () =>
        (await api("GET", "/workspaces?tenant=acme")).json?.items?.find((w) => w.id === W2)
          ?.title ?? null;
      const early = await title();
      const kept = (await field.count()) === 1 ? await field.inputValue() : null;
      await field.press("Enter", { timeout: 2000 }).catch(() => undefined);
      const saved = await until(async () => ((await title()) === "Draft" ? true : null));
      const added = await until(async () =>
        (await dialog.locator(`[data-workspace-row="${G1}"]`).count()) === 1 ? true : null,
      );
      R.record(
        id(
          "T12 an open rename field keeps its text when the workspace list changes, and Enter saves it (spec 05-shell §1.3)",
        ),
        !!listed && early === "Two" && kept === "Draft" && !!saved && !!added,
        J({ listed, early, kept, saved, added }),
      );
    } catch (error) {
      R.record(id("T12 an open rename field stays"), false, String(error).slice(0, 300));
    } finally {
      await own.close();
    }
  }

  if (want("T13")) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      const openForm = async (query) => {
        await page.goto(`${BASE_URL}${host.path}${query}`, { waitUntil: "load" });
        await until(async () => ((await state(page)).active ? true : null), 20000);
        const dialog = await openManage(page);
        await dialog.getByRole("button", { name: "New workspace…" }).click();
        await dialog.getByRole("textbox", { name: "Workspace title" }).fill("Memo");
        return dialog;
      };
      const plain = await openForm("");
      const without = await plain.locator("[data-new-workspace-root-type]").count();
      const dialog = await openForm("?rootTypes=container,note");
      const select = dialog.getByRole("combobox", { name: "Root type" });
      const options = await select
        .locator("option")
        .evaluateAll((all) => all.map((o) => [o.value, o.textContent.trim()]));
      const chosen = await select.inputValue({ timeout: 2000 }).catch(() => null);
      await select.selectOption("note", { timeout: 2000 }).catch(() => undefined);
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
      const made = await until(() =>
        page.evaluate(() => {
          const { store } =
            window.__chlorofil?.mount ?? document.querySelector("chlorofil-workspace");
          const { title, type } = store.getState().tree;
          return title === "Memo" ? type : null;
        }),
      );
      R.record(
        id(
          "T13 with more than one of the mount's rootTypes the New workspace form has a root type select, and the workspace gets the chosen type (spec 05-shell §1.3, decision 298)",
        ),
        without === 0 &&
          J(options) ===
            J([
              ["container", "Card"],
              ["note", "Note"],
            ]) &&
          chosen === "container" &&
          made === "note",
        J({ without, options, chosen, made }),
      );
    } catch (error) {
      R.record(id("T13 the root type select"), false, String(error).slice(0, 300));
    } finally {
      await context.close().catch(() => undefined);
    }
  }

  if (want("T14")) {
    const own = await pages("L0,L1,L2,L3,L4", [], [[W1, "One", "acme"]]);
    try {
      const { page, api } = own;
      await page.waitForTimeout(500);
      const deleted = await api("DELETE", `/workspaces/${W1}`);
      const empty = page.locator('[data-empty-tenant="acme"]');
      const text = await until(async () => {
        const now = (await empty.isVisible()) ? await empty.textContent() : "";
        return now.includes("This workspace was deleted. There is no workspace here") ? now : null;
      }, 15000);
      R.record(
        id(
          "T14 the empty state says that the last workspace was deleted (spec 06-persistence-sync §9.6, decisions 314, 319)",
        ),
        deleted.status < 300 && !!text,
        J({ deleted: deleted.status, text }),
      );
    } catch (error) {
      R.record(id("T14 the empty state's reason"), false, String(error).slice(0, 300));
    } finally {
      await own.close();
    }
  }
}

/** Console errors fail, except the refused requests the checks provoke (403, 404, 409, 410). */
const errors = log.filter(
  (l) =>
    l.kind !== "console.warning" &&
    !/Failed to load resource: the server responded with a status of (40[349]|410)/.test(l.text),
);
for (const e of errors) R.info(`${e.kind}: ${e.text.slice(0, 500)}`);
R.record("console: no errors or pageerrors", errors.length === 0, `${errors.length} error(s)`);

app?.close();
await browser.close();
R.finish();
