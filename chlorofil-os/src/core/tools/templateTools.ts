/**
 * `workspace.template.use` (spec 07-commands §5, spec 02-card-types §4 `templates`): copies a
 * template, a direct child of the workspace's `templates` card, with everything inside it into a
 * card, as `workspace.card.copy` does (auto-naming, `copyData` and the copy rules apply). The
 * template is read-only input, so a scoped caller's scope covers only the destination (spec
 * 07-commands §4); the registry's scope step sees `parentId` alone, and `workspace.card.copy` keeps
 * its scope check on the source. `workspace.template.list` lists the templates for every caller
 * that may use them: it names no card, so no scope applies (plan decision 121). A template may be
 * scoped to a subtree or to parent types (decision 303): `workspace.template.setScope` stores it in
 * the templates card's data, `use` refuses elsewhere (`templateOutOfScope`), `list { parentId }`
 * keeps the ones offered there.
 */
import { readOnlyProblem } from "../access";
import { cardMeta } from "../cardInfo";
import type { CommandRegistry } from "../commandTypes";
import { type CardId, type CardNode, TEMPLATES_TYPE, type WorkspaceState } from "../model";
import { isRefusal, NOT_FOUND, type Refusal, refuse } from "../refusal";
import { describeCard } from "../registry";
import { selectNode, selectParent, selectPath, selectSummary } from "../selectors";
import { copyCard, copyProblem, CREATE_OUTPUT } from "./cardTools";
import { CARD_ID, commit, IDEMPOTENT, INDEX, MUTATING, READ_ONLY } from "./common";
import { isPlainObject, jsonEqual, type JsonValue } from "../jsonSchema";
import { editProblem } from "../rules";
import type { WorkspaceAction } from "../workspace";

/**
 * The templates card of `tree` (spec 02-card-types §4): the root's child of the `templates` type,
 * if any.
 */
export function selectTemplates(tree: CardNode): CardNode | undefined {
  return tree.children.find((c) => c.type === TEMPLATES_TYPE);
}

/**
 * Where a template is offered (spec 02-card-types §4, decision 303): inside one of the `under`
 * cards, into a parent of one of the `parentTypes`; both when both are set.
 */
export interface TemplateScope {
  readonly under?: readonly CardId[];
  readonly parentTypes?: readonly string[];
}

const isNameList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string" && v);

/** Whether `value` is a `TemplateScope` with at least one field. */
export function isTemplateScope(value: unknown): value is TemplateScope {
  if (!isPlainObject(value)) return false;
  const { under, parentTypes, ...rest } = value;
  return (
    Object.keys(rest).length === 0 &&
    (under !== undefined || parentTypes !== undefined) &&
    (under === undefined || isNameList(under)) &&
    (parentTypes === undefined || isNameList(parentTypes))
  );
}

/** Whether `value` is a templates card's `scopes`: a `TemplateScope` per template id. */
export function isTemplateScopes(value: unknown): value is Readonly<Record<CardId, TemplateScope>> {
  return isPlainObject(value) && Object.values(value).every(isTemplateScope);
}

/** The templates card's `scopes` (decision 303); `{}` when it has none. */
function scopesOf(templates: CardNode | undefined): Readonly<Record<CardId, TemplateScope>> {
  const scopes = isPlainObject(templates?.data) ? templates.data["scopes"] : undefined;
  return isTemplateScopes(scopes) ? scopes : {};
}

/** The scope of template `id` (decision 303), if it has one. */
export function selectTemplateScope(tree: CardNode, id: CardId): TemplateScope | undefined {
  const scopes = scopesOf(selectTemplates(tree));
  return Object.hasOwn(scopes, id) ? scopes[id] : undefined;
}

/**
 * Whether template `id` is offered under `parentId` (spec 02-card-types §4, decision 303), or
 * `templateOutOfScope`.
 */
export function templateScopeProblem(tree: CardNode, id: CardId, parentId: CardId): true | Refusal {
  const scope = selectTemplateScope(tree, id);
  if (!scope) return true;
  const path = selectPath(tree, parentId);
  const parent = path.at(-1);
  const inside = !scope.under || path.some((node) => scope.under?.includes(node.id));
  const typed = !scope.parentTypes || (!!parent && scope.parentTypes.includes(parent.type));
  return inside && typed
    ? true
    : refuse("templateOutOfScope", "This template is not offered here", { cardId: id });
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
  const scope = selectTemplateScope(tree, node.id);
  return {
    meta: cardMeta(tree, node),
    summary: selectSummary(tree, node.id),
    describe: describeCard(node),
    ...(scope ? { scope: scope as unknown as JsonValue } : {}),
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
        "The templates (the cards directly inside the Templates card) with their meta, summary, describe() text and scope; depth 2 adds the cards inside each one; parentId keeps those offered there. Templates lie outside every scope as read-only input: copy one with workspace.template.use. Empty when the workspace has no Templates card.",
      inputSchema: {
        type: "object",
        properties: {
          depth: { type: "integer", minimum: 1, maximum: 2, default: 1 },
          parentId: CARD_ID,
        },
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "external"],
      sync: true,
      handler: ({ depth = 1, parentId }, { state }) => ({
        templates: (selectTemplates(state.tree)?.children ?? [])
          .filter(
            (node) =>
              parentId === undefined ||
              templateScopeProblem(state.tree, node.id, parentId) === true,
          )
          .map((node) => listedTemplate(state.tree, node, depth)),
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
        const scoped = templateScopeProblem(env.state.tree, templateId, parentId);
        if (scoped !== true) return scoped;
        const locked = destinationLocked(env.state, templateId, parentId);
        return locked === true ? copyProblem(env, templateId, parentId) : locked;
      },
      handler: ({ templateId, parentId, index }, env) =>
        copyCard(env, { cardId: templateId, newParentId: parentId, index }),
      _meta: { "chlorofil/operationId": "createCard" },
    }),

    registry.register({
      name: "workspace.template.setScope",
      title: "Set template scope",
      description:
        "Offers a template only inside the under cards and/or only into parents of the parentTypes; with neither, it is offered everywhere again. Stored in the Templates card's data.",
      inputSchema: {
        type: "object",
        properties: {
          templateId: CARD_ID,
          under: { type: "array", items: CARD_ID, minItems: 1, maxItems: 100 },
          parentTypes: {
            type: "array",
            items: { type: "string", minLength: 1, maxLength: 40 },
            minItems: 1,
            maxItems: 100,
          },
        },
        required: ["templateId"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ templateId }, { state }) => {
        const template = templateOrReason(state.tree, templateId);
        if (isRefusal(template)) return template;
        const templates = selectTemplates(state.tree);
        return templates ? editProblem(state.tree, templates.id) : NOT_FOUND;
      },
      /** Idempotent: the scope it already has changes nothing. */
      handler: ({ templateId, under, parentTypes }, env) => {
        const templates = selectTemplates(env.state.tree);
        if (!templates || !isPlainObject(templates.data)) return null;
        const others = Object.entries(scopesOf(templates)).filter(([id]) => id !== templateId);
        const scope = { ...(under ? { under } : {}), ...(parentTypes ? { parentTypes } : {}) };
        const scopes = Object.fromEntries(
          isTemplateScope(scope) ? [...others, [templateId, scope]] : others,
        );
        const rest = Object.entries(templates.data).filter(([key]) => key !== "scopes");
        const data = Object.fromEntries(
          Object.keys(scopes).length > 0 ? [...rest, ["scopes", scopes]] : rest,
        );
        if (!jsonEqual(templates.data, data)) {
          const set: WorkspaceAction = {
            type: "setData",
            id: templates.id,
            data,
            stamp: env.stamp(),
          };
          commit(env, set, "The template scope could not be set");
        }
        return null;
      },
      _meta: { "chlorofil/action": "setData", "chlorofil/operationId": "patchCard" },
    }),
  ];
}
