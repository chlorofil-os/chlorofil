/**
 * `onToolPending` (spec 07-commands §4, 02-card-types §5.2): a call that waits for the confirmation
 * dialog is announced with its arguments before the dialog answers, and its outcome says whether it
 * ran; calls that need no confirmation are not announced. And `callTool`'s abort signal (decision
 * 264): a call aborted before it starts or while it waits for confirmation is declined and runs
 * nothing; the confirm handler gets the signal and an abort stops the wait (decision 307).
 */
import { describe, expect, it } from "vitest";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import type { ConfirmHandler, PendingCall } from "@/core/commandTypes";
import { ROOT_ID } from "@/core/model";
import { createStore } from "@/core/store";
import { registerCardTools } from "@/core/tools/cardTools";
import { reducer } from "@/core/workspace";
import { build, card, registerTestTypes } from "./fixtures";

registerTestTypes();

/** A registry with the card tools over card `a`; `pending` collects the announced calls. */
function setup(confirm: ConfirmHandler) {
  const store = createStore(reducer, build(["a", ROOT_ID]));
  const audit = createAuditLog();
  const registry = createCommandRegistry(store, { audit });
  registerCardTools(registry, {
    copyLink: () => Promise.resolve({ url: "", copied: false }),
  });
  const pending: PendingCall[] = [];
  const seenAtDialog: number[] = [];
  registry.setConfirmHandler((request) => {
    seenAtDialog.push(pending.length);
    return confirm(request);
  });
  registry.onToolPending((call) => pending.push(call));
  return { registry, pending, seenAtDialog, store, audit };
}

describe("onToolPending (spec 07-commands §4)", () => {
  it("announces a confirmed call before the dialog and reports that it ran", async () => {
    const { registry, pending, seenAtDialog } = setup(() => Promise.resolve(true));
    const result = await registry.callTool("workspace.card.delete", { cardId: "a" }, "assistant");
    expect(seenAtDialog).toEqual([1]);
    expect(pending.map(({ caller, tool, args }) => ({ caller, tool, args }))).toEqual([
      { caller: "assistant", tool: "workspace.card.delete", args: { cardId: "a" } },
    ]);
    const outcome = await pending[0]?.outcome;
    expect(outcome?.ran).toBe(true);
    expect(outcome?.result).toBe(result);
  });

  it("reports a declined call as not run, with the refusal", async () => {
    const { registry, pending } = setup(() => Promise.resolve(false));
    await registry.callTool("workspace.card.delete", { cardId: "a" }, "assistant");
    const outcome = await pending[0]?.outcome;
    expect(outcome?.ran).toBe(false);
    expect(outcome?.result.isError).toBe(true);
    expect(outcome?.result.content[0]?.text).toMatch(/declined/);
  });

  it("does not announce a call that needs no confirmation", async () => {
    const { registry, pending } = setup(() => Promise.resolve(true));
    await registry.callTool("workspace.card.delete", { cardId: "a" }, "ui");
    await registry.callTool("workspace.card.rename", { cardId: ROOT_ID, title: "R" }, "assistant");
    expect(pending).toEqual([]);
  });
});

describe("callTool abort signal (decision 264)", () => {
  it("aborted before the call is declined and runs nothing", async () => {
    let confirmed = 0;
    const { registry, store } = setup(() => {
      confirmed += 1;
      return Promise.resolve(true);
    });
    const controller = new AbortController();
    controller.abort();
    const result = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "X" },
      "external",
      { signal: controller.signal },
    );
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ code: "declined" });
    expect(card(store.getState(), "a").title).toBe("Card 1");
    expect(confirmed).toBe(0);
  });

  it("aborted during confirmation is declined after approval", async () => {
    let resolveConfirm: (approved: boolean) => void = () => undefined;
    const { registry, pending, store, audit } = setup(
      () =>
        new Promise((resolve) => {
          resolveConfirm = resolve;
        }),
    );
    const controller = new AbortController();
    const call = registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "X" },
      "external",
      { signal: controller.signal },
    );
    controller.abort();
    resolveConfirm(true);
    const result = await call;
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({ code: "declined" });
    expect(card(store.getState(), "a").title).toBe("Card 1");
    expect(audit.getEntries()).toEqual([]);
    const outcome = await pending[0]?.outcome;
    expect(outcome?.ran).toBe(false);
  });

  it("aborted while the dialog is open is declined at once; the handler gets the signal (decision 307)", async () => {
    let opened: (signal: AbortSignal | undefined) => void = () => undefined;
    const seen = new Promise<AbortSignal | undefined>((resolve) => {
      opened = resolve;
    });
    const { registry, store, pending } = setup(() => new Promise(() => undefined));
    registry.setConfirmHandler((_request, options) => {
      opened(options?.signal);
      return new Promise(() => undefined);
    });
    const controller = new AbortController();
    const call = registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "X" },
      "external",
      { signal: controller.signal },
    );
    expect(await seen).toBe(controller.signal);
    controller.abort();
    const result = await call;
    expect(result.structuredContent).toMatchObject({ code: "declined" });
    expect(result.content[0]?.text).toBe("cancelled by the caller");
    expect(card(store.getState(), "a").title).toBe("Card 1");
    expect((await pending[0]?.outcome)?.ran).toBe(false);
  });

  it("not aborted runs as before", async () => {
    const { registry, store } = setup(() => Promise.resolve(true));
    const controller = new AbortController();
    const result = await registry.callTool(
      "workspace.card.rename",
      { cardId: "a", title: "X" },
      "external",
      { signal: controller.signal },
    );
    expect(result.isError).toBeFalsy();
    expect(card(store.getState(), "a").title).toBe("X");
  });
});
