/**
 * The workspace menu's "Templates" entry (spec 02-card-types §4 `templates`). The tool
 * `workspace.template.use` is core's (`core/tools/templateTools.ts`, registered with the
 * `workspace.*` tools).
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { type CardNode, TEMPLATES_TYPE } from "@/core/model";
import { CREATE_OUTPUT } from "@/core/tools/cardTools";
import { selectTemplates } from "@/core/tools/templateTools";
import { conforms } from "@/core/jsonSchema";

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
