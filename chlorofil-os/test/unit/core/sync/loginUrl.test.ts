/**
 * The 401 banner's sign-in link (spec 06-persistence-sync §5.1, §8; decision 272): the `loginUrl`
 * of the auth scheme the client uses (`bearer` with `getToken`, `cookie` with `credentials:
 * "include"`), else the first scheme that has one.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHttpClient, type HttpStorageConfig } from "@/core/browser/httpClient";

afterEach(() => {
  vi.unstubAllGlobals();
});

const WS = "2f9b8a3e-6c1d-4e0a-9a51-6d3f0f4f2b10";

/** A client of `config` whose backend advertises `auth`, capabilities fetched. */
async function clientWith(
  auth: readonly Record<string, unknown>[],
  config: Partial<HttpStorageConfig> = {},
) {
  const caps = { levels: ["L0", "L1"], features: {}, auth, conflictPolicy: "client", limits: {} };
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(caps), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    ),
  );
  const client = createHttpClient({
    baseUrl: "https://backend.test/api",
    workspaceId: WS,
    ...config,
  });
  await client.fetchCapabilities();
  return client;
}

describe("loginUrl from the auth scheme in use (decision 272)", () => {
  it("cookie auth: the cookie scheme's loginUrl, not the bearer scheme's", async () => {
    const client = await clientWith(
      [
        { type: "bearer", loginUrl: "https://login.test/bearer" },
        { type: "cookie", loginUrl: "https://login.test/cookie" },
      ],
      { credentials: "include" },
    );
    expect(client.loginUrl()).toBe("https://login.test/cookie");
  });

  it("a cookie scheme alone with a loginUrl gives the link", async () => {
    const client = await clientWith([{ type: "cookie", loginUrl: "https://login.test/cookie" }]);
    expect(client.loginUrl()).toBe("https://login.test/cookie");
  });

  it("bearer auth: the bearer scheme's loginUrl", async () => {
    const client = await clientWith(
      [
        { type: "cookie", loginUrl: "https://login.test/cookie" },
        { type: "bearer", loginUrl: "https://login.test/bearer" },
      ],
      { getToken: () => Promise.resolve("t") },
    );
    expect(client.loginUrl()).toBe("https://login.test/bearer");
  });

  it("the scheme in use has none: the first scheme that has one; none at all: undefined", async () => {
    const fallback = await clientWith(
      [{ type: "bearer" }, { type: "cookie", loginUrl: "https://login.test/cookie" }],
      { getToken: () => Promise.resolve("t") },
    );
    expect(fallback.loginUrl()).toBe("https://login.test/cookie");
    const none = await clientWith([{ type: "none" }]);
    expect(none.loginUrl()).toBeUndefined();
  });
});
