/**
 * The caller's roles at L4 (spec 06-persistence-sync §5.2, §9.1) over a stubbed `fetch`:
 * capabilities that arrive after load (the backend was unreachable) ask the roles of the last state
 * at once, not at the next state or poll tick; the role of a local create is not asked until the
 * server has it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpClient } from "@/core/browser/httpClient";
import { createSharing } from "@/core/browser/shareClient";
import { ROOT_ID } from "@/core/model";
import { initialState } from "@/core/workspace";
import { build, registerTestTypes } from "./fixtures";

registerTestTypes();

const BASE = "https://backend.test";
const WS = "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10";

/** Lets pending promise chains settle. */
const flush = async () => {
  for (let i = 0; i < 50; i++) await Promise.resolve();
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createSharing", () => {
  it("asks the last state's roles when the capabilities arrive late", async () => {
    let up = false;
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const path = new URL(input).pathname;
        if (!up) return Promise.reject(new TypeError("Failed to fetch"));
        if (path === "/capabilities") {
          const caps = {
            levels: ["L0", "L1", "L2", "L3", "L4"],
            features: {},
            auth: [{ type: "bearer" }],
            conflictPolicy: "client",
            limits: {},
          };
          return Promise.resolve(Response.json(caps));
        }
        asked.push(path);
        return Promise.resolve(Response.json({ role: "owner" }));
      }),
    );
    const client = createHttpClient({ baseUrl: BASE, workspaceId: WS });
    const sharing = createSharing(client, () => Promise.resolve());
    await client.fetchCapabilities().catch(() => null);
    sharing.seen(initialState);
    await flush();
    expect(asked).toEqual([]);
    up = true;
    await client.fetchCapabilities();
    await flush();
    expect(asked).toContain(`/workspaces/${WS}/cards/root/permissions`);
  });

  it("does not ask the role of a local create the server has not applied yet", async () => {
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string) => {
        const url = new URL(input);
        if (url.pathname.endsWith("/permissions")) asked.push(url.pathname.split("/")[4] ?? "");
        const body =
          url.pathname === "/capabilities"
            ? {
                levels: ["L0", "L1", "L2", "L3", "L4"],
                features: {},
                auth: [{ type: "none" }],
                conflictPolicy: "client",
                limits: {},
              }
            : { role: "owner", actions: [] };
        return Promise.resolve(
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }),
    );
    const client = createHttpClient({ baseUrl: "https://backend.test", workspaceId: "A" });
    await client.fetchCapabilities();
    const pending = new Set(["n1"]);
    const sharing = createSharing(
      client,
      () => Promise.resolve(),
      (id) => pending.has(id),
    );
    const { tree, ui } = build(["c1", ROOT_ID], ["n1", ROOT_ID]);
    sharing.seen({ tree, ui });
    await vi.waitFor(() => expect(asked).toHaveLength(2));
    expect(asked.sort()).toEqual(["c1", ROOT_ID].sort());
    pending.delete("n1");
    sharing.retry();
    await vi.waitFor(() => expect(asked).toContain("n1"));
  });
});
