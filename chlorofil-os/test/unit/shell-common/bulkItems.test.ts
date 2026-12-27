/**
 * The bulk bar's and bulk menu's items (spec 05-shell §4.10): any selected card's refusal disables
 * an item with its reason.
 */
import { describe, expect, it } from "vitest";
import type { CommandRegistry } from "@/core/commandTypes";
import { ROOT_ID } from "@/core/model";
import { bulkItems } from "@/shell-common/selection";
import { DEFAULT_SHELL_STRINGS as S } from "@/shell-common/strings";
import { build, registerTestTypes } from "../core/fixtures";

registerTestTypes();

describe("bulk items (spec 05-shell §4.10)", () => {
  it("Move to… is disabled when a card after the first cannot move", () => {
    const registry = {
      checkCall: (name: string, args: { cardId?: string; cardIds?: readonly string[] }) => {
        const ids = [args.cardId, ...(args.cardIds ?? [])];
        const stuck = name === "ui.movePicker.open" && ids.includes("b");
        return !stuck || { code: "refused", reason: "B stays here" };
      },
    } as unknown as CommandRegistry;
    const state = build(["a", ROOT_ID], ["b", ROOT_ID], ["c", ROOT_ID]);
    const move = (ids: readonly string[]) =>
      bulkItems(registry, S, state, ids, { openPicker: () => undefined }).find(
        (item) => item.key === "move",
      )?.disabledReason;
    expect(move(["a", "c"])).toBeNull();
    expect(move(["a", "b"])).toBe("B stays here");
  });
});
