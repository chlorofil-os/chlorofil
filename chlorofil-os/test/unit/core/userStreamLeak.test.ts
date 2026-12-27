/**
 * The user's stream (spec 06-persistence-sync §5.2) is one per page while someone listens: an open
 * that fails after its listeners left and new ones came starts no second stream beside theirs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpClient } from "@/core/browser/httpClient";
import { createBackendServices } from "@/core/browser/services";

/** A stand-in `EventSource`; `open` those not closed. */
class FakeEventSource extends EventTarget {
  static open = new Set<FakeEventSource>();
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    super();
    FakeEventSource.open.add(this);
  }
  close() {
    FakeEventSource.open.delete(this);
  }
}

/** The stream ticket requests not answered yet, oldest first. */
let tickets: { readonly answer: (response: Response) => void; readonly fail: () => void }[] = [];

const CAPS = {
  levels: ["L0", "L1"],
  features: { notifications: true },
  auth: [{ type: "bearer" }],
  conflictPolicy: "client",
  limits: {},
};

beforeEach(() => {
  vi.useFakeTimers();
  tickets = [];
  FakeEventSource.open.clear();
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      const { pathname } = new URL(input);
      if (pathname === "/capabilities") return Promise.resolve(Response.json(CAPS));
      if (pathname !== "/me/stream-ticket") return Promise.resolve(Response.json({ items: [] }));
      return new Promise<Response>((resolve, reject) => {
        const fail = () => {
          reject(new TypeError("Failed to fetch"));
        };
        tickets.push({ answer: resolve, fail });
      });
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("an open that fails after a resubscribe", () => {
  it("leaves the new listeners' stream the only one, closed when they leave", async () => {
    const client = createHttpClient({
      baseUrl: "https://b.test",
      workspaceId: "w",
      getToken: () => Promise.resolve("t"),
    });
    await client.fetchCapabilities();
    const { notifications } = createBackendServices(client);
    const offFirst = notifications.onEvent(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    offFirst();
    const offSecond = notifications.onEvent(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(tickets).toHaveLength(2);
    tickets[0]?.fail();
    tickets[1]?.answer(Response.json({ ticket: "k" }));
    await vi.advanceTimersByTimeAsync(5000);
    tickets[2]?.answer(Response.json({ ticket: "k" }));
    await vi.advanceTimersByTimeAsync(0);
    expect(tickets).toHaveLength(2);
    expect(FakeEventSource.open.size).toBe(1);
    offSecond();
    expect(FakeEventSource.open.size).toBe(0);
  });
});
