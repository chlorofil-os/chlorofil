/**
 * The built-in `templates` type (spec 02-card-types §4): one card under the root whose direct
 * children are templates, copied on use (`workspace.template.use`). It moves only among the root's
 * children and is not copied. Its summary carries no facts, so templates leave every rollup. Its
 * data may scope templates (`scopes`).
 */
import { type CardTypeDef, isPlainObject, isTemplateScopes, TEMPLATES_TYPE } from "@/core";
import { containerType } from "./types";
import type { ContainerData } from "@/shell-common/containerData";

export const templatesType: CardTypeDef<ContainerData> = {
  type: TEMPLATES_TYPE,
  label: "Templates",
  icon: { name: "layout-template" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is ContainerData =>
    isPlainObject(data) && (!("scopes" in data) || isTemplateScopes(data["scopes"])),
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
