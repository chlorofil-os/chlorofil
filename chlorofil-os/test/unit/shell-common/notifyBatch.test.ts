/**
 * `workspace.notify.batch` (decision 306, spec 07-commands §5.1): one `createMany` request for
 * every item, a receipt or problem per item in order; a card's items default `cardId` to its card
 * and another card is `outsideScope`; an item to the whole workspace confirms for every caller but
 * `ui`; recipients are required per item; no backend refuses.
 */
import { describe, expect, it } from "vitest";
import { PROVISION_TOOLS } from "@/core/callerPolicy";
import { ROOT_ID } from "@/core/model";
import type { NotificationBatchResult, NotificationCreate } from "@/core/notifications";
import { registerNotifyTools } from "@/shell-common/tools/notifyTools";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

/** A registry over cards `a` and `b` with the notify tools over recording hooks. */
function setup(answer: (items: readonly NotificationCreate[]) => NotificationBatchResult[]) {
  const { registry } = harness(build(["a", ROOT_ID], ["b", ROOT_ID]));
  const batches: (readonly NotificationCreate[])[] = [];
  const asked: string[] = [];
  registry.setConfirmHandler((request) => {
    asked.push(request.tool);
    return Promise.resolve(true);
  });
  registerNotifyTools(registry, {
    available: () => true,
    create: () => Promise.reject(new Error("not used")),
    createMany: (items) => {
      batches.push(items);
      return Promise.resolve(answer(items));
    },
    cancel: () => Promise.resolve(true),
    people: () => Promise.resolve([]),
  });
  return { registry, batches, asked };
}

const scheduled = (key: string): NotificationBatchResult => ({
  receipt: {
    status: "scheduled",
    id: `s-${key}`,
    key,
    deliverAt: "2026-12-01T08:00:00Z",
    recipients: 1,
  },
});

const item = (key: string, extra: Record<string, unknown> = {}) => ({
  recipients: { principals: ["u1"] },
  kind: "reminder",
  level: "info",
  text: `Due ${key}`,
  deliverAt: "2026-12-01T08:00:00Z",
  key,
  ...extra,
});

describe("workspace.notify.batch (decision 306)", () => {
  it("is a provision tool", () => {
    expect(PROVISION_TOOLS.has("workspace.notify.batch")).toBe(true);
  });

  it("sends every item in one request and returns a result per item in order", async () => {
    const { registry, batches } = setup((items) =>
      items.map((it, i) =>
        i === 1
          ? {
              problem: {
                type: "urn:chlorofil:problem:forbidden",
                title: "Not allowed",
                status: 403,
              },
            }
          : scheduled(it.key ?? ""),
      ),
    );
    const result = await registry.callTool(
      "workspace.notify.batch",
      { items: [item("k1"), item("k2", { cardId: "a" }), item("k3")] },
      "ui",
    );
    expect(result.isError).toBeFalsy();
    expect(batches).toHaveLength(1);
    expect(batches[0]?.map((b) => b.key)).toEqual(["k1", "k2", "k3"]);
    expect(batches[0]?.[1]?.cardId).toBe("a");
    expect(result.structuredContent).toEqual({
      results: [
        scheduled("k1"),
        { problem: { type: "urn:chlorofil:problem:forbidden", title: "Not allowed", status: 403 } },
        scheduled("k3"),
      ],
      failed: 1,
    });
  });

  it("defaults a card's items to its own card and refuses another card", async () => {
    const { registry, batches } = setup((items) => items.map((it) => scheduled(it.key ?? "")));
    const own = await registry.callTool(
      "workspace.notify.batch",
      { items: [item("k1")] },
      "card:a",
    );
    expect(own.isError).toBeFalsy();
    expect(batches[0]?.[0]?.cardId).toBe("a");
    const other = await registry.callTool(
      "workspace.notify.batch",
      { items: [item("k1"), item("k2", { cardId: "b" })] },
      "card:a",
    );
    expect(other.structuredContent).toMatchObject({ code: "outsideScope" });
    expect(batches).toHaveLength(1);
  });

  it("confirms an item to the whole workspace for every caller but ui", async () => {
    const { registry, asked } = setup((items) => items.map((it) => scheduled(it.key ?? "")));
    const toAll = item("k2", { recipients: { workspace: true } });
    await registry.callTool("workspace.notify.batch", { items: [item("k1"), toAll] }, "ui");
    expect(asked).toEqual([]);
    await registry.callTool("workspace.notify.batch", { items: [item("k1")] }, "assistant");
    expect(asked).toEqual([]);
    await registry.callTool("workspace.notify.batch", { items: [item("k1"), toAll] }, "assistant");
    expect(asked).toEqual(["workspace.notify.batch"]);
  });

  it("refuses an item without recipients, an unknown card, and no backend", async () => {
    const { registry, batches } = setup(() => []);
    const none = await registry.callTool(
      "workspace.notify.batch",
      { items: [item("k1"), item("k2", { recipients: {} })] },
      "ui",
    );
    expect(none.structuredContent).toMatchObject({
      code: "invalidArguments",
      params: { details: "/items/1/recipients: Name principals or the workspace as recipients" },
    });
    const missing = await registry.callTool(
      "workspace.notify.batch",
      { items: [item("k1", { cardId: "zz" })] },
      "ui",
    );
    expect(missing.structuredContent).toMatchObject({ code: "notFound" });
    expect(batches).toEqual([]);

    const { registry: local } = harness(build(["a", ROOT_ID]));
    registerNotifyTools(local, null);
    const offline = await local.callTool("workspace.notify.batch", { items: [item("k1")] }, "ui");
    expect(offline.structuredContent).toMatchObject({ code: "refused" });
  });
});
