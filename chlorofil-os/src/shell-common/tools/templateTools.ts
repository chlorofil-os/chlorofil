/**
 * The workspace menu's "Templates" entry (spec 02-card-types §4 `templates`). The tool
 * `workspace.template.use` is core's (`core/tools/templateTools.ts`, registered with the
 * `workspace.*` tools).
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { type CardNode, TEMPLATES_TYPE } from "@/core/model";
import { CREATE_OUTPUT } from "@/core/tools/cardTools";
import { selectTemplates } from "@/core/tools/templateTools";
import { conforms, type JsonObject } from "@/core/jsonSchema";

/**
 * The first `ui` call of `openTemplates` in `tree`, whose refusal disables the menu's entry:
 * focusing the templates card, or creating it.
 */
export function templatesCall(tree: CardNode): {
  readonly tool: string;
  readonly args: JsonObject;
} {
  const id = selectTemplates(tree)?.id;
  return id === undefined
    ? { tool: "workspace.card.create", args: { parentId: tree.id, type: TEMPLATES_TYPE } }
    : { tool: "workspace.nav.focus", args: { cardId: id } };
}

/**
 * The workspace menu's "Templates" (spec 02-card-types §4): focuses the templates card, creating it
 * under the root first when there is none (caller `ui`). Resolves to the refusal text of a failed
 * call, or undefined.
 */
export async function openTemplates(
  registry: CommandRegistry,
  tree: CardNode,
): Promise<string | undefined> {
  let id = selectTemplates(tree)?.id;
  if (id === undefined) {
    const made = await registry.callTool(
      "workspace.card.create",
      { parentId: tree.id, type: TEMPLATES_TYPE },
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
