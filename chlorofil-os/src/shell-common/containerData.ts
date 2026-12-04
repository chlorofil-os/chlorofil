/**
 * The built-in container type's framework-free half (spec 02-card-types §4, decisions 154, 166):
 * its data, the empty-state wording its views share, and `containerDefinition`, the definition
 * without views that the React and the Web Components built-ins complete (decision 177).
 */
import {
  type CardLayoutOptions,
  type CardTypeDef,
  CHILD_PREVIEWS,
  type ChildPreview,
  type ChildSummary,
  DEFAULT_CARD_TYPE,
  fieldSchemaProblems,
  getCardType,
  isPlainObject,
  LAYOUT_NAMES,
  type LayoutName,
  layoutSpecProblem,
  type ObjectSchema,
  type Summary,
} from "@/core";
import { containerActions } from "./containerActions";
import { numberedTitle } from "./numberedTitle";

/**
 * `container` data (spec 02-card-types §4, decisions 154, 166): the field schemas it gives its
 * children by type (`fieldsFor`), the layout its full view shows them in (`layout`, default
 * `grid`) with its options, and how its thumbnail previews them (`preview`, default `icons`,
 * decision 189); all optional, so `{}` is a container.
 */
export type ContainerData = Readonly<{
  fieldsFor?: Readonly<Record<string, ObjectSchema>>;
  layout?: LayoutName;
  layoutOptions?: CardLayoutOptions;
  preview?: ChildPreview;
}>;

/**
 * The layout fields each layout's Settings picker reads (spec 03-views §3): lanes, a date, a start
 * and an end.
 */
export const LAYOUT_FIELDS: Readonly<
  Partial<Record<LayoutName, readonly ("by" | "date" | "start" | "end")[]>>
> = {
  board: ["by"],
  calendar: ["date"],
  timeline: ["start", "end"],
};

function isContainerData(data: unknown): data is ContainerData {
  if (!isPlainObject(data)) return false;
  const { fieldsFor, layout, layoutOptions, preview } = data;
  if (
    fieldsFor !== undefined &&
    !(
      isPlainObject(fieldsFor) &&
      Object.values(fieldsFor).every((s) => !fieldSchemaProblems(s).length)
    )
  ) {
    return false;
  }
  if (layout !== undefined && !LAYOUT_NAMES.some((name) => name === layout)) return false;
  if (preview !== undefined && !CHILD_PREVIEWS.some((name) => name === preview)) return false;
  return (
    layoutOptions === undefined ||
    layoutSpecProblem({ source: "children", layout: "grid", options: layoutOptions }) === undefined
  );
}

/**
 * Children's number facts summed key by key (spec 04-facts-query §1.2, decisions 148, 277): a
 * container passes numbers through and nothing else, from a child whose type names `rollupFacts`
 * only those; a type aggregates other values itself. A container child's facts are its own sums.
 */
export function sumFacts(children: readonly ChildSummary[]): Summary["facts"] {
  const facts: Record<string, number> = {};
  for (const { meta, summary } of children) {
    const only = getCardType(meta.type)?.rollupFacts;
    for (const [key, value] of Object.entries(summary.facts ?? {})) {
      if (typeof value !== "number" || (only && !only.includes(key))) continue;
      facts[key] = (facts[key] ?? 0) + value;
    }
  }
  return facts;
}

/**
 * The built-in `container` without its views (spec 02-card-types §4): the plain card. Holds any
 * type; its full view is the shell's layout of its children
 * (`ctx.mountLayout`, decision 154: grid by default, list, table, board, calendar or timeline,
 * chosen in its Settings view, as is its thumbnail's `preview`, decision 189) and gives its
 * children the runtime fields its data names (`fieldsFor`, decision 166). Its recommended actions
 * (DS §3.9, `containerActions`) exist only while it is empty, so the shell shows them under the
 * empty state and a populated container has no strip. A new one is named "<parent title> <k>",
 * under the root "Card <k>" (spec 02-card-types §6).
 */
export const containerDefinition: Omit<CardTypeDef<ContainerData>, "views"> = {
  type: DEFAULT_CARD_TYPE,
  label: "Card",
  icon: { name: "folder" },
  defaultData: () => ({}),
  isValid: isContainerData,
  acceptsChildren: "any",
  defaultChildType: DEFAULT_CARD_TYPE,
  fieldsFor: (data) => data.fieldsFor ?? {},
  childPreview: (data) => data.preview ?? "icons",
  suggestTitle: (ctx) => {
    const parent = ctx.ancestors.length > 1 ? ctx.ancestors.at(-1)?.title : undefined;
    return numberedTitle(ctx, DEFAULT_CARD_TYPE, parent ?? "Card");
  },
  summarize: (_data, children) => {
    const facts = sumFacts(children);
    return {
      text: `${children.length} ${children.length === 1 ? "card" : "cards"}`,
      ...(facts && Object.keys(facts).length > 0 ? { facts } : {}),
    };
  },
  recommendedActions: containerActions,
};
