/** What a read leaves in the History dialog (shell/historyRead.ts). */
import { expect, it } from "vitest";
import { refuse } from "@/core/refusal";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { afterRead } from "@/shell/historyRead";

it("a refused read keeps the entries shown, a later successful one drops the error", () => {
  const first = afterRead({ entries: null, error: "" }, [], DEFAULT_SHELL_STRINGS);
  expect(first).toEqual({ entries: [], error: "" });
  const refused = afterRead(first, refuse("failed", "offline", {}), DEFAULT_SHELL_STRINGS);
  expect(refused.entries).toBe(first.entries);
  expect(refused.error).not.toBe("");
  expect(afterRead(refused, [], DEFAULT_SHELL_STRINGS)).toEqual({ entries: [], error: "" });
});
