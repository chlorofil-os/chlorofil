/**
 * The Share dialog's controller (spec 06-persistence-sync §9.3) over a fake share API: what it
 * reads, the calls it makes, and how a refusal shows.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { type CommandRegistry, createStore, type ToolResult } from "@/core";
import type { ShareApi } from "@/core/browser/shareClient";
import { DEFAULT_LAYOUT_OPTIONS, ROOT_ID } from "@/core/model";
import { reducer } from "@/core/workspace";
import { createShareController } from "@/shell-common/shareController";
import { DEFAULT_SHELL_STRINGS as S, fill, shellConfigOf } from "@/shell-common/strings";
import { build, registerTestTypes } from "../core/fixtures";
import { flush } from "./fixtures";

registerTestTypes();

const OK: ToolResult = { content: [{ type: "text", text: "" }] };
const refused = (text: string): ToolResult => ({
  ...OK,
  content: [{ type: "text", text }],
  isError: true,
});

/** A started controller for card `b` in `a`; `answer` is what every tool call gives. */
function shareOf({ canShare = true, answer = OK } = {}) {
  const calls: unknown[] = [];
  const registry = {
    callTool: (name: string, args: unknown) => {
      calls.push([name, args]);
      return Promise.resolve(answer);
    },
  } as unknown as CommandRegistry;
  const share = {
    permissions: vi.fn(() => Promise.resolve({ role: "editor", actions: { share: canShare } })),
    grants: () =>
      Promise.resolve([
        { id: "g1", role: "viewer", principal: { kind: "email", email: "ada@x.test" } },
        { id: "g2", role: "owner", principal: { kind: "user", id: "bob" }, inheritedFrom: "a" },
      ]),
    links: () => Promise.resolve([{ id: "l1", role: "viewer" }]),
    revokeLink: vi.fn(() => Promise.reject(new Error("offline"))),
  };
  const store = createStore(reducer, build(["a", ROOT_ID], ["b", "a"]));
  const controller = createShareController(
    { store, registry, layout: DEFAULT_LAYOUT_OPTIONS, config: shellConfigOf() },
    { share: share as unknown as ShareApi, cardId: "b", copy: () => Promise.resolve(true) },
  );
  return { controller, calls, share, stop: controller.start() };
}

afterEach(() => vi.useRealTimers());

describe("the Share dialog's controller (spec 06-persistence-sync §9.3)", () => {
  it("reads the permissions, grants and links on start", async () => {
    const { controller } = shareOf();
    expect(controller.snapshot()).toMatchObject({ canShare: null, roleLine: null, grants: [] });
    await flush();
    const { canShare, roleLine, grants, links } = controller.snapshot();
    expect(canShare).toBe(true);
    expect(roleLine).toBe(fill(S.shareYourRole, { role: S.roleEditor }));
    expect(grants.map((row) => [row.name, row.editable, row.inherited === null])).toEqual([
      ["ada@x.test", true, true],
      ["bob", false, false],
    ]);
    expect(links).toEqual([{ id: "l1", text: `${S.roleViewer} · ${S.shareNoExpiry}` }]);
  });

  it("offers no change without `actions.share`", async () => {
    const { controller } = shareOf({ canShare: false });
    await flush();
    expect(controller.snapshot().canShare).toBe(false);
    expect(controller.snapshot().grants.some((row) => row.editable)).toBe(false);
  });

  it("adds a person, empties the field and reads the lists again", async () => {
    const { controller, calls, share } = shareOf();
    controller.setEmail("  eve@x.test ");
    controller.setNewRole("editor");
    controller.addPerson();
    await flush();
    expect(calls).toEqual([
      ["workspace.share.grant", { cardId: "b", email: "eve@x.test", role: "editor" }],
    ]);
    expect(controller.snapshot().email).toBe("");
    expect(share.permissions).toHaveBeenCalledTimes(2);
  });

  it("shows a refusal, keeps the field, and clears it with the next action", async () => {
    const { controller } = shareOf({ answer: refused("no") });
    controller.setEmail("eve@x.test");
    controller.addPerson();
    await flush();
    expect(controller.snapshot()).toMatchObject({
      email: "eve@x.test",
      error: fill(S.shareFailed, { reason: "no" }),
    });
    controller.revokeLink("l1");
    expect(controller.snapshot().error).toBeNull();
    await flush();
    expect(controller.snapshot().error).toBe(fill(S.shareFailed, { reason: "offline" }));
  });

  it("shows a created link once, and never makes an owner link", async () => {
    const url = "https://x.test/#/s/t";
    const { controller, calls } = shareOf({ answer: { ...OK, structuredContent: { url } } });
    controller.setLinkRole("owner");
    controller.createLink();
    await flush();
    expect(calls).toEqual([["workspace.share.createLink", { cardId: "b", role: "viewer" }]]);
    expect(controller.snapshot().created).toEqual({ url, copied: true });
  });

  it("says a link was copied for 2 s", async () => {
    vi.useFakeTimers();
    const { controller } = shareOf();
    controller.copyLink();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.snapshot().copied).toBe(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(controller.snapshot().copied).toBe(false);
  });
});
