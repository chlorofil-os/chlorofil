/**
 * Tool approvals — auto-allow (spec 07-commands §4.1, decision 265):
 * TA1 ?flags=external.webmcp: external rename dialog has 4 buttons; "Allow for this session"
 *     applies and skips the next rename dialog.
 * TA2 "Always allow" survives reload; Tool approvals card lists it under Always.
 * TA3 external workspace.card.delete dialog has exactly Cancel and Allow (not rememberable).
 * TA4 Revoke in the Tool approvals card makes the next external rename ask again.
 * TA5 ?workspaces across two tabs in one context: "Always allow" in tab A skips dialog in tab B.
 * TA6 ?confirm=<json> mount policy: external delete runs with no dialog; card lists it under
 *     Host policy with no Revoke button.
 * TA7 decision 307: a WebMCP agent cancelling its call (the client's AbortSignal) while the
 *     confirm dialog is open closes the dialog unanswered; the call is declined, nothing renamed.
 *
 * Usage: npm run test:e2e -- tool-approvals-criteria   (env: ONLY=TA1,TA2,..., E2E_SHELL=...)
 */
import {
  BASE_URL,
  V3_KEY,
  captureConsole,
  consoleCheck,
  createReporter,
  frames,
  launch,
  registryCall,
  until,
} from "./lib.mjs";
import { hostPage, shellHosts } from "./hosts.mjs";

const R = createReporter("tool-approvals-criteria");
const ONLY = process.env.ONLY ? new Set(process.env.ONLY.split(",")) : null;
const want = (id) => !ONLY || ONLY.has(id);
const log = [];
const browser = await launch();

const seedOf = (children = []) =>
  JSON.stringify({
    tree: {
      id: "root",
      title: "Workspace",
      type: "container",
      data: {},
      autoTitle: false,
      capabilities: { canDelete: false, canResize: false, canMove: false },
      children,
    },
    ui: { focusId: "root", expandedRows: ["root"], recent: [], pinned: [], theme: "dark" },
  });

const card = (id, title) => ({
  id,
  title,
  type: "container",
  data: {},
  autoTitle: false,
  capabilities: {},
  children: [],
});

/** Installs a fake Chrome WebMCP model context on `document` recording each registered tool. */
const FAKE_MODEL_CONTEXT = () => {
  window.__webmcp = { tools: new Map() };
  document.modelContext = {
    async registerTool(tool, options) {
      await Promise.resolve();
      if (options?.signal?.aborted) return;
      window.__webmcp.tools.set(tool.name, tool);
      options?.signal?.addEventListener(
        "abort",
        () => {
          window.__webmcp.tools.delete(tool.name);
        },
        { once: true },
      );
    },
  };
};

/** In-page registry helper covering React, native shells and `<chlorofil-workspace>`. */
const PAGE_HELPERS = () => {
  const registry = () =>
    window.__chlorofil?.registry ?? document.querySelector("chlorofil-workspace")?.commands;
  window.__tab = { registry };
};

const call = registryCall({ registry: "window.__tab.registry()" });

/** Opens `kind` with query params `search` and optional pre-seeded localStorage. */
async function openHost(
  kind,
  { search = "", seed = seedOf([card("c1", "Target")]), modelContext = false } = {},
) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  if (seed !== null) {
    await context.addInitScript(
      ({ key, value, origin }) => {
        if (location.origin !== origin || localStorage.getItem("__pw_seeded__") !== null) return;
        localStorage.setItem(key, value);
        localStorage.setItem("__pw_seeded__", "1");
      },
      { key: V3_KEY, value: seed, origin: new URL(BASE_URL).origin },
    );
  } else {
    await context.addInitScript(
      ({ origin }) => {
        if (location.origin !== origin || localStorage.getItem("__pw_cleared__") !== null) return;
        localStorage.clear();
        localStorage.setItem("__pw_cleared__", "1");
      },
      { origin: new URL(BASE_URL).origin },
    );
  }
  await context.addInitScript(PAGE_HELPERS);
  if (modelContext) await context.addInitScript(FAKE_MODEL_CONTEXT);
  const page = await openTab(context, kind, search);
  return { context, page };
}

async function openTab(context, kind, search = "") {
  const page = await context.newPage();
  captureConsole(page, log, `[${kind}] `);
  const base = `${BASE_URL}${hostPage(kind)}`;
  const url = search ? `${base}${base.includes("?") ? "&" : "?"}${search}` : base;
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__tab?.registry(), null, { timeout: 15000 });
  await page.locator("main[data-chlorofil-card]").first().waitFor({ timeout: 15000 });
  await frames(page, 2);
  return page;
}

/** Locator for the buttons row of the open tool confirmation dialog. */
const confirmButtons = (page) =>
  page.locator('button[data-confirm-answer="once"]').locator("..").locator("button");

/** Invokes a WebMCP-registered external tool in-page without awaiting it from Node. */
function startWebMcpTool(page, name, input) {
  return page.evaluate(
    ({ toolName, args }) => {
      window.__webmcpResult = null;
      void window.__webmcp.tools
        .get(toolName)
        .execute(args)
        .then(
          (r) => {
            window.__webmcpResult = { isError: !!r.isError };
          },
          () => {
            window.__webmcpResult = { isError: true };
          },
        );
    },
    { toolName: name, args: input },
  );
}

/** Invokes `registry.callTool` as `external` without awaiting its dialog from Node. */
function startExternalCall(page, name, args) {
  return page.evaluate(
    ({ toolName, toolArgs }) => {
      window.__extResult = null;
      void window.__tab
        .registry()
        .callTool(toolName, toolArgs, "external")
        .then(
          (r) => {
            window.__extResult = { isError: !!r.isError };
          },
          () => {
            window.__extResult = { isError: true };
          },
        );
    },
    { toolName: name, toolArgs: args },
  );
}

/** Polls an in-flight call's result without hanging; fails fast if a confirm dialog opens. */
async function waitNonBlockedCall(page, resultVar, toolName) {
  const settled = await until(async () => {
    if ((await page.locator("[data-confirm-answer]").count()) > 0) {
      return { blocked: true, result: null };
    }
    const value = await page.evaluate((key) => window[key] ?? null, resultVar);
    return value ? { blocked: false, result: value } : null;
  });
  const answerCount = await page.locator("[data-confirm-answer]").count();
  const dialogTexts = await page.locator("dialog[open]").allTextContents();
  const dialogShowingTool = dialogTexts.some((text) => text.includes(toolName));
  return {
    result: settled?.result ?? null,
    noDialog: !settled?.blocked && answerCount === 0 && !dialogShowingTool,
    timedOut: !settled,
    answerCount,
    dialogShowingTool,
  };
}

async function runSuite(tag, kind) {
  if (want("TA1")) {
    const { context, page } = await openHost(kind, {
      search: "flags=external.webmcp",
      modelContext: true,
    });
    try {
      await page.waitForFunction(() => window.__webmcp?.tools?.has("workspace.card.rename"));
      await startWebMcpTool(page, "workspace.card.rename", { cardId: "c1", title: "Session 1" });
      await page.locator('button[data-confirm-answer="session"]').waitFor({ timeout: 5000 });
      const count = await confirmButtons(page).count();
      await page.locator('button[data-confirm-answer="session"]').click();
      const first = await until(() => page.evaluate(() => window.__webmcpResult));
      await startWebMcpTool(page, "workspace.card.rename", { cardId: "c1", title: "Session 2" });
      const second = await waitNonBlockedCall(page, "__webmcpResult", "workspace.card.rename");
      const title = (await call(page, "workspace.card.get", { cardId: "c1" })).data?.meta?.title;
      R.record(
        `${tag} TA1 session approval: 4 buttons, session answer applies and skips next dialog`,
        count === 4 &&
          first?.isError === false &&
          second.result?.isError === false &&
          second.noDialog &&
          title === "Session 2",
        JSON.stringify({ count, first, second, title }),
      );
    } finally {
      await context.close();
    }
  }

  if (want("TA2")) {
    const { context, page } = await openHost(kind);
    try {
      await startExternalCall(page, "workspace.card.rename", { cardId: "c1", title: "Always 1" });
      await page.locator('button[data-confirm-answer="always"]').waitFor({ timeout: 5000 });
      await page.locator('button[data-confirm-answer="always"]').click();
      const first = await until(() => page.evaluate(() => window.__extResult));
      await page.reload({ waitUntil: "load" });
      await page.waitForFunction(() => !!window.__tab?.registry(), null, { timeout: 15000 });
      await frames(page, 2);
      await startExternalCall(page, "workspace.card.rename", { cardId: "c1", title: "Always 2" });
      const second = await waitNonBlockedCall(page, "__extResult", "workspace.card.rename");
      await call(page, "ui.approvals.open", {});
      const row = page.locator(
        '[data-approvals-group="always"] [data-approval-key="external:workspace.card.rename"]',
      );
      await row.waitFor({ timeout: 5000 });
      const listed = await row.isVisible();
      R.record(
        `${tag} TA2 always approval survives reload and shows under Always in Tool approvals card`,
        first?.isError === false && second.result?.isError === false && second.noDialog && listed,
        JSON.stringify({ first, second, listed }),
      );
    } finally {
      await context.close();
    }
  }

  if (want("TA3")) {
    const { context, page } = await openHost(kind);
    try {
      await startExternalCall(page, "workspace.card.delete", { cardId: "c1" });
      await page.locator('button[data-confirm-answer="once"]').waitFor({ timeout: 5000 });
      const count = await confirmButtons(page).count();
      const rememberCount = await page
        .locator('button[data-confirm-answer="session"], button[data-confirm-answer="always"]')
        .count();
      const cancel = page
        .locator("dialog button, [role=dialog] button", { hasText: "Cancel" })
        .first();
      const onCancel = await cancel.evaluate((el) => el.getRootNode().activeElement === el);
      await cancel.click();
      const declined = await until(() => page.evaluate(() => window.__extResult));
      const kept = !(await call(page, "workspace.card.get", { cardId: "c1" })).isError;
      await startExternalCall(page, "workspace.card.delete", { cardId: "c1" });
      await page.locator('button[data-confirm-answer="once"]').click({ timeout: 5000 });
      const allowed = await until(() => page.evaluate(() => window.__extResult));
      const gone = (await call(page, "workspace.card.get", { cardId: "c1" })).isError;
      R.record(
        `${tag} TA3 destructive external call offers exactly Cancel (focused) and Allow: Cancel declines it and keeps the card, Allow runs it`,
        count === 2 &&
          rememberCount === 0 &&
          onCancel &&
          declined?.isError === true &&
          kept &&
          allowed?.isError === false &&
          gone,
        JSON.stringify({ count, rememberCount, onCancel, declined, kept, allowed, gone }),
      );
    } finally {
      await context.close();
    }
  }

  if (want("TA4")) {
    const { context, page } = await openHost(kind);
    try {
      await startExternalCall(page, "workspace.card.rename", {
        cardId: "c1",
        title: "Before Revoke",
      });
      await page.locator('button[data-confirm-answer="always"]').waitFor({ timeout: 5000 });
      await page.locator('button[data-confirm-answer="always"]').click();
      await until(() => page.evaluate(() => window.__extResult));
      await call(page, "ui.approvals.open", {});
      const revokeBtn = page.locator(
        'button[data-approval-revoke="external:workspace.card.rename"][data-approval-scope="always"]',
      );
      await revokeBtn.waitFor({ timeout: 5000 });
      await revokeBtn.click();
      await until(async () => ((await revokeBtn.count()) === 0 ? true : null));
      await startExternalCall(page, "workspace.card.rename", {
        cardId: "c1",
        title: "After Revoke",
      });
      await page.locator('button[data-confirm-answer="once"]').waitFor({ timeout: 5000 });
      const askedAgain = await page.locator('button[data-confirm-answer="once"]').isVisible();
      await page.locator('button[data-confirm-answer="once"]').click();
      const after = await until(() => page.evaluate(() => window.__extResult));
      R.record(
        `${tag} TA4 revoking in Tool approvals card makes the next external rename prompt again`,
        askedAgain && after?.isError === false,
        JSON.stringify({ askedAgain, after }),
      );
    } finally {
      await context.close();
    }
  }

  if (want("TA5")) {
    const { context, page: pageA } = await openHost(kind, {
      search: "workspaces",
      seed: null,
    });
    try {
      const created = await call(pageA, "workspace.card.create", {
        parentId: "root",
        title: "Shared",
      });
      const id = created.data.id;
      const pageB = await openTab(context, kind, "workspaces");
      const synced = await until(async () => {
        const res = await call(pageB, "workspace.card.get", { cardId: id });
        return res.isError ? null : true;
      });
      if (!synced) {
        R.record(
          `${tag} TA5 always allow in tab A skips dialog in tab B without reload`,
          false,
          "tab B never saw created card",
        );
      } else {
        await startExternalCall(pageA, "workspace.card.rename", { cardId: id, title: "Tab A" });
        await pageA.locator('button[data-confirm-answer="always"]').waitFor({ timeout: 5000 });
        await pageA.locator('button[data-confirm-answer="always"]').click();
        await until(() => pageA.evaluate(() => window.__extResult));
        await frames(pageB, 3);
        await startExternalCall(pageB, "workspace.card.rename", { cardId: id, title: "Tab B" });
        const tabB = await waitNonBlockedCall(pageB, "__extResult", "workspace.card.rename");
        R.record(
          `${tag} TA5 always allow in tab A skips dialog in tab B without reload`,
          tabB.result?.isError === false && tabB.noDialog,
          JSON.stringify({ tabB }),
        );
      }
    } finally {
      await context.close();
    }
  }

  if (want("TA7")) {
    const { context, page } = await openHost(kind, {
      search: "flags=external.webmcp",
      modelContext: true,
    });
    try {
      await page.waitForFunction(() => window.__webmcp?.tools?.has("workspace.card.rename"));
      await page.evaluate(() => {
        window.__webmcpResult = null;
        window.__agent = new AbortController();
        void window.__webmcp.tools
          .get("workspace.card.rename")
          .execute({ cardId: "c1", title: "Never" }, { signal: window.__agent.signal })
          .then((r) => {
            window.__webmcpResult = { isError: !!r.isError, text: r.content?.[0]?.text ?? "" };
          });
      });
      await page.locator('button[data-confirm-answer="once"]').waitFor({ timeout: 5000 });
      const opened = await page.locator("[data-confirm-answer]").count();
      await page.evaluate(() => window.__agent.abort());
      const closed = await until(async () =>
        (await page.locator("[data-confirm-answer]").count()) === 0 &&
        (await page.locator("dialog[open]").count()) === 0
          ? true
          : null,
      );
      const result = await until(() => page.evaluate(() => window.__webmcpResult));
      const title = (await call(page, "workspace.card.get", { cardId: "c1" })).data?.meta?.title;
      R.record(
        `${tag} TA7 the agent's abort closes the open confirm dialog; the call is declined and nothing changes`,
        opened > 0 &&
          closed === true &&
          result?.isError === true &&
          /cancelled by the caller/.test(result?.text ?? "") &&
          title === "Target",
        JSON.stringify({ opened, closed, result, title }),
      );
    } finally {
      await context.close();
    }
  }

  if (want("TA6")) {
    const confirmParam = encodeURIComponent(
      JSON.stringify({ allow: [{ caller: "external", tools: "*" }] }),
    );
    const { context, page } = await openHost(kind, {
      search: `confirm=${confirmParam}`,
    });
    try {
      await startExternalCall(page, "workspace.card.delete", { cardId: "c1" });
      const deleted = await waitNonBlockedCall(page, "__extResult", "workspace.card.delete");
      await call(page, "ui.approvals.open", {});
      const row = page.locator('[data-approvals-group="policy"] [data-approval-key="external:*"]');
      await row.waitFor({ timeout: 5000 });
      const listed = await row.isVisible();
      const revokeCount = await page.locator('[data-approvals-group="policy"] button').count();
      R.record(
        `${tag} TA6 ?confirm= policy allows destructive external delete and lists non-revocable row`,
        deleted.result?.isError === false && deleted.noDialog && listed && revokeCount === 0,
        JSON.stringify({ deleted, listed, revokeCount }),
      );
    } finally {
      await context.close();
    }
  }
}

for (const { id } of shellHosts(["react", "wc"])) {
  await runSuite(`[${id}]`, id);
}

consoleCheck(R, log);
await browser.close();
R.finish();
