/**
 * The backend client's own state over a stubbed `fetch` and `EventSource` (plan decisions 125,
 * 127–130): schema publishing retried with backoff, capabilities that change (late arrival)
 * announced once, a document save's one tool call as `meta`, and the per-user stream: opened when
 * capabilities arrive late, `resync` only on a first connect or `user.reset`, a reconnect resuming
 * after the last event id, and the watch list kept by `watch.changed` / `watch.deleted`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpClient } from "@/core/browser/httpClient";
import { createBackendServices, type UserEvent } from "@/core/browser/services";

const BASE = "https://backend.test";
const WS = "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10";

/** Capabilities with `features` and bearer auth. */
const caps = (features: Record<string, boolean>, levels = ["L0", "L1"]) => ({
  levels,
  features,
  auth: [{ type: "bearer" }],
  conflictPolicy: "client",
  limits: {},
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });

/** A request as the stub saw it. */
interface Seen {
  readonly method: string;
  readonly path: string;
  readonly body: unknown;
}

/**
 * Stubs `fetch` with `answer` (method and path, query included, to a response); every request is
 * recorded in the returned list.
 */
function stubFetch(answer: (method: string, path: string) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string, init?: RequestInit) => {
      const url = new URL(input);
      const method = init?.method ?? "GET";
      const path = `${url.pathname}${url.search}`;
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      seen.push({ method, path, body });
      return Promise.resolve(answer(method, path));
    }),
  );
  return seen;
}

/** A stand-in `EventSource`: records each instance; tests fire `open`, events and errors. */
class FakeEventSource extends EventTarget {
  static made: FakeEventSource[] = [];
  onopen: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  constructor(readonly url: string) {
    super();
    FakeEventSource.made.push(this);
  }
  close() {
    this.closed = true;
  }
  open() {
    this.onopen?.(new Event("open"));
  }
  fail() {
    this.onerror?.(new Event("error"));
  }
  send(type: string, id: string, data: unknown) {
    const envelope = { specversion: "1.0", id, source: "/me", type, data };
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify(envelope), lastEventId: id }));
  }
}

/** Lets pending promise chains (a stubbed fetch and its body) settle. */
const flush = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

/** The `i`-th EventSource made. */
function source(i: number): FakeEventSource {
  const made = FakeEventSource.made[i];
  if (!made) throw new Error(`no EventSource #${i}`);
  return made;
}

beforeEach(() => {
  FakeEventSource.made = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("publishSchemas", () => {
  it("retries a 503 with backoff until it lands, then stops", async () => {
    vi.useFakeTimers();
    let puts = 0;
    const seen = stubFetch((method, path) => {
      if (path === "/capabilities") return json(caps({ schemasWrite: true }));
      if (method === "GET") return json({ types: {} }, 200, { ETag: '"s1"' });
      puts += 1;
      return puts === 1 ? json({ type: "urn:x", title: "Busy" }, 503) : json({ types: {} });
    });
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    await client.fetchCapabilities();
    await client.publishSchemas();
    expect(puts).toBe(1);
    await vi.advanceTimersByTimeAsync(1300);
    expect(puts).toBe(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(puts).toBe(2);
    expect(seen.filter((r) => r.method === "PUT").every((r) => r.body !== undefined)).toBe(true);
  });

  it("retries a network failure, and gives up on a 400", async () => {
    vi.useFakeTimers();
    let puts = 0;
    stubFetch((method, path) => {
      if (path === "/capabilities") return json(caps({ schemasWrite: true }));
      if (method === "GET") return json({ types: {} });
      puts += 1;
      if (puts === 1) throw new TypeError("offline");
      return json({ type: "urn:chlorofil:problem:validation-failed", title: "Bad" }, 400);
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    await client.fetchCapabilities();
    await client.publishSchemas();
    await vi.advanceTimersByTimeAsync(1300);
    expect(puts).toBe(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(puts).toBe(2);
  });

  it("publishes once per capabilities fetch", async () => {
    let puts = 0;
    stubFetch((method, path) => {
      if (path === "/capabilities") return json(caps({ schemasWrite: true }));
      if (method === "PUT") puts += 1;
      return json({ types: {} });
    });
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    await client.fetchCapabilities();
    await client.publishSchemas();
    await client.publishSchemas();
    expect(puts).toBe(1);
  });
});

describe("capabilities", () => {
  it("counts and announces only fetches that changed them", async () => {
    let features = { notifications: false };
    stubFetch(() => json(caps(features)));
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    const heard = vi.fn();
    client.onCapabilities(heard);
    expect(client.capsVersion()).toBe(0);
    await client.fetchCapabilities();
    await client.fetchCapabilities();
    expect(client.capsVersion()).toBe(1);
    features = { notifications: true };
    await client.fetchCapabilities();
    expect(client.capsVersion()).toBe(2);
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("takeSaveMeta", () => {
  it("names the one tool call since the last take; several name none; restore puts them back", () => {
    stubFetch(() => json({}));
    const services = createBackendServices(createHttpClient({ baseUrl: BASE, workspaceId: WS }));
    const rename = { tool: "workspace.card.rename", auditId: "a1", caller: "ui" };
    const move = { tool: "workspace.card.move", auditId: "a2", caller: "ui" };
    services.noteWrite(["c1", "c2"], rename);
    const first = services.takeSaveMeta();
    expect(first.meta).toEqual(rename);
    expect(services.takeSaveMeta().meta).toBeUndefined();
    services.noteWrite(["c1"], rename);
    services.noteWrite(["c3"], move);
    const both = services.takeSaveMeta();
    expect(both.meta).toBeUndefined();
    first.restore();
    expect(services.takeSaveMeta().meta).toEqual(rename);
  });
});

describe("the user stream", () => {
  const watch = (id: string, workspaceId = WS, inaccessible?: boolean) => ({
    id,
    workspaceId,
    cardId: "root",
    subtree: false,
    createdAt: "2026-10-11T08:00:00.000Z",
    ...(inaccessible === undefined ? {} : { inaccessible }),
  });

  it("opens when capabilities arrive late, resumes after the last id and resyncs only when it must", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeEventSource);
    let online = false;
    const seen = stubFetch((_method, path) => {
      if (path === "/capabilities") {
        if (!online) throw new TypeError("offline");
        return json(caps({ notifications: true }));
      }
      if (path.startsWith("/me/watches")) return json({ items: [watch("w0")] });
      return json({});
    });
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    const services = createBackendServices(client);
    const events: UserEvent["type"][] = [];
    services.notifications.onEvent((event) => events.push(event.type));
    await expect(client.fetchCapabilities()).rejects.toThrow(TypeError);
    await flush();
    expect(FakeEventSource.made).toHaveLength(0);

    online = true;
    await client.fetchCapabilities();
    await flush();
    expect(FakeEventSource.made).toHaveLength(1);
    const first = source(0);
    expect(first.url).not.toContain("lastEventId");
    first.open();
    await flush();
    expect(events).toEqual(["resync"]);
    expect(services.notifications.watches.get().items.map((w) => w.id)).toEqual(["w0"]);
    const reads = seen.filter((r) => r.path.startsWith("/me/watches")).length;

    first.send("watch.changed", "b.5", watch("w1", WS, true));
    first.send("watch.changed", "b.6", watch("w9", "00000000-0000-4000-8000-000000000000"));
    first.send("watch.deleted", "b.7", { id: "w0", workspaceId: WS });
    const items = services.notifications.watches.get().items;
    expect(items.map((w) => [w.id, w.inaccessible ?? false])).toEqual([["w1", true]]);

    first.fail();
    await vi.advanceTimersByTimeAsync(1300);
    expect(FakeEventSource.made).toHaveLength(2);
    const second = source(1);
    expect(new URL(second.url).searchParams.get("lastEventId")).toBe("b.7");
    second.open();
    await flush();
    expect(events.filter((t) => t === "resync")).toHaveLength(1);
    expect(seen.filter((r) => r.path.startsWith("/me/watches")).length).toBe(reads);

    second.send("user.reset", "b.9", { reason: "retention" });
    await flush();
    expect(events.filter((t) => t === "resync")).toHaveLength(2);
    expect(events).not.toContain("user.reset");
    expect(seen.filter((r) => r.path.startsWith("/me/watches")).length).toBe(reads + 1);
  });
});
