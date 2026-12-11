/**
 * The parts of a user message (spec 08-assistant §1.1, §5; decisions 286, 288): what counts as
 * content, how a message is normalised, its text form and the blobs a conversation holds.
 */
import { describe, expect, it } from "vitest";
import { MAX_CARD_PARTS, MAX_FILE_PARTS } from "@/core/assistant/limits";
import {
  cardParts,
  conversationBlobs,
  fileParts,
  isUserContent,
  typedText,
  userContent,
  userText,
} from "@/core/assistant/parts";
import type { UserPart } from "@/core/assistant/provider";

const blob = (id: string) => ({ id, mime: "image/png", size: 3 });
const card = (cardId: string): UserPart => ({ type: "card", cardId });
const file = (id: string): UserPart => ({ type: "file", blob: blob(id), name: `${id}.png` });

describe("user message content (decision 286)", () => {
  it("takes a string, or parts of the three kinds", () => {
    expect(isUserContent("hello")).toBe(true);
    expect(isUserContent([{ type: "text", text: "hello" }, card("a"), file("b")])).toBe(true);
    expect(isUserContent([])).toBe(true);
  });

  it("refuses a part of another shape", () => {
    expect(isUserContent([{ type: "image", url: "x" }])).toBe(false);
    expect(isUserContent([{ type: "card", cardId: "" }])).toBe(false);
    expect(isUserContent([{ type: "file", blob: { id: "b" }, name: "b.png" }])).toBe(false);
    expect(isUserContent([{ type: "text" }])).toBe(false);
    expect(isUserContent({ type: "text", text: "x" })).toBe(false);
  });

  it("refuses more cards or files than a message may hold", () => {
    const cards = (n: number) => Array.from({ length: n }, (_, i) => card(`c${String(i)}`));
    const files = (n: number) => Array.from({ length: n }, (_, i) => file(`f${String(i)}`));
    expect(isUserContent(cards(MAX_CARD_PARTS))).toBe(true);
    expect(isUserContent(cards(MAX_CARD_PARTS + 1))).toBe(false);
    expect(isUserContent(files(MAX_FILE_PARTS))).toBe(true);
    expect(isUserContent(files(MAX_FILE_PARTS + 1))).toBe(false);
  });
});

describe("normalising a message", () => {
  it("is the trimmed text alone when nothing is pinned or attached", () => {
    expect(userContent("  hi  ")).toBe("hi");
    expect(userContent(" hi ", [{ type: "text", text: "ignored" }])).toBe("hi");
  });

  it("puts the text first, then each card once, then the files", () => {
    expect(userContent(" hi ", [file("b"), card("x"), card("y"), card("x")])).toEqual([
      { type: "text", text: "hi" },
      card("x"),
      card("y"),
      file("b"),
    ]);
    expect(userContent("", [card("x")])).toEqual([card("x")]);
  });

  it("reads the cards, files and typed text of either form", () => {
    const content = [{ type: "text", text: "a" } as const, card("x"), file("b"), card("x")];
    expect(cardParts(content)).toEqual(["x"]);
    expect(fileParts(content)).toEqual([{ blob: blob("b"), name: "b.png" }]);
    expect(typedText(content)).toBe("a");
    expect(cardParts("a")).toEqual([]);
    expect(fileParts("a")).toEqual([]);
    expect(typedText("a")).toBe("a");
  });
});

describe("a message as text (spec 08-assistant §5)", () => {
  it("is the string itself", () => {
    expect(userText("hello")).toBe("hello");
  });

  it("adds each card as a card link and each file by name", () => {
    const content = [{ type: "text", text: "see" } as const, card("x"), card("y"), file("b")];
    const titles: Record<string, string> = { x: "Plan [draft]" };
    expect(userText(content, (id) => titles[id])).toBe(
      "see\n[Plan draft](#/c/x)\n[card](#/c/y)\nb.png",
    );
    expect(userText([card("x")])).toBe("[card](#/c/x)");
  });
});

describe("the blobs a conversation holds (decision 288)", () => {
  it("lists the files of user messages and user rows, each once", () => {
    const held = conversationBlobs({
      messages: [
        { role: "user", content: [file("b1"), file("b2")] },
        { role: "assistant", content: "ok" },
        { role: "user", content: "plain" },
      ],
      transcript: [
        { kind: "user", parts: [file("b2"), file("b3")] },
        { kind: "notice" },
        { kind: "user" },
      ],
    });
    expect(held.map((b) => b.id)).toEqual(["b1", "b2", "b3"]);
  });
});
