/**
 * The system cards' open tools (spec 05-shell §5.2, §6.2; decisions 187, 204): `ui.activity.open`
 * creates the activity card under the root and focuses it, focuses an existing one, and is refused
 * with the create's refusal when the card cannot be created, so a caller sees why nothing opened.
 */
import { describe, expect, it } from "vitest";
import { selectCurrentPath } from "@/core";
import {
  ACTIVITY_TYPE,
  liveChildren,
  ROOT_ID,
  SAVED_STATUS,
  type WorkspaceState,
} from "@/core/model";
import { registerCardType } from "@/core/registry";
import { registerSystemCardTools } from "@/shell-common/tools/systemCardTools";
import { build, harness, registerTestTypes } from "../core/fixtures";

registerTestTypes();

const VIEW = { mount: () => ({ update: () => undefined, unmount: () => undefined }) };

registerCardType({
  type: ACTIVITY_TYPE,
  label: "Activity",
  icon: { name: "history" },
  defaultData: () => ({}),
  isValid: (data): data is Record<string, never> => typeof data === "object" && data !== null,
  acceptsChildren: false,
  summarize: () => ({}),
  views: { thumbnail: VIEW, full: VIEW },
});

/** `state` with the caller a viewer of the whole workspace. */
function asViewer(state: WorkspaceState): WorkspaceState {
  return { ...state, sync: { ...SAVED_STATUS, access: { roles: { [ROOT_ID]: "viewer" } } } };
}

/** A registry with the system-card tools over `state`. */
function openerOf(state: WorkspaceState) {
  const { store, registry } = harness(state);
  registerSystemCardTools(registry);
  const activities = () =>
    liveChildren(store.getState().tree).filter((child) => child.type === ACTIVITY_TYPE);
  const focused = () => selectCurrentPath(store.getState()).at(-1)?.id;
  return { registry, activities, focused };
}

describe("ui.activity.open", () => {
  it("creates the activity card under the root and focuses it", async () => {
    const { registry, activities, focused } = openerOf(build(["a", ROOT_ID]));
    const result = await registry.callTool("ui.activity.open", {}, "ui");
    expect(result.isError ?? false).toBe(false);
    expect(activities()).toHaveLength(1);
    expect(focused()).toBe(activities()[0]?.id);
  });

  it("focuses the existing activity card, also for a viewer", async () => {
    const { registry, activities, focused } = openerOf(
      asViewer(build(["log", ROOT_ID, ACTIVITY_TYPE])),
    );
    const result = await registry.callTool("ui.activity.open", {}, "ui");
    expect(result.isError ?? false).toBe(false);
    expect(activities().map((card) => card.id)).toEqual(["log"]);
    expect(focused()).toBe("log");
  });

  it("is refused with the create's refusal when the caller may only view the root", async () => {
    const { registry, activities } = openerOf(asViewer(build(["a", ROOT_ID])));
    const allowed = registry.checkCall("ui.activity.open", {}, "ui");
    expect(allowed === true ? allowed : allowed.code).toBe("readOnly");
    const result = await registry.callTool("ui.activity.open", {}, "ui");
    expect(result.isError).toBe(true);
    expect(activities()).toHaveLength(0);
  });
});
