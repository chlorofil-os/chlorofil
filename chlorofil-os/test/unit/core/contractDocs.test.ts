import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromFile, Parser } from "@asyncapi/parser";
import { describe, expect, it } from "vitest";

/** What the lint does not check in the contract files (spec 06-persistence-sync §5). */
const contractFile = (name: string) =>
  fileURLToPath(new URL(`../../../../contract/${name}`, import.meta.url));
const OPENAPI = readFileSync(contractFile("openapi.yaml"), "utf8");

interface CardEvent {
  type: string;
  data: Record<string, unknown>;
}

/** The live card records among example events. */
const liveCards = (events: readonly CardEvent[]) =>
  events.filter((e) => e.type === "card.upserted" || e.type === "card.moved").map((e) => e.data);

describe("401 unauthenticated (openapi.yaml)", () => {
  it("is documented by every operation but the public GET /capabilities", () => {
    const operations = OPENAPI.split(/^ {6}operationId: /m).slice(1);
    expect(operations.length).toBeGreaterThan(50);
    const without = operations
      .filter((text) => !/^ {8}"401":/m.test(text))
      .map((text) => /^\w+/.exec(text)?.[0]);
    expect(without).toEqual(["getCapabilities"]);
  });
});

describe("live card records in the event examples carry createdAt (CardRecord)", () => {
  it("in openapi.yaml's stream example", () => {
    const events = [...OPENAPI.matchAll(/^ *data: (\{"specversion".*\})$/gm)].map(
      (m) => JSON.parse(m[1] ?? "") as CardEvent,
    );
    const cards = liveCards(events);
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toHaveProperty("createdAt");
  });

  it("in asyncapi.yaml's message examples", async () => {
    const { document } = await fromFile(new Parser(), contractFile("asyncapi.yaml")).parse();
    const examples = (document?.allMessages().all() ?? []).flatMap((m) => m.examples().all());
    const cards = liveCards(examples.map((e) => e.payload() as unknown as CardEvent));
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toHaveProperty("createdAt");
  });
});
