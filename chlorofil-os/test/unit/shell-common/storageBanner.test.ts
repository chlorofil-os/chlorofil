/**
 * The storage banner (spec 06-persistence-sync §1.3, 05-shell §10, decision 268): one at a time,
 * the save failure first, then a failed device cache write, then the size warning.
 */
import { describe, expect, it } from "vitest";
import { SAVED_STATUS } from "@/core/model";
import { DEFAULT_SHELL_STRINGS as S, storageBanner } from "@/shell-common/strings";

describe("storageBanner (decision 268)", () => {
  const cacheFailed = { ...SAVED_STATUS, state: "offline" as const, cacheFailed: true };

  it("a failed cache write shows its warning, which outranks the size warning", () => {
    expect(storageBanner(S, cacheFailed, false)).toEqual({ kind: "cache", text: S.cacheFailed });
    expect(storageBanner(S, cacheFailed, true)).toEqual({ kind: "cache", text: S.cacheFailed });
    expect(S.cacheFailed).toMatch(/reload/);
  });

  it("the save failure outranks it", () => {
    const error = { ...cacheFailed, state: "error" as const, message: "Sign in required" };
    expect(storageBanner(S, error, false)).toEqual({ kind: "error", text: "Sign in required" });
  });

  it("no failure: the size warning while oversize, else none", () => {
    expect(storageBanner(S, SAVED_STATUS, true)).toEqual({ kind: "size", text: S.sizeWarning });
    expect(storageBanner(S, SAVED_STATUS, false)).toBeNull();
  });
});
