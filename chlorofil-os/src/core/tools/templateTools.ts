/**
 * `workspace.template.use` (spec 07-commands §5, spec 02-card-types §4 `templates`): copies a
 * template, a direct child of the workspace's `templates` card, with everything inside it into a
 * card, as `workspace.card.copy` does (auto-naming, `copyData` and the copy rules apply). The
 * template is read-only input, so a scoped caller's scope covers only the destination (spec
 * 07-commands §4); the registry's scope step sees `parentId` alone, and `workspace.card.copy` keeps
 * its scope check on the source. `workspace.template.list` lists the templates for every caller
 * that may use them: it names no card, so no scope applies (plan decision 121).
 */
import { readOnlyProblem } from "../access";
import { cardMeta } from "../cardInfo";
import type { CommandRegistry } from "../commandTypes";
import { type CardId, type CardNode, TEMPLATES_TYPE, type WorkspaceState } from "../model";
import { isRefusal, NOT_FOUND, type Refusal, refuse } from "../refusal";
import { describeCard } from "../registry";
import { selectNode, selectParent, selectSummary } from "../selectors";
import { copyCard, copyProblem, CREATE_OUTPUT } from "./cardTools";
import { CARD_ID, INDEX, MUTATING, READ_ONLY } from "./common";

/**
 * The templates card of `tree` (spec 02-card-types §4): the root's child of the `templates` type,
 * if any.
 */
export function selectTemplates(tree: CardNode): CardNode | undefined {
  return tree.children.find((c) => c.type === TEMPLATES_TYPE);
}

/** The template `id` (a direct child of the templates card), or `notATemplate`. */
function templateOrReason(tree: CardNode, id: CardId): CardNode | Refusal {
  const node = selectNode(tree, id);
  if (!node) return NOT_FOUND;
  return selectParent(tree, id)?.type === TEMPLATES_TYPE
    ? node
    : refuse("notATemplate", "This card is not a template", { cardId: id });
}

/** A template as `workspace.template.list` lists it, with the cards inside it at depth 2. */
function listedTemplate(tree: CardNode, node: CardNode, depth: number) {
  return {
    meta: cardMeta(tree, node),
    summary: selectSummary(tree, node.id),
    describe: describeCard(node),
    ...(depth > 1
      ? {
          children: node.children.map((c) => ({
            meta: cardMeta(tree, c),
            summary: selectSummary(tree, c.id),
          })),
        }
      : {}),
  };
}

/**
 * A viewer-role destination (spec 06-persistence-sync §9.3), as `workspace.card.copy`'s registry
 * step reports it.
 */
function destinationLocked(state: WorkspaceState, templateId: CardId, parentId: CardId) {
  return readOnlyProblem(state, "copy", { cardId: templateId, newParentId: parentId });
}

/** Registers the tools; returns their unregister functions. */
export function registerTemplateTools(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "workspace.template.list",
      title: "List templates",
      description:
        "The templates (the cards directly inside the Templates card) with their meta, summary and describe() text; depth 2 adds the cards inside each one. Templates lie outside every scope as read-only input: copy one with workspace.template.use. Empty when the workspace has no Templates card.",
      inputSchema: {
        type: "object",
        properties: { depth: { type: "integer", minimum: 1, maximum: 2, default: 1 } },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      handler: ({ depth = 1 }, { state }) => ({
        templates: (selectTemplates(state.tree)?.children ?? []).map((node) =>
          listedTemplate(state.tree, node, depth),
        ),
      }),
      _meta: { "chlorofil/operationId": "getCard" },
    }),

    registry.register({
      name: "workspace.template.use",
      title: "New from template",
      description:
        "Creates a copy of a template (a card directly inside the Templates card) and everything inside it under parentId, at index (last if omitted), as workspace.card.copy does. Returns the new card's id and number.",
      inputSchema: {
        type: "object",
        properties: { templateId: CARD_ID, parentId: CARD_ID, index: INDEX },
        required: ["templateId", "parentId"],
        additionalProperties: false,
      },
      outputSchema: CREATE_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      canCall: ({ templateId, parentId }, env) => {
        const template = templateOrReason(env.state.tree, templateId);
        if (isRefusal(template)) return template;
        if (!selectNode(env.state.tree, parentId)) return NOT_FOUND;
        const locked = destinationLocked(env.state, templateId, parentId);
        return locked === true ? copyProblem(env, templateId, parentId) : locked;
      },
      handler: ({ templateId, parentId, index }, env) =>
        copyCard(env, { cardId: templateId, newParentId: parentId, index }),
      _meta: { "chlorofil/operationId": "createCard" },
    }),
  ];
}
