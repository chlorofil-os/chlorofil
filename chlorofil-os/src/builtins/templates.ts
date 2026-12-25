/**
 * The built-in `templates` type (spec 02-card-types §4): one card under the root whose direct
 * children are templates, copied on use (`workspace.template.use`, "New from template ▸" in Plus
 * and the palette). The workspace menu's "Templates" creates it once; Plus never offers it. It
 * moves only among the root's children and is not copied. Its summary carries no facts, so
 * templates leave every rollup; search, the switcher and the Markdown export skip its subtree.
 * Its data may scope templates to a subtree or to parent types (`scopes`, decision 303).
 */
import { type CardTypeDef, isTemplateScopes, TEMPLATES_TYPE } from "@/core";
import { containerType } from "./types";
import type { ContainerData } from "@/shell-common/containerData";

export const templatesType: CardTypeDef<ContainerData> = {
  type: TEMPLATES_TYPE,
  label: "Templates",
  icon: { name: "layout-template" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is ContainerData =>
    typeof data === "object" &&
    data !== null &&
    !Array.isArray(data) &&
    (!("scopes" in data) || isTemplateScopes(data.scopes)),
  acceptsChildren: "any",
  defaultChildType: "container",
  singleton: true,
  defaultCapabilities: { canMoveOut: false, canCopy: false },
  suggestTitle: () => "Templates",
  summarize: (_data, children) => ({
    text: children.length === 1 ? "1 template" : `${children.length} templates`,
  }),
  views: containerType.views,
};
