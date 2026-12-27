/**
 * The backend directory after `user.reset` on the user stream (contract/asyncapi.yaml `userReset`,
 * spec 06-persistence-sync §9.6): events were lost, so it lists the workspaces and reads `/me`
 * again.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBackendWorkspaceDirectory } from "@/core/browser/workspaces";
import { memoryStorage } from "./fixtures";

/** A stand-in `EventSource`; the test fires `open` and events on the last one made. */
class FakeEventSource extends EventTarget {
  static last: FakeEventSource | undefined;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    super();
    FakeEventSource.last = this;
  }
  close() {
    FakeEventSource.last = undefined;
  }
  send(type: string, data: unknown) {
    this.dispatchEvent(
      new MessageEvent(type, { data: JSON.stringify({ type, data }), lastEventId: "9" }),
    );
  }
}

let tenant = { id: "acme", name: "Acme", role: "member" };
let seen: string[] = [];

beforeEach(() => {
  tenant = { id: "acme", name: "Acme", role: "member" };
  seen = [];
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      const { pathname } = new URL(input);
      seen.push(pathname);
      const body =
        pathname === "/capabilities"
          ? {
              levels: ["L0", "L1", "L4"],
              features: { directoryEvents: true },
              auth: [{ type: "cookie" }],
              conflictPolicy: "client",
              limits: {},
            }
          : pathname === "/me"
            ? { id: "u1", name: "Ada", tenants: [tenant] }
            : { items: [], next: null };
      return Promise.resolve(Response.json(body));
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("user.reset", () => {
  it("reads the user and tenants again, and lists the workspaces", async () => {
    const directory = createBackendWorkspaceDirectory({
      baseUrl: "https://b.test",
      workspaceId: "A",
      credentials: "include",
    });
    await directory.principal?.();
    const tenants: unknown[] = [];
    const off = directory.subscribePrincipal?.((read) => tenants.push(...read.tenants));
    await vi.waitFor(() => {
      expect(FakeEventSource.last).toBeDefined();
    });
    FakeEventSource.last?.onopen?.();
    tenant = { id: "acme", name: "Acme Ltd", role: "admin" };
    seen = [];
    FakeEventSource.last?.send("user.reset", { reason: "retention" });
    await vi.waitFor(() => {
      expect(seen).toContain("/workspaces");
    });
    await vi.waitFor(() => {
      expect(tenants).toEqual([{ id: "acme", name: "Acme Ltd", role: "admin" }]);
    });
    off?.();
  });
});
