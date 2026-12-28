/**
 * The assistant's turn context and transcript (spec 08-assistant §3, §6): child `facts` reach the
 * context as their own field beside the summary (plan decision 122), and the bulk confirmation's
 * answer is a transcript item of its own (decision 124), approved or declined.
 */
import { describe, expect, it } from "vitest";
import { buildContext } from "@/core/assistant/context";
import {
  isUserContent,
  messageBlobs,
  providerHistory,
  userText,
  withinPartLimits,
  type UserPart,
} from "@/core/assistant/parts";
import {
  BULK_AFTER,
  type Conversation,
  trimConversation,
  createAssistantSession,
  type TranscriptItem,
} from "@/core/assistant/loop";
import { toModelName } from "@/core/assistant/names";
import type { AssistantEvent, ModelProvider } from "@/core/assistant/provider";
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
  let responses = 0;
  const provider: ModelProvider = {
    id: "test",
    label: "Test",
    async *turn(): AsyncIterable<AssistantEvent> {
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

describe("composer parts (decisions 286–288)", () => {
  const card = { type: "card", cardId: "x" } as const;
  const file = {
    type: "file",
    name: "photo.png",
    blob: { id: "b", mime: "image/png", size: 20 },
  } as const;
  const parts: UserPart[] = [{ type: "text", text: "Review" }, card, file];

  it("accepts text and complete parts and rejects malformed references", () => {
    expect(isUserContent("hello")).toBe(true);
    expect(isUserContent(parts)).toBe(true);
    for (const value of [
      [],
      [{ ...file, blob: {} }],
      [{ ...card, cardId: "" }],
      [{ type: "unknown" }],
    ])
      expect(isUserContent(value)).toBe(false);
    expect(withinPartLimits(parts)).toBe(true);
    expect(withinPartLimits(Array.from({ length: 11 }, () => card))).toBe(false);
    expect(withinPartLimits(Array.from({ length: 5 }, () => file))).toBe(false);
    expect(withinPartLimits(parts, { maxFileParts: 0 })).toBe(false);
  });

  it("keeps files while converting only historical cards to links", () => {
    const user = { role: "user", content: parts } as const;
    const history = providerHistory([user, user, { role: "assistant", content: "ok" }]);
    expect(history[0]?.content).toEqual([parts[0], { type: "text", text: "[x](#/c/x)" }, file]);
    expect(history[1]).toEqual(user);
    expect(userText(parts)).toBe("Review [x](#/c/x) photo.png");
    expect(messageBlobs([user])).toEqual([file.blob]);
    const trimmed = trimConversation({
      messages: [
        user,
        { role: "assistant", content: "a".repeat(65536) },
        { role: "user", content: "next" },
      ],
      transcript: [
        { kind: "user", id: "1", text: "Review" },
        { kind: "user", id: "2", text: "next" },
      ],
    });
    expect(messageBlobs(trimmed.messages)).toEqual([]);
    expect(trimmed.messages).toEqual([{ role: "user", content: "next" }]);
  });

  it("drops apps before pins and excludes missing, duplicate, self and outside cards", () => {
    const state = build(["a", ROOT_ID], ["self", "a"], ["x", "a"], ["outside", ROOT_ID]);
    const context = buildContext(state, {
      self: "self",
      scope: "a",
      pinned: ["outside", "self", "missing", "x", "x"],
      apps: [{ app: "x", method: "ui/message", content: "a".repeat(16384) }],
    });
    expect(context).not.toHaveProperty("apps");
    expect(context["pinned"]).toMatchObject([{ id: "x", card: { untrusted: true } }]);
    expect(new TextEncoder().encode(JSON.stringify(context)).length).toBeLessThanOrEqual(16384);
  });

  it("refuses an out-of-scope pin before starting a turn", async () => {
    const { assistant, transcript } = session(0, true);
    await assistant.send([{ type: "card", cardId: ROOT_ID }]);
    expect(transcript()).toEqual([]);
    await assistant.send([{ type: "card", cardId: "a" }]);
    expect(transcript()[0]).toMatchObject({ kind: "user", text: "[a](#/c/a)" });
  });
});

describe("edit and resend (decision 290)", () => {
  it("rejects stale edits, replaces only the latest turn and retains its changes", async () => {
    const { assistant, store, transcript } = session(1, true);
    await assistant.send("create");
    const first = transcript()[0]?.id;
    expect(childIds(store.getState(), "a")).toHaveLength(2);
    await assistant.send("rewrite", first);
    expect(childIds(store.getState(), "a")).toHaveLength(2);
    expect(transcript().filter((t) => t.kind === "user")).toMatchObject([{ text: "rewrite" }]);
    await assistant.send("latest");
    await assistant.send("stale", first);
    expect(transcript().filter((t) => t.kind === "user")).toMatchObject([
      { text: "rewrite" },
      { text: "latest" },
    ]);
  });
});

describe("Undo of a tool row", () => {
  it("is offered for the newest change only, and once", async () => {
    const { assistant, store, transcript } = session(2, true);
    await assistant.send("make cards");
    const rows = () => transcript().filter((t) => t.kind === "tool");
    const [first, last] = rows();
    if (!first || !last) throw new Error("two rows expected");
    expect([first, last].map((row) => assistant.canUndo(row))).toEqual([false, true]);
    expect(await assistant.undo(first)).toBeNull();
    expect((await assistant.undo(last))?.isError).toBeUndefined();
    expect(childIds(store.getState(), "a")).toHaveLength(2);
    expect(rows().map((row) => row.undone)).toEqual([undefined, true]);
    expect(rows().map((row) => assistant.canUndo(row))).toEqual([true, false]);
  });
});
