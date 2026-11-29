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
import { refuse } from "@/core/refusal";
import { getCardType } from "@/core/registry";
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
 * Resolves to the refusal text of a failed call, or undefined.
 */
export async function openSystemCard(
  registry: CommandRegistry,
  tree: CardNode,
  type: string,
): Promise<string | undefined> {
  let id = findLiveOfType(tree, type)?.id;
  if (id === undefined) {
    const made = await registry.callTool(
      "workspace.card.create",
      { parentId: tree.id, type },
      "ui",
    );
    if (made.isError || !conforms(CREATE_OUTPUT, made.structuredContent)) {
      return made.content[0]?.text;
    }
    id = made.structuredContent.id;
  }
  const focused = await registry.callTool("workspace.nav.focus", { cardId: id }, "ui");
  return focused.isError ? focused.content[0]?.text : undefined;
}

/**
 * Registers `name`: a client-only `ui` tool that starts `openSystemCard` for `type` and returns at
 * once (the create and the focus are their own calls, audited as such). Refused `unknownType`
 * while no card type `type` is registered.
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
    canCall: () =>
      getCardType(type) ? true : refuse("unknownType", `Unknown card type ${type}`, { type }),
    handler: (_args, { state }) => {
      void openSystemCard(registry, state.tree, type);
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
