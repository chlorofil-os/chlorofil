/**
 * The declarative UI card `a2ui` (spec 08-assistant §4): a surface as data (core/a2ui.ts),
 * registered only with flag `assistant.a2ui`. The assistant writes it with `workspace.card.create`,
 * `render` and `updateData`; button presses come back as `lastAction` through `userAction` (caller
 * `ui`).
 */
import {
  A2UI_CATALOGUE,
  A2UI_TYPE,
  A2UI_VERSION,
  type A2uiData,
  a2uiProblem,
  emptyA2ui,
  firstText,
  isA2uiData,
  resolveValue,
  surfaceProblem,
  writePath,
} from "@/core/a2ui";
import { cardAction, type CardTypeDef, IDEMPOTENT, type JsonValue, MUTATING } from "@/core";
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { oncePerStrings } from "./drawn";
import type { WordedViews } from "@/shell-common/wordedViews";
import { a2uiFull, a2uiThumbnail } from "./a2uiViews";

/** Refuses a result that is no valid surface. */
function checked(next: A2uiData, result: JsonValue): { data: A2uiData; result: JsonValue } {
  const problem = a2uiProblem(next);
  if (problem) throw new Error(problem);
  return { data: next, result };
}

const COMPONENT_HELP = `Catalogue (A2UI ${A2UI_VERSION}): ${A2UI_CATALOGUE.join(", ")}. Each entry is { id, component: { <Name>: props } }. Values are { literalString } | { literalNumber } | { literalBoolean } | { path: "/a/b" } (into dataModel). Text { text, usageHint?: h1–h5 | caption | body }; Row, Column, List { children: { explicitList: [ids] } }; Card { child: id }; Divider {}; Button { label, action: { name, context?: [{ key, value }] } }; CheckBox { label, value: { path } }; TextField { label, text: { path } }.`;

export const a2uiViews: WordedViews<A2uiData> = oncePerStrings((strings) => ({
  thumbnail: a2uiThumbnail(strings),
  full: a2uiFull(strings),
}));

/** `describe` gives the assistant the surface and the last button press. */
export const a2uiType: CardTypeDef<A2uiData> = {
  type: A2UI_TYPE,
  label: "Declarative UI",
  icon: { name: "layout-template" },
  defaultData: emptyA2ui,
  isValid: isA2uiData,
  acceptsChildren: false,
  summarize: (data) => {
    const text = firstText(data);
    return text ? { text: text.slice(0, 140) } : {};
  },
  describe: (data) =>
    JSON.stringify({
      version: data.version,
      components: data.components.length,
      dataModel: data.dataModel,
      ...(data.lastAction ? { lastAction: data.lastAction } : {}),
    }),
  actions: {
    render: cardAction({
      title: "Render surface",
      description:
        "Replaces the card's A2UI surface: root, components and (when given) dataModel; the components property lists the catalogue.",
      inputSchema: {
        type: "object",
        properties: {
          root: { type: "string", description: "The id of the component rendered first." },
          components: {
            type: "array",
            description: COMPONENT_HELP,
            maxItems: 200,
            items: {
              type: "object",
              properties: { id: { type: "string" }, component: { type: "object" } },
              required: ["id", "component"],
              additionalProperties: false,
            },
          },
          dataModel: { type: "object", description: "Values the components' paths read." },
        },
        required: ["root", "components"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      run: (data: A2uiData, { root, components, dataModel }) => {
        const problem = surfaceProblem(components, root);
        if (problem) throw new Error(problem);
        const next = {
          ...data,
          root,
          components,
          dataModel: dataModel ?? data.dataModel,
        } as A2uiData;
        return checked(next, { components: next.components.length });
      },
    }),
    updateData: cardAction({
      title: "Update surface data",
      description:
        'Sets one value in the surface\'s dataModel at path ("/a/b"; objects are created on the way).',
      inputSchema: {
        type: "object",
        properties: {
          path: { type: "string", maxLength: 600 },
          value: { description: "Any JSON." },
        },
        required: ["path", "value"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      run: (data: A2uiData, { path, value }) => {
        const dataModel = writePath(data.dataModel, path, value);
        if (!dataModel) throw new Error("path must look like /a/b");
        return checked({ ...data, dataModel }, null);
      },
    }),
    userAction: cardAction({
      title: "Press button",
      description: "Records a press of a Button component as the surface's lastAction.",
      inputSchema: {
        type: "object",
        properties: { componentId: { type: "string" } },
        required: ["componentId"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui"],
      run: (data: A2uiData, { componentId }) => {
        const entry = data.components.find((c) => c.id === componentId);
        if (!entry || !("Button" in entry.component)) throw new Error("No such button");
        const { action } = entry.component.Button;
        const context = Object.fromEntries(
          (action.context ?? []).map(({ key, value }) => [
            key,
            resolveValue(value, data.dataModel),
          ]),
        );
        const lastAction = { name: action.name, componentId, context };
        return checked({ ...data, lastAction }, lastAction);
      },
    }),
  },
  views: a2uiViews(DEFAULT_SHELL_STRINGS),
};
