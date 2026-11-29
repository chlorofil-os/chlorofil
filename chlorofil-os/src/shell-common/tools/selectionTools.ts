/**
 * Selection tools (spec 07-commands §5.3, 03-views §3.3, decision 157): the shell's multi-selection
 * of sibling cards in the panel tree or a layout, kept in `ui.selection` (not persisted). Bulk
 * actions take it as `cardIds`.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { CardId, WorkspaceState } from "@/core/model";
import { NOT_FOUND, type Refusal, refuse } from "@/core/refusal";
import { binnedProblem } from "@/core/rules";
import { selectNode, selectParent } from "@/core/selectors";
import { CARD_IDS, IDEMPOTENT, NO_ARGS } from "@/core/tools/common";

/**
 * How `ui.selection.set` combines `cardIds` with the selection: replace it, add to it, toggle each.
 */
export type SelectionMode = "replace" | "add" | "toggle";

/** The selection `mode` makes of `current` and `ids` (each once, in order). */
export function nextSelection(
  current: readonly CardId[],
  ids: readonly CardId[],
  mode: SelectionMode,
): CardId[] {
  if (mode === "replace") return [...new Set(ids)];
  if (mode === "add") return [...new Set([...current, ...ids])];
  const toggled = new Set(ids);
  return [
    ...current.filter((id) => !toggled.has(id)),
    ...ids.filter((id) => !current.includes(id)),
  ];
}

/** Why `ids` cannot be the selection (spec 03-views §3.3: live siblings of one parent), or true. */
function selectionProblem(state: WorkspaceState, ids: readonly CardId[]): true | Refusal {
  const parents = new Set<CardId | undefined>();
  for (const id of ids) {
    if (!selectNode(state.tree, id)) return NOT_FOUND;
    const binned = binnedProblem(state.tree, id);
    if (binned) return binned;
    parents.add(selectParent(state.tree, id)?.id);
  }
  if (parents.size <= 1 && !parents.has(undefined)) return true;
  const details = "the selected cards must be siblings";
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details });
}

/** Registers the tools; returns their unregister functions. */
export function registerSelectionTools(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "ui.selection.set",
      title: "Select cards",
      description:
        "Sets the multi-selection of sibling cards (bulk actions take it): replace it with cardIds (default), add them, or toggle each.",
      inputSchema: {
        type: "object",
        properties: { cardIds: CARD_IDS, mode: { enum: ["replace", "add", "toggle"] } },
        required: ["cardIds"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ cardIds, mode = "replace" }, { state }) =>
        selectionProblem(state, nextSelection(state.ui.selection ?? [], cardIds, mode)),
      handler: ({ cardIds, mode = "replace" }, env) => {
        const ids = nextSelection(env.state.ui.selection ?? [], cardIds, mode);
        env.dispatch({ type: "select", ids });
        return { cardIds: ids };
      },
      _meta: { "chlorofil/action": "select", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.selection.clear",
      title: "Clear selection",
      description: "Clears the multi-selection.",
      inputSchema: NO_ARGS,
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: (_args, { state }) =>
        (state.ui.selection?.length ?? 0) > 0 ? true : refuse("refused", "Nothing is selected"),
      handler: (_args, env) => {
        env.dispatch({ type: "select", ids: [] });
        return null;
      },
      _meta: { "chlorofil/action": "select", "chlorofil/clientOnly": true },
    }),
  ];
}
