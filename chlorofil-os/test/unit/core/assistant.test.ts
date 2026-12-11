/**
 * The assistant's turn context and transcript (spec 08-assistant §3, §6): child `facts` reach the
 * context as their own field beside the summary (plan decision 122), and the bulk confirmation's
 * answer is a transcript item of its own (decision 124), approved or declined.
 */
import { describe, expect, it } from "vitest";
import { buildContext, MAX_CONTEXT_BYTES, pinnedIn } from "@/core/assistant/context";
import {
  BULK_AFTER,
  type Conversation,
  createAssistantSession,
  type TranscriptItem,
} from "@/core/assistant/loop";
import { toModelName } from "@/core/assistant/names";
import type { AssistantEvent, ModelProvider, TurnRequest } from "@/core/assistant/provider";
import { createAuditLog } from "@/core/audit";
import { createCommandRegistry } from "@/core/commands";
import type { JsonObject, JsonValue } from "@/core/jsonSchema";
import { type CardId, ROOT_ID } from "@/core/model";
import { registerCardType } from "@/core/registry";
import { createStore } from "@/core/store";
import { registerWorkspaceTools } from "@/core/tools/workspace";
import { reducer } from "@/core/workspace";
import { apply, build, childIds, registerTestTypes, STAMP } from "./fixtures";

registerTestTypes();

/** A view that renders nothing: no view mounts in these tests. */
const VIEW = {
  mount: () => ({ update: () => undefined, unmount: () => undefined }),
};

registerCardType<{ n: number }>({
  type: "tally",
  label: "Tally",
  icon: { name: "hash" },
  defaultData: () => ({ n: 0 }),
  isValid: (data): data is { n: number } =>
    typeof data === "object" && data !== null && typeof (data as { n?: unknown }).n === "number",
  acceptsChildren: false,
  summarize: (data) => ({ text: `${String(data.n)} counted`, facts: { "test.count": data.n } }),
  views: { thumbnail: VIEW, full: VIEW },
});

/** The untrusted block's content of a context entry. */
const content = (entry: JsonValue | undefined) =>
  ((entry as JsonObject)["card"] as JsonObject)["content"] as JsonObject;

describe("assistant context (spec 08-assistant §3, decision 122)", () => {
  it("lists each child's facts beside its summary, inside the untrusted block", () => {
    const state = apply(
      build(["a", ROOT_ID], ["self", "a"], ["x", "a", "tally"], ["y", "a", "note"]),
      { type: "setData", id: "x", data: { n: 3 }, stamp: STAMP },
    );
    const context = buildContext(state, { self: "self", scope: "a" });
    const children = context["children"] as JsonValue[];
    expect(children.map((c) => (c as JsonObject)["id"])).toEqual(["x", "y"]);
    const x = content(children[0]);
    expect(x["facts"]).toEqual({ "test.count": 3 });
    expect(x["summary"]).toEqual({ text: "3 counted" });
    expect(((children[0] as JsonObject)["card"] as JsonObject)["untrusted"]).toBe(true);
    expect(content(children[1])).not.toHaveProperty("facts");
  });
});

describe("pinned cards in the context (spec 08-assistant §3, decision 287)", () => {
  it("lists the scope's pinned cards with their describe, each once, in order", () => {
    const state = apply(
      build(["a", ROOT_ID], ["self", "a"], ["x", "a"], ["y", "x", "note"], ["z", ROOT_ID]),
      { type: "setData", id: "y", data: { text: "deep note" }, stamp: STAMP },
    );
    const context = buildContext(state, {
      self: "self",
      scope: "a",
      pinned: ["y", "z", "a", "self", "x", "y", "gone"],
    });
    expect(pinnedIn(context)).toEqual(["y", "x"]);
    const y = (context["pinned"] as JsonValue[])[0];
    expect(((y as JsonObject)["card"] as JsonObject)["untrusted"]).toBe(true);
    expect(JSON.stringify(content(y))).toContain("deep note");
  });

  it("has no pinned field without pinned cards of the scope", () => {
    const state = build(["a", ROOT_ID], ["self", "a"], ["z", ROOT_ID]);
    expect(buildContext(state, { self: "self", scope: "a", pinned: ["z"] })).not.toHaveProperty(
      "pinned",
    );
  });

  it("drops pinned cards from the last while the context is over its limit", () => {
    const ids = Array.from({ length: 10 }, (_, i) => `p${String(i)}`);
    let state = build(
      ["a", ROOT_ID],
      ["self", "a"],
      ...ids.map((id) => [id, "a", "note"] as const),
    );
    for (const id of ids)
      state = apply(state, { type: "setData", id, data: { text: id.repeat(1500) }, stamp: STAMP });
    const context = buildContext(state, { self: "self", scope: "a", pinned: ids });
    const kept = pinnedIn(context);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(ids.length);
    expect(kept).toEqual(ids.slice(0, kept.length));
    expect(new TextEncoder().encode(JSON.stringify(context)).length).toBeLessThanOrEqual(
      MAX_CONTEXT_BYTES,
    );
  });
});

/**
 * A session for assistant card `self` under `a`, its conversation in memory, and a provider
 * that proposes `calls` mutating calls in one response, then stops.
 */
function session(calls: number, approve: boolean) {
  const store = createStore(reducer, build(["a", ROOT_ID], ["self", "a"]));
  const audit = createAuditLog();
  let scope: CardId | null = null;
  let ids = 0;
  const registry = createCommandRegistry(store, {
    audit,
    assistantScope: (state) => scope ?? state.ui.focusId,
    newId: () => `id-${String((ids += 1))}`,
  });
  registerWorkspaceTools(registry, {
    audit,
    copyLink: () => Promise.resolve({ url: "", copied: false }),
    history: {
      back: () => undefined,
      forward: () => undefined,
      canGoBack: () => false,
      canGoForward: () => false,
    },
  });
  let conversation: Conversation = { messages: [], transcript: [] };
  const requests: TurnRequest[] = [];
  let responses = 0;
  const provider: ModelProvider = {
    id: "test",
    label: "Test",
    async *turn(request: TurnRequest): AsyncIterable<AssistantEvent> {
      requests.push(request);
      await Promise.resolve();
      if (responses++ === 0) {
        for (let i = 0; i < calls; i++) {
          yield {
            type: "tool-call",
            id: `c${String(i)}`,
            name: toModelName("workspace.card.create"),
            args: { parentId: "a" },
          };
        }
        yield { type: "end", reason: "tool-calls" };
      } else {
        yield { type: "end", reason: "stop" };
      }
    },
  };
  const asked: number[] = [];
  const assistant = createAssistantSession({
    registry,
    store,
    cardId: "self",
    provider: () => provider,
    read: () => conversation,
    write: (next) => {
      conversation = next;
      return Promise.resolve(true);
    },
    setScope: (root) => {
      scope = root;
    },
    confirmBulk: (_row, _args, remaining) => {
      asked.push(remaining);
      return Promise.resolve(approve);
    },
  });
  return {
    store,
    assistant,
    asked,
    requests,
    conversation: () => conversation,
    transcript: (): readonly TranscriptItem[] => conversation.transcript,
  };
}

describe("bulk confirmation in the transcript (spec 08-assistant §6, decision 124)", () => {
  it("records an approval after the row it was asked at, and runs the rest", async () => {
    const { store, assistant, asked, transcript } = session(BULK_AFTER + 2, true);
    await assistant.send("make cards");
    expect(asked).toEqual([2]);
    const kinds = transcript().map((t) => t.kind);
    const bulk = transcript().find((t) => t.kind === "bulk");
    expect(bulk).toMatchObject({ kind: "bulk", changes: 2, approved: true });
    expect(kinds.indexOf("bulk")).toBe(kinds.lastIndexOf("tool") - 1);
    expect(transcript().filter((t) => t.kind === "bulk")).toHaveLength(1);
    expect(childIds(store.getState(), "a")).toHaveLength(BULK_AFTER + 3);
  });

  it("records a decline, and the turn ends unrun past it", async () => {
    const { store, assistant, transcript } = session(BULK_AFTER + 1, false);
    await assistant.send("make cards");
    expect(transcript().find((t) => t.kind === "bulk")).toMatchObject({
      changes: 1,
      approved: false,
    });
    expect(transcript().at(-1)).toMatchObject({ kind: "notice", notice: "declined" });
    expect(childIds(store.getState(), "a")).toHaveLength(BULK_AFTER + 1);
  });

  it("asks nothing and records nothing at the bulk limit or below", async () => {
    const { assistant, asked, transcript } = session(BULK_AFTER, false);
    await assistant.send("make cards");
    expect(asked).toEqual([]);
    expect(transcript().some((t) => t.kind === "bulk")).toBe(false);
  });
});

describe("a user message with parts (spec 08-assistant §1.1, decisions 286, 287)", () => {
  const blob = { id: "b1", mime: "image/png", size: 12 };

  it("keeps the parts in the history and the row, and pins the cards for the turn", async () => {
    const { assistant, requests, conversation, transcript } = session(0, true);
    await assistant.send([
      { type: "text", text: "  look at this " },
      { type: "card", cardId: "a" },
      { type: "card", cardId: "self" },
      { type: "card", cardId: "a" },
      { type: "file", blob, name: "shot.png" },
    ]);
    const parts = [
      { type: "card", cardId: "a" },
      { type: "card", cardId: "self" },
      { type: "file", blob, name: "shot.png" },
    ];
    expect(conversation().messages[0]).toEqual({
      role: "user",
      content: [{ type: "text", text: "look at this" }, ...parts],
    });
    expect(transcript()[0]).toMatchObject({ kind: "user", text: "look at this", parts });
    expect(requests).toHaveLength(1);
    expect(requests[0]?.messages[0]?.content).toEqual(conversation().messages[0]?.content);
    expect(requests[0]?.context).not.toHaveProperty("pinned");
  });

  it("keeps a message of text alone as a string, and sends nothing for an empty one", async () => {
    const { assistant, requests, conversation, transcript } = session(0, true);
    await assistant.send([{ type: "text", text: "   " }]);
    expect(requests).toHaveLength(0);
    await assistant.send([{ type: "text", text: " hello " }]);
    expect(conversation().messages[0]).toEqual({ role: "user", content: "hello" });
    expect(transcript()[0]).toEqual({ kind: "user", id: transcript()[0]?.id, text: "hello" });
  });

  it("sends a message that only attaches a file", async () => {
    const { assistant, requests, conversation } = session(0, true);
    await assistant.send([{ type: "file", blob, name: "shot.png" }]);
    expect(requests).toHaveLength(1);
    expect(conversation().messages[0]?.content).toEqual([{ type: "file", blob, name: "shot.png" }]);
  });
});
