/**
 * The HTTP adapter's poll interval (spec 06-persistence-sync §1.1, §8):
 * `max(pollSeconds, limits.pollMinSeconds)`, also when the capabilities arrive after an offline
 * start.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHttpStorageAdapter } from "@/core/browser/http";
import { createHttpClient } from "@/core/browser/httpClient";

const CONFIG = {
  baseUrl: "https://backend.test",
  workspaceId: "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10",
};

const target = () => ({ addEventListener: vi.fn(), removeEventListener: vi.fn() });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", target());
  vi.stubGlobal("document", { ...target(), visibilityState: "hidden" });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the poll interval", () => {
  it("follows pollMinSeconds of capabilities that arrive after an offline start", async () => {
    let up = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        up
          ? Promise.resolve(
              Response.json({
                levels: ["L0"],
                features: {},
                auth: [{ type: "none" }],
                conflictPolicy: "client",
                limits: { pollMinSeconds: 120 },
              }),
            )
          : Promise.reject(new TypeError("Failed to fetch")),
      ),
    );
    const client = createHttpClient(CONFIG);
    const adapter = createHttpStorageAdapter(CONFIG, client);
    await adapter.load().catch(() => null);
    const set = vi.spyOn(globalThis, "setInterval");
    const clear = vi.spyOn(globalThis, "clearInterval");
    const stop = adapter.subscribe?.(() => undefined);
    expect(set.mock.calls.map((c) => c[1])).toEqual([30_000]);
    const first: unknown = set.mock.results[0]?.value;
    up = true;
    await client.fetchCapabilities();
    expect(set.mock.calls.map((c) => c[1])).toEqual([30_000, 120_000]);
    expect(clear).toHaveBeenCalledWith(first);
    stop?.();
    expect(clear).toHaveBeenLastCalledWith(set.mock.results[1]?.value);
  });

  it("stays off while the workspace is not live", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const client = createHttpClient(CONFIG);
    const adapter = createHttpStorageAdapter(CONFIG, client);
    await adapter.load().catch(() => null);
    const stop = adapter.subscribe?.(() => undefined);
    await adapter.setLive?.(false);
    const set = vi.spyOn(globalThis, "setInterval");
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(Response.json({ levels: ["L0"], limits: { pollMinSeconds: 120 } })),
      ),
    );
    await client.fetchCapabilities();
    expect(set).not.toHaveBeenCalled();
    stop?.();
  });
});
