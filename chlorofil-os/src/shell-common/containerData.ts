/**
 * The built-in container type's framework-free half (spec 02-card-types §4): its data, and the definition without
 * views that each shell's built-ins complete.
 */
import {
  type CardLayoutOptions,
  type CardTypeDef,
  CHILD_PREVIEWS,
  type ChildPreview,
  DEFAULT_CARD_TYPE,
  fieldSchemaProblems,
  isPlainObject,
  LAYOUT_NAMES,
  type LayoutName,
  layoutSpecProblem,
  type ObjectSchema,
  rollUpFacts,
} from "@/core";
import { containerActions } from "./containerActions";
import { numberedTitle } from "./numberedTitle";

/**
 * `container` data: the field schemas it gives its children by type (`fieldsFor`), its full view's layout (default
 * `grid`) with its options, and how its thumbnail previews its children (default `icons`); all optional, so `{}` is a
 * container.
 */
export type ContainerData = Readonly<{
  fieldsFor?: Readonly<Record<string, ObjectSchema>>;
  layout?: LayoutName;
  layoutOptions?: CardLayoutOptions;
  preview?: ChildPreview;
}>;

/** The layout fields each layout's Settings picker reads. */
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
 * Children's facts rolled up key by key (spec 04-facts-query §1.2): summed by default, by `min` / `max` where a type's
 * `rollupFacts` says so.
 */
export const sumFacts = rollUpFacts;

/**
 * The built-in `container` without its views: the plain card. It holds any type. Its recommended actions exist only
 * while it is empty, so a populated container has no strip. A new one is named "<parent title> <k>", under the root
 * "Card <k>" (spec 02-card-types §6).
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
