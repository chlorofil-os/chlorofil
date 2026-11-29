/**
 * The `HttpStorageAdapter` cache keys per principal (spec 06-persistence-sync §1.1).
 */
import { describe, expect, it } from "vitest";
import {
  auditKeyOf,
  cacheKeyOf,
  cachePrefix,
  hashOf,
  principalKeyOf,
  principalOf,
  staleAuditKeys,
  staleCacheKeys,
} from "@/core/sync/cacheKey";

const WS = "8e5f1d2b-3c4d-4e5f-9a01-b2c3d4e5f6a7";
const prefix = cachePrefix("http://127.0.0.1:4010", WS);

describe("cache keys (spec 06-persistence-sync §1.1)", () => {
  it("prefixes by the base URL hash and the workspace", () => {
    expect(prefix).toBe(`chlorofil:cache:${hashOf("http://127.0.0.1:4010")}:${WS}`);
    expect(cachePrefix("http://other", WS)).not.toBe(prefix);
  });

  it("takes the /me id first, then the bearer token, else no principal", () => {
    expect(principalOf("user:a", "tok")).toBe(`u${hashOf("user:a")}`);
    expect(principalOf(null, "tok")).toBe(`t${hashOf("tok")}`);
    expect(principalOf(null, null)).toBe("");
    expect(principalOf("user:a", null)).not.toBe(principalOf("user:b", null));
  });

  it("keys the document and sync entries under the principal", () => {
    expect(cacheKeyOf(prefix, "", "")).toBe(prefix);
    expect(cacheKeyOf(prefix, "", "sync")).toBe(`${prefix}:sync`);
    expect(cacheKeyOf(prefix, "uabc", "")).toBe(`${prefix}:uabc`);
    expect(cacheKeyOf(prefix, "uabc", "sync")).toBe(`${prefix}:uabc:sync`);
  });

  it("finds the other principals' entries of the workspace only", () => {
    const a = principalOf("user:a", null);
    const b = principalOf("user:b", null);
    const other = cachePrefix("http://127.0.0.1:4010", "another-ws");
    const keys = [
      prefix,
      `${prefix}:sync`,
      cacheKeyOf(prefix, a, ""),
      cacheKeyOf(prefix, a, "sync"),
      cacheKeyOf(prefix, b, ""),
      cacheKeyOf(prefix, b, "sync"),
      principalKeyOf(prefix),
      `${prefix}0`,
      cacheKeyOf(other, a, "sync"),
      "chlorofil:workspace",
    ];
    expect(staleCacheKeys(keys, prefix, b)).toEqual([
      prefix,
      `${prefix}:sync`,
      cacheKeyOf(prefix, a, ""),
      cacheKeyOf(prefix, a, "sync"),
    ]);
    expect(staleCacheKeys(keys, prefix, "")).toEqual([
      cacheKeyOf(prefix, a, ""),
      cacheKeyOf(prefix, a, "sync"),
      cacheKeyOf(prefix, b, ""),
      cacheKeyOf(prefix, b, "sync"),
    ]);
  });

  it("keys a backend workspace's audit log by principal and finds the other principals' logs", () => {
    const a = principalOf("user:a", null);
    const b = principalOf("user:b", null);
    expect(auditKeyOf(WS, "")).toBe(`chlorofil:audit:${WS}`);
    expect(auditKeyOf(WS, b)).toBe(`chlorofil:audit:${WS}:${b}`);
    const keys = [
      auditKeyOf(WS, ""),
      auditKeyOf(WS, a),
      auditKeyOf(WS, b),
      auditKeyOf("another-ws", a),
      "chlorofil:audit:local",
    ];
    expect(staleAuditKeys(keys, WS, b)).toEqual([auditKeyOf(WS, ""), auditKeyOf(WS, a)]);
    expect(staleAuditKeys(keys, WS, "")).toEqual([auditKeyOf(WS, a), auditKeyOf(WS, b)]);
  });
});
