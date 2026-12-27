/**
 * The backend directory's `/me` (spec 06-persistence-sync §1.1, decisions 313, 321) over a stubbed
 * `fetch`: a first read that failed is tried again while the directory is listened to.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBackendWorkspaceDirectory } from "@/core/browser/workspaces";
import { memoryStorage } from "./fixtures";

const TENANTS = [
  { id: "acme", name: "Acme", role: "member" },
  { id: "globex", name: "Globex", role: "admin" },
];

/** What `GET /me` answers now: a status, or `null` for a network failure. */
let meStatus: number | null = 200;
let capsUp = true;
let seen: string[] = [];
let online: (() => void) | undefined;

const count = (path: string) => seen.filter((p) => p === path).length;

/** Runs the pending requests and the timers due within `ms`. */
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  meStatus = 200;
  capsUp = true;
  seen = [];
  online = undefined;
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: () => void) => {
      if (type === "online") online = listener;
    },
    removeEventListener: (type: string, listener: () => void) => {
      if (type === "online" && online === listener) online = undefined;
    },
  });
  vi.stubGlobal("localStorage", memoryStorage());
  localStorage.setItem("chlorofil:tenant:active", JSON.stringify("globex"));
  vi.stubGlobal(
    "fetch",
    vi.fn((input: string) => {
      const url = new URL(input);
      seen.push(`${url.pathname}${url.search}`);
      if (url.pathname === "/capabilities") {
        if (!capsUp) return Promise.reject(new TypeError("Failed to fetch"));
        return Promise.resolve(
          Response.json({
            levels: ["L0", "L1"],
            features: {},
            auth: [{ type: "cookie" }],
            conflictPolicy: "client",
            limits: {},
          }),
        );
      }
      if (url.pathname === "/me") {
        if (meStatus === null) return Promise.reject(new TypeError("Failed to fetch"));
        return Promise.resolve(
          Response.json({ id: "u1", name: "Ada", tenants: TENANTS }, { status: meStatus }),
        );
      }
      const items = url.search === "?tenant=globex" ? [{ id: "G1", tenantId: "globex" }] : [];
      return Promise.resolve(Response.json({ items, next: null }));
    }),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A directory whose boot read `/me` and the listing, then listened as the shell does. */
async function boot() {
  const directory = createBackendWorkspaceDirectory({
    baseUrl: "https://b.test",
    workspaceId: "A",
    credentials: "include",
  });
  await directory.principal?.();
  await directory.list();
  const principals: string[][] = [];
  const lists: string[][] = [];
  const offPrincipal = directory.subscribePrincipal?.((read) => {
    principals.push(read.tenants.map((t) => t.id));
  });
  const offList = directory.subscribe?.((entries) => {
    lists.push(entries.map((e) => `${e.tenantId}/${e.id}`));
  });
  const stop = () => {
    offPrincipal?.();
    offList?.();
  };
  return { directory, principals, lists, stop };
}

describe("a first /me that failed", () => {
  it.each([503, 429, null])("is read again until it answers (%s)", async (failure) => {
    meStatus = failure;
    const { directory, principals, lists, stop } = await boot();
    expect(directory.tenant?.()).toBe("local");
    await pass(1300);
    expect(count("/me")).toBe(2);
    meStatus = 200;
    await pass(2500);
    expect(count("/me")).toBe(3);
    expect(directory.tenant?.()).toBe("globex");
    expect(principals).toEqual([["acme", "globex"]]);
    expect(lists).toEqual([["globex/G1"]]);
    await pass(120_000);
    expect(count("/me")).toBe(3);
    expect(online).toBeUndefined();
    stop();
  });

  it("is read again at once when the browser is online again", async () => {
    meStatus = null;
    const { directory, stop } = await boot();
    meStatus = 200;
    online?.();
    await pass();
    expect(directory.tenant?.()).toBe("globex");
    stop();
  });

  it("is read again after an offline start whose first answer from /me fails", async () => {
    capsUp = false;
    meStatus = 503;
    const { directory, lists, stop } = await boot();
    capsUp = true;
    online?.();
    await pass();
    expect(count("/me")).toBe(1);
    expect(directory.tenant?.()).toBe("local");
    meStatus = 200;
    await pass(1300);
    expect(directory.tenant?.()).toBe("globex");
    expect(lists.at(-1)).toEqual(["globex/G1"]);
    stop();
  });

  it.each([401, 404])("is not read again without a user or a /me (%i)", async (status) => {
    meStatus = status;
    const { stop } = await boot();
    await pass(120_000);
    expect(count("/me")).toBe(1);
    stop();
  });

  it("is left alone once nobody listens", async () => {
    meStatus = 503;
    const { stop } = await boot();
    stop();
    await pass(120_000);
    expect(count("/me")).toBe(1);
    expect(online).toBeUndefined();
  });
});
