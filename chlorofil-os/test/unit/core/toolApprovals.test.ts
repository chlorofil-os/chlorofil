/**
 * Tool approvals (spec 07-commands §4, §4.1, decision 265): rememberable requests, session and
 * device-pref pre-approvals, host `autoAllow` policy, `registry.confirm` exclusions, pending call
 * announcements, audit `approval`, and the approval keys the device prefs and a stored audit log
 * keep. The reducer, load, import and device folding of `ui.toolApprovals` are in uiPrefs.test.ts
 * and workspaces.test.ts.
 */
import { describe, expect, it } from "vitest";
import { createAuditLog, parseAuditLog } from "@/core/audit";
import { parseDevicePrefs } from "@/core/browser/workspaces";
import { approvalKey, isAutoAllowPolicy, policyAllows, policyKeys } from "@/core/callerPolicy";
import { createCommandRegistry } from "@/core/commands";
import type {
  AutoAllowPolicy,
  ConfirmAnswer,
  ConfirmRequest,
  PendingCall,
} from "@/core/commandTypes";
import { contextBuilderFor } from "@/core/context";
import { APPROVALS_TYPE, ROOT_ID } from "@/core/model";
import { registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerCardTools } from "@/core/tools/cardTools";
import { reducer } from "@/core/workspace";
import { build, card, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: "webapp",
  label: "Web app",
  icon: { name: "app-window" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, unknown> => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  iframe: true,
  views: { thumbnail: VIEW, full: VIEW },
});

registerCardType({
  type: APPROVALS_TYPE,
  label: "Tool approvals",
  icon: { name: "shield-check" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, never> => typeof data === "object" && data !== null,
  acceptsChildren: false,
  singleton: true,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

/** Registers a minimal `ui.toolApprovals.set` handler delegating to `setToolApproval` in tests. */
function registerSetApprovalStub(registry: ReturnType<typeof createCommandRegistry>) {
  registry.register({
    name: "ui.toolApprovals.set",
    title: "Set approval",
    description: "Test stub for persistent tool approvals.",
    inputSchema: {
      type: "object",
      properties: {
        key: { type: "string" },
        scope: { type: "string" },
        allowed: { type: "boolean" },
      },
      required: ["key", "scope", "allowed"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    exposedTo: ["ui"],
    handler: ({ key, allowed }, env) => {
      env.dispatch({ type: "setToolApproval", key, allowed });
      return null;
    },
  });
}

/** Registry with card tools over `root > a`; the confirm handler gives `answer` (default true). */
function setup(
  options: {
    readonly autoAllow?: AutoAllowPolicy;
    readonly answer?: ConfirmAnswer;
    readonly flags?: Readonly<Record<string, boolean>>;
  } = {},
) {
  const store = createStore(reducer, build(["a", ROOT_ID]));
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, {
    audit,
    ...(options.autoAllow ? { autoAllow: options.autoAllow } : {}),
    ...(options.flags ? { flags: options.flags } : {}),
  });
  registerCardTools(registry, {
    copyLink: () => Promise.resolve({ url: "", copied: false }),
  });
  const asked: ConfirmRequest[] = [];
  const answer = options.answer ?? true;
  registry.setConfirmHandler((request) => {
    asked.push(request);
    return Promise.resolve(answer);
  });
  return { store, audit, registry, asked };
}

describe("tool approvals (decision 265)", () => {
  it("approvalKey formats callerKind:tool", () => {
    expect(approvalKey("external", "workspace.card.rename")).toBe("external:workspace.card.rename");
    expect(approvalKey("assistant", "workspace.card.delete")).toBe(
      "assistant:workspace.card.delete",
    );
    expect(approvalKey("iframe:c1", "card.counter.inc")).toBe("iframe:card.counter.inc");
    expect(approvalKey("card:c1", "workspace.notify")).toBe("card:workspace.notify");
  });

  it("rememberable request: sets remember only for non-destructive without confirmWhen", async () => {
    const { registry, asked } = setup({ flags: { "assistant.htmlApps": true } });
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "Renamed" }, "external");
    expect(asked[0]?.remember).toBe(true);

    await registry.callTool("workspace.card.delete", { cardId: "a" }, "external");
    expect(asked[1]?.remember).toBeUndefined();

    const { registry: reg2, asked: asked2 } = setup({ flags: { "assistant.htmlApps": true } });
    await reg2.callTool(
      "workspace.card.create",
      {
        parentId: "a",
        type: "webapp",
        data: { html: "<p>hi</p>", connectDomains: ["https://api.example"] },
      },
      "external",
    );
    expect(asked2[0]?.remember).toBeUndefined();
  });

  it("session answer: skips subsequent handler calls and records audit approval", async () => {
    const { store, audit, registry, asked } = setup({ answer: "session" });
    const first = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "First" },
      "external",
    );
    expect(first.isError).toBeFalsy();
    expect(asked).toHaveLength(1);
    expect(card(store.getState(), "a").title).toBe("First");
    expect(registry.sessionApprovals()).toEqual(["external:workspace.card.rename"]);
    expect(audit.getEntries()[0]?.approval).toBeUndefined();

    const second = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "Second" },
      "external",
    );
    expect(second.isError).toBeFalsy();
    expect(asked).toHaveLength(1);
    expect(card(store.getState(), "a").title).toBe("Second");
    expect(audit.getEntries()[1]?.approval).toBe("session");
  });

  it("always answer: delegates via ui.toolApprovals.set when registered, falls back to session without it", async () => {
    const noUiTool = setup({ answer: "always" });
    await noUiTool.registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "SessionFallback" },
      "external",
    );
    expect(noUiTool.store.getState().ui.toolApprovals).toBeUndefined();
    expect(noUiTool.registry.sessionApprovals()).toEqual(["external:workspace.card.rename"]);
    await noUiTool.registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "SessionFallback2" },
      "external",
    );
    expect(noUiTool.asked).toHaveLength(1);
    expect(noUiTool.audit.getEntries()[1]?.approval).toBe("session");

    const { store, audit, registry, asked } = setup({ answer: "always" });
    registerSetApprovalStub(registry);
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "One" }, "external");
    expect(asked).toHaveLength(1);
    expect(store.getState().ui.toolApprovals).toEqual(["external:workspace.card.rename"]);
    expect(audit.getEntries()[0]?.approval).toBeUndefined();

    await registry.callTool("workspace.card.rename", { cardId: "a", title: "Two" }, "external");
    expect(asked).toHaveLength(1);
    expect(card(store.getState(), "a").title).toBe("Two");
    expect(audit.getEntries()[1]?.approval).toBe("always");
  });

  it("policy: pre-approves matching caller including destructive calls", async () => {
    const { audit, registry, asked } = setup({
      autoAllow: { allow: [{ caller: "iframe", tools: "*" }] },
      answer: false,
    });
    registry.register({
      name: "card.test.nuke",
      title: "Nuke",
      description: "Destructive iframe tool.",
      inputSchema: {
        type: "object",
        properties: { cardId: { type: "string" } },
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
      exposedTo: ["iframe"],
      handler: ({ cardId }, env) => {
        if (cardId) env.dispatch({ type: "rename", id: cardId, title: "Nuked", stamp: STAMP });
        return null;
      },
    });
    const iframeRes = await registry.callTool("card.test.nuke", { cardId: "a" }, "iframe:a");
    expect(iframeRes.isError).toBeFalsy();
    expect(asked).toHaveLength(0);
    expect(audit.getEntries()[0]?.approval).toBe("policy");

    const extRes = await registry.callTool("workspace.card.delete", { cardId: "a" }, "external");
    expect(extRes.isError).toBe(true);
    expect(asked).toHaveLength(1);
  });

  it("registry.confirm requests are never auto-allowed", async () => {
    const { store, registry, asked } = setup({
      autoAllow: { allow: [{ caller: "assistant", tools: ["workspace.card.rename"] }] },
      answer: "session",
    });
    registry.setSessionApproval("assistant:workspace.card.rename", true);
    store.dispatch({
      type: "setToolApproval",
      key: "assistant:workspace.card.rename",
      allowed: true,
    });
    const approved = await registry.confirm({
      tool: "workspace.card.rename",
      title: "Rename",
      caller: "assistant",
      args: {},
    });
    expect(approved).toBe(true);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.remember).toBeUndefined();
  });

  it("pending still announced for auto-allowed calls", async () => {
    const { registry } = setup({
      autoAllow: { allow: [{ caller: "external", tools: ["workspace.card.rename"] }] },
    });
    const pending: PendingCall[] = [];
    registry.onToolPending((call) => pending.push(call));
    const result = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "Auto" },
      "external",
    );
    expect(pending).toHaveLength(1);
    const outcome = await pending[0]?.outcome;
    expect(outcome?.ran).toBe(true);
    expect(outcome?.result).toBe(result);
  });

  it("callToolSync still throws for pre-approved calls that need confirmation", () => {
    const { registry } = setup({
      autoAllow: { allow: [{ caller: "external", tools: ["workspace.card.rename"] }] },
    });
    expect(() =>
      registry.callToolSync("workspace.card.rename", { cardId: "a", title: "Sync" }, "external"),
    ).toThrow(/needs confirmation/);
  });

  it("revoke session and revoke always ask again", async () => {
    const { registry, asked } = setup({ answer: "session" });
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "S1" }, "external");
    expect(asked).toHaveLength(1);
    registry.setSessionApproval("external:workspace.card.rename", false);
    expect(registry.sessionApprovals()).toEqual([]);
    await registry.callTool("workspace.card.rename", { cardId: "a", title: "S2" }, "external");
    expect(asked).toHaveLength(2);

    const { store: s2, registry: r2, asked: a2 } = setup({ answer: "always" });
    registerSetApprovalStub(r2);
    await r2.callTool("workspace.card.rename", { cardId: "a", title: "A1" }, "external");
    expect(a2).toHaveLength(1);
    s2.dispatch({ type: "setToolApproval", key: "external:workspace.card.rename", allowed: false });
    expect(s2.getState().ui.toolApprovals).toBeUndefined();
    await r2.callTool("workspace.card.rename", { cardId: "a", title: "A2" }, "external");
    expect(a2).toHaveLength(2);
  });

  it("parseDevicePrefs keeps only valid approval keys; parseAuditLog keeps a known approval and refuses an unknown one", () => {
    expect(
      parseDevicePrefs({ toolApprovals: ["external:workspace.card.rename", "bad"] }).toolApprovals,
    ).toEqual(["external:workspace.card.rename"]);
    expect("toolApprovals" in parseDevicePrefs({ toolApprovals: ["bad"] })).toBe(false);

    const log = [
      {
        id: "e1",
        at: STAMP.at,
        caller: "external",
        tool: "workspace.card.rename",
        args: { cardId: "a", title: "X" },
        before: [],
        after: [],
        approval: "session",
      },
    ];
    expect(parseAuditLog(log)).toEqual(log);
    expect(parseAuditLog([{ ...log[0], approval: "nope" }])).toBe(
      "audit entry e1 has an invalid approval",
    );
  });

  it("session/always never auto-approve confirmWhen calls", async () => {
    const { store, registry, asked } = setup({
      flags: { "assistant.htmlApps": true },
      answer: "session",
    });
    registry.setSessionApproval("external:workspace.card.create", true);
    store.dispatch({
      type: "setToolApproval",
      key: "external:workspace.card.create",
      allowed: true,
    });
    await registry.callTool(
      "workspace.card.create",
      {
        parentId: "a",
        type: "webapp",
        data: { html: "<p>hi</p>", connectDomains: ["https://api.example"] },
      },
      "external",
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]?.remember).toBeUndefined();
  });

  it("policyApprovals lists the policy's keys sorted", () => {
    const { registry } = setup({
      autoAllow: {
        allow: [
          { caller: "iframe", tools: "*" },
          { caller: "external", tools: ["workspace.card.rename", "workspace.card.move"] },
        ],
      },
    });
    expect(registry.policyApprovals()).toEqual([
      "external:workspace.card.move",
      "external:workspace.card.rename",
      "iframe:*",
    ]);
  });

  it.each(["session", "always"] as const)(
    "a %s answer on a non-rememberable call runs that call once and remembers nothing",
    async (answer) => {
      const { store, registry, asked } = setup({ answer });
      registerSetApprovalStub(registry);
      store.dispatch({ type: "addChild", id: "b", parentId: ROOT_ID, stamp: STAMP });
      const liveIds = () => store.getState().tree.children.map((c) => c.id);
      const first = await registry.callTool("workspace.card.delete", { cardId: "a" }, "external");
      expect(first.isError).toBeFalsy();
      expect(asked).toHaveLength(1);
      expect(liveIds()).toEqual(["b"]);
      expect(store.getState().ui.toolApprovals).toBeUndefined();
      expect(registry.sessionApprovals()).toEqual([]);
      const second = await registry.callTool("workspace.card.delete", { cardId: "b" }, "external");
      expect(second.isError).toBeFalsy();
      expect(asked).toHaveLength(2);
      expect(liveIds()).toEqual([]);
    },
  );

  it("contextBuilderFor invalidates approvals card context on session approval change", () => {
    const store = createStore(reducer, applyApprovalsCard(build(["a", ROOT_ID])));
    const registry = createCommandRegistry(store);
    const builder = contextBuilderFor(
      {
        store,
        registry,
        mountChildIcons: () => ({ unmount: () => undefined }),
        mountLayout: () => ({ unmount: () => undefined }),
      },
      "ap1",
      "full",
    );
    const first = builder.build(store.getState());
    expect(first).toBeDefined();
    expect(builder.build(store.getState())).toBe(first);

    let fired = 0;
    const off = registry.onSessionApprovalsChanged(() => {
      fired++;
    });
    registry.setSessionApproval("external:workspace.card.rename", true);
    expect(fired).toBe(1);
    const second = builder.build(store.getState());
    expect(second).not.toBe(first);
    off();
    builder.close();
  });

  it("policy validator and policyAllows reject non-array allow or tools safely", () => {
    const badAllow = { allow: {} } as unknown as AutoAllowPolicy;
    const badTools = {
      allow: [{ caller: "external", tools: "workspace.card.rename" }],
    } as unknown as AutoAllowPolicy;
    expect(isAutoAllowPolicy(badAllow)).toBe(false);
    expect(isAutoAllowPolicy(badTools)).toBe(false);
    expect(isAutoAllowPolicy({ allow: [{ caller: "external", tools: "*" }] })).toBe(true);
    expect(policyAllows(badAllow, "external", "workspace.card.rename")).toBe(false);
    expect(policyAllows(badTools, "external", "workspace.card.rename")).toBe(false);
    expect(policyKeys(badAllow)).toEqual([]);
    expect(policyKeys(badTools)).toEqual([]);
  });
});

/** Adds a synthetic approvals card `ap1` under root for `contextBuilderFor` tests. */
function applyApprovalsCard(state: ReturnType<typeof build>) {
  return reducer(state, {
    type: "addChild",
    id: "ap1",
    parentId: ROOT_ID,
    cardType: APPROVALS_TYPE,
    stamp: STAMP,
  });
}
