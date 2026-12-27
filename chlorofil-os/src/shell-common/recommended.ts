/**
 * Recommended actions (DS §3.9, spec 04-facts-query §6, 05-shell §4.2) as every shell renders them
 * above or under a full view: which actions a card shows, where (centred under an empty card, else
 * a dismissable strip), and running one. Framework-free.
 */
import {
  type CommandRegistry,
  dataValid,
  type FullContext,
  getCardType,
  isRefusal,
  messageOf,
  type RecommendedAction,
} from "@/core";
import { ADDING_TOOLS, markControlAdd, takeControlAdd } from "./reveal";
import { refusalText, resultText, type ShellStrings } from "./strings";
import { wordedActionsOf } from "./wordedViews";

/**
 * The card type's recommended actions for `ctx` (DS §3.9), worded by `strings` when the type
 * registered worded actions (`registerWordedActions`), at most 3; none when it has none, opts
 * out (`display.recommendedActions: false`), its data is invalid (the type never gets data it
 * rejects), the card takes no new cards (`canAddChildren` off, the permanent `childrenClosed`,
 * spec 05-shell §4.2) or they throw.
 */
export function recommendedOf(
  ctx: FullContext,
  strings: ShellStrings,
): readonly RecommendedAction[] {
  const def = getCardType(ctx.meta.type);
  if (!def?.recommendedActions || def.display?.recommendedActions === false) return [];
  if (!dataValid(def, ctx.data) || !ctx.meta.capabilities.canAddChildren) return [];
  try {
    const worded = wordedActionsOf(def, strings);
    return (worded ? worded(ctx) : def.recommendedActions(ctx)).slice(0, 3);
  } catch (error) {
    console.error(error);
    return [];
  }
}

/**
 * Where `actions` show (DS §3.9): `empty` (centred under the view) when the card has no children
 * but may hold some, else `strip` (above the view, dismissable); `null` when there are none.
 */
export function recommendedPlacement(
  ctx: FullContext,
  actions: readonly RecommendedAction[],
): "empty" | "strip" | null {
  if (actions.length === 0) return null;
  const empty = ctx.meta.childCount === 0 && getCardType(ctx.meta.type)?.acceptsChildren !== false;
  return empty ? "empty" : "strip";
}

/** The intent of the `index`th action: its own, else `primary` for the first. */
export function recommendedIntent(
  action: RecommendedAction,
  index: number,
): "primary" | "secondary" {
  return action.intent ?? (index === 0 ? "primary" : "secondary");
}

/**
 * Runs `action`: its `tool` call with caller `ui`, or its `onClick` with `ctx`. The first card
 * either adds (an adding tool, or `ctx.addChild` while `onClick` runs) is revealed with its title
 * editing like Plus's (spec 05-shell §4.2, decision 271). Resolves to the refusal in the app's
 * words (`strings.refusals`), the thrown error's message, or "".
 */
export async function runRecommended(
  registry: CommandRegistry,
  strings: ShellStrings,
  ctx: FullContext,
  action: RecommendedAction,
): Promise<string> {
  const request = action.tool;
  if (request) {
    if (ADDING_TOOLS.has(request.name)) markControlAdd(registry);
    try {
      const result = await registry.callTool(request.name, request.args, "ui");
      return result.isError ? (resultText(strings, result) ?? "") : "";
    } finally {
      takeControlAdd(registry);
    }
  }
  markControlAdd(registry);
  try {
    const refused = action.onClick(ctx);
    return isRefusal(refused) ? refusalText(strings, refused) : "";
  } catch (error) {
    return messageOf(error);
  } finally {
    takeControlAdd(registry);
  }
}
