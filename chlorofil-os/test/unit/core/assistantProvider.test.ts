/**
 * The HTTP model provider's stream (plan decision 115): the turn ends at `RUN_FINISHED` /
 * `RUN_ERROR` and the response body is cancelled there, even when the backend keeps streaming.
 * And `providerResolves` (decision 116): which mount options resolve to a provider, the
 * `requireFeature` capabilities question asked once per option object.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AssistantEvent, AssistantOptions, ModelProvider } from "@/core/assistant/provider";
import { providerResolves } from "@/core/browser/providers/available";
import { createHttpProvider } from "@/core/browser/providers/http";

const ENDPOINT = { baseUrl: "https://backend.test", workspaceId: "ws" };
const encoder = new TextEncoder();
const sse = (event: object) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`);

/**
 * A `text/event-stream` body that sends `first`, then a heartbeat event on every pull and never
 * closes; `state` counts the pulls and records the cancel.
 */
function endlessBody(first: readonly object[]) {
  const state = { pulls: 0, cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const event of first) controller.enqueue(sse(event));
    },
    pull(controller) {
      state.pulls++;
      controller.enqueue(sse({ type: "TEXT_MESSAGE_CONTENT", delta: " more" }));
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { body, state };
}

/** The events of one turn of the HTTP provider against `body`. */
async function turnEvents(body: ReadableStream<Uint8Array>): Promise<AssistantEvent[]> {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(new Response(body, { headers: { "Content-Type": "text/event-stream" } })),
    ),
  );
  const events: AssistantEvent[] = [];
  const turn = createHttpProvider(ENDPOINT).turn({
    system: "",
    messages: [{ role: "user", content: "hi" }],
    tools: [],
    context: {},
    signal: new AbortController().signal,
  });
  for await (const event of turn) events.push(event);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return events;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HTTP provider stream", () => {
  it("cancels the body after RUN_FINISHED while the backend keeps streaming", async () => {
    const { body, state } = endlessBody([
      { type: "TEXT_MESSAGE_CONTENT", delta: "Hello" },
      { type: "RUN_FINISHED", outcome: "stop" },
      { type: "TEXT_MESSAGE_CONTENT", delta: " ignored" },
    ]);
    const events = await turnEvents(body);
    expect(events).toEqual([
      { type: "text-delta", text: "Hello" },
      { type: "end", reason: "stop" },
    ]);
    expect(state.cancelled).toBe(true);
    expect(state.pulls).toBeLessThan(3);
  });

  it("cancels the body after RUN_ERROR, the Problem title as the message", async () => {
    const { body, state } = endlessBody([
      { type: "RUN_ERROR", problem: { type: "about:blank", title: "Quota" } },
    ]);
    const events = await turnEvents(body);
    expect(events).toEqual([{ type: "end", reason: "error", message: "Quota" }]);
    expect(state.cancelled).toBe(true);
  });
});

describe("providerResolves", () => {
  it("resolves no provider without an option or with false; the app's provider or an endpoint at once", () => {
    const provider: ModelProvider = {
      id: "p",
      label: "P",
      turn: () => ({
        [Symbol.asyncIterator]: () => ({
          next: () => Promise.resolve({ done: true as const, value: undefined }),
        }),
      }),
    };
    expect(providerResolves(undefined)).toBe(false);
    expect(providerResolves(false)).toBe(false);
    expect(providerResolves({ provider })).toBe(true);
    expect(providerResolves({ endpoint: ENDPOINT })).toBe(true);
  });

  it("asks the capabilities once per option object for requireFeature", async () => {
    const caps = (assistant: boolean) =>
      new Response(JSON.stringify({ levels: ["L0"], auth: [], features: { assistant } }), {
        headers: { "Content-Type": "application/json" },
      });
    const fetch = vi.fn(() => Promise.resolve(caps(true)));
    vi.stubGlobal("fetch", fetch);
    const options: AssistantOptions = { endpoint: ENDPOINT, requireFeature: true };
    expect(await providerResolves(options)).toBe(true);
    expect(await providerResolves(options)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    fetch.mockImplementation(() => Promise.resolve(caps(false)));
    expect(await providerResolves({ endpoint: ENDPOINT, requireFeature: true })).toBe(false);
    fetch.mockImplementation(() => Promise.reject(new TypeError("offline")));
    expect(await providerResolves({ endpoint: ENDPOINT, requireFeature: true })).toBe(false);
  });
});
