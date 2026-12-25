/**
 * The system cards' open tools (spec 05-shell §5.2, §6.2; decisions 187, 204): `ui.activity.open`
 * (the workspace menu's "Activity") and `ui.shortcuts.open` (its "Keyboard shortcuts", `?`,
 * Ctrl/Cmd+/) and `ui.debug.open` (its "Debug", decision 216) focus the singleton card of their
 * type, creating it under the root first when the workspace has none.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { conforms } from "@/core/jsonSchema";
import {
  ACTIVITY_TYPE,
  APPROVALS_TYPE,
  type CardNode,
  DEBUG_TYPE,
  liveChildren,
  SHORTCUTS_TYPE,
} from "@/core/model";
import { type Refusal, refuse, resultOutcome } from "@/core/refusal";
import { getCardType } from "@/core/registry";
import { ToolError } from "@/core/toolResults";
import { CREATE_OUTPUT } from "@/core/tools/cardTools";

/** The first live card of `type` in `node`'s subtree in tree order, bins left out. */
export function findLiveOfType(node: CardNode, type: string): CardNode | undefined {
  if (node.type === type) return node;
  for (const child of liveChildren(node)) {
    const found = findLiveOfType(child, type);
    if (found) return found;
  }
  return undefined;
}

/**
 * Focuses the card of `type`, creating it under the root first when there is none (caller `ui`).
 * Both are synchronous calls of their own, audited as such. Returns true, or the refusal of the
 * call that failed.
 */
export function openSystemCard(
  registry: CommandRegistry,
  tree: CardNode,
  type: string,
): true | Refusal {
  let id = findLiveOfType(tree, type)?.id;
  if (id === undefined) {
    const made = registry.callToolSync("workspace.card.create", { parentId: tree.id, type }, "ui");
    const outcome = resultOutcome(made);
    if (outcome !== true) return outcome;
    if (!conforms(CREATE_OUTPUT, made.structuredContent)) {
      return refuse("failed", "No card id returned");
    }
    id = made.structuredContent.id;
  }
  return resultOutcome(registry.callToolSync("workspace.nav.focus", { cardId: id }, "ui"));
}

/**
 * Registers `name`: a client-only `ui` tool that runs `openSystemCard` for `type`. Refused
 * `unknownType` while no card type `type` is registered, and with the create's refusal while the
 * workspace has no card of `type` and the caller may not create one under the root; a failed
 * create or focus is the call's error.
 */
function systemCardTool(
  registry: CommandRegistry,
  name: string,
  type: string,
  title: string,
  description: string,
): () => void {
  return registry.register({
    name,
    title,
    description,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    exposedTo: ["ui"],
    sync: true,
    canCall: (_args, { state }) => {
      if (!getCardType(type)) return refuse("unknownType", `Unknown card type ${type}`, { type });
      if (findLiveOfType(state.tree, type)) return true;
      return registry.checkCall("workspace.card.create", { parentId: state.tree.id, type }, "ui");
    },
    handler: (_args, { state }) => {
      const outcome = openSystemCard(registry, state.tree, type);
      if (outcome !== true) throw new ToolError(outcome);
      return null;
    },
    _meta: { "chlorofil/clientOnly": true },
  });
}

/**
 * Registers `ui.activity.open`, `ui.shortcuts.open`, `ui.approvals.open` and `ui.debug.open`;
 * returns their unregister functions.
 */
export function registerSystemCardTools(registry: CommandRegistry): (() => void)[] {
  return [
    systemCardTool(
      registry,
      "ui.activity.open",
      ACTIVITY_TYPE,
      "Activity",
      "Opens the Activity card (the list of recent changes), creating it under the root first when there is none.",
    ),
    systemCardTool(
      registry,
      "ui.shortcuts.open",
      SHORTCUTS_TYPE,
      "Keyboard shortcuts",
      "Opens the Keyboard shortcuts card (the list of keyboard shortcuts), creating it under the root first when there is none.",
    ),
    systemCardTool(
      registry,
      "ui.approvals.open",
      APPROVALS_TYPE,
      "Tool approvals",
      "Opens the Tool approvals card (pre-approved tool calls on this device), creating it under the root first when there is none.",
    ),
    systemCardTool(
      registry,
      "ui.debug.open",
      DEBUG_TYPE,
      "Debug",
      "Opens the Debug card (this device's debug-mode switches), creating it under the root first when there is none.",
    ),
  ];
}
