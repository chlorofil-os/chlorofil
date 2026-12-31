/**
 * Export and import tools (spec 06-persistence-sync §3). The exports return files, which the shell
 * downloads for a `ui` call; they and the import need the shell (the persistence loop, a file
 * picker), so the shell registers them.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { isPlainObject } from "@/core/jsonSchema";
import { type CardNode, DEFAULT_CARD_TYPE, type WorkspaceState } from "@/core/model";
import { getCardType } from "@/core/registry";
import { ToolError } from "@/core/toolResults";
import {
  cardCount,
  exportFile,
  exportFileName,
  importedUi,
  type ImportResult,
  parseExportFile,
} from "@/core/exportImport";
import { htmlAppProblem } from "@/core/flags";
import { invalidImport, refuse } from "@/core/refusal";
import { commit, DESTRUCTIVE, NO_ARGS, READ_ONLY } from "@/core/tools/common";
import { workspaceMarkdown } from "./markdown";

interface TransferToolHooks {
  /** Starts the shell's import (file picker, checks, confirmation); false when it has none. */
  readonly openImport: () => boolean;
  /** Writes pending saves now, before an export and before an import. */
  readonly flush: () => void;
  /** Right after: the audit log of the replaced workspace is voided (no undo across an import). */
  readonly replaced: () => void;
  /**
   * With more than one workspace: imports the tree as a new workspace and opens it, `into: "new"`,
   * the default then.
   */
  readonly importAsNew?: (tree: CardNode) => Promise<void>;
  /** The types a new workspace's root may have; absent: the open workspace's. */
  readonly rootTypes?: readonly string[];
  /** The mount option `transfer` (decision 325): false refuses that half to every caller. */
  readonly transfer?: { readonly import: boolean; readonly export: boolean };
}

const EXPORT_OFF = refuse("refused", "This app does not offer export");
const IMPORT_OFF = refuse("refused", "This app does not offer import");

/**
 * An import file checked against `rootTypes`, the types its root may have: with another, the
 * refusal names the first.
 */
export function parseImport(file: unknown, rootTypes: readonly string[]): ImportResult {
  const tree = isPlainObject(file) ? file["tree"] : undefined;
  const type = isPlainObject(tree) ? tree["type"] : undefined;
  const expected = rootTypes.find((allowed) => allowed === type) ?? rootTypes[0];
  return parseExportFile(file, expected ?? DEFAULT_CARD_TYPE);
}

/**
 * Any JSON value: the shape is `canCall`'s check (`parseExportFile`), so a file that is not an
 * object is refused as `invalidImport` like any other invalid export, not as invalid arguments.
 */
const EXPORT_FILE = {
  description:
    "A workspace export: { format: \"chlorofil.workspace\", exportedAt, tree }. Its root must be of the current root's type, or as a new workspace of one of the app's root types.",
} as const;

/**
 * `node` with every assistant card's data reset to its type's default, as `workspace.card.create`
 * does for a caller other than `ui`: a planted conversation would reach the model as the user's own
 * turns (spec 08-assistant §6).
 */
function withoutConversations(node: CardNode): CardNode {
  const def = getCardType(node.type);
  return {
    ...node,
    ...(def?.assistant ? { data: def.defaultData() } : {}),
    children: node.children.map(withoutConversations),
  };
}

/**
 * Registers the export and import tools; returns their unregister function. Import replaces the
 * whole workspace (no merge) with fresh UI state, or with `importAsNew` adds it as a new one, which
 * `workspace.directory.create`, where registered, must accept for the caller (decision 324); a `ui`
 * caller without `file` opens the shell's import instead.
 */
export function registerTransferTools(
  registry: CommandRegistry,
  { openImport, flush, replaced, importAsNew, rootTypes, transfer }: TransferToolHooks,
): () => void {
  const rootTypesFor = (into: "new" | "current" | undefined, state: WorkspaceState) =>
    importAsNew && into !== "current" && rootTypes ? rootTypes : [state.tree.type];
  const exports = () => (transfer?.export === false ? EXPORT_OFF : true);
  const offs = [
    registry.register({
      name: "workspace.export",
      title: "Export workspace",
      description:
        "The whole workspace (every card, no UI state) as a chlorofil-workspace-YYYY-MM-DD.json file; from the UI also downloads it.",
      inputSchema: NO_ARGS,
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      canCall: exports,
      handler: (_args, { state, now: clock }) => {
        flush();
        const now = clock();
        const name = exportFileName(now, importAsNew ? state.tree.title : undefined);
        const text = JSON.stringify(exportFile(state.tree, now), null, 2);
        return { file: { name, mime: "application/json", text } };
      },
      _meta: { "chlorofil/operationId": "exportWorkspace" },
    }),

    registry.register({
      name: "workspace.export.markdown",
      title: "Export as Markdown",
      description:
        "The whole workspace as one Markdown outline (each card a heading at its depth, then its text; link cards as links; no trash, no templates), a chlorofil-workspace-YYYY-MM-DD.md file; from the UI also downloads it.",
      inputSchema: NO_ARGS,
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant"],
      canCall: exports,
      handler: (_args, { state, now }) => {
        const name = exportFileName(now(), importAsNew ? state.tree.title : undefined).replace(
          /\.json$/,
          ".md",
        );
        return { file: { name, mime: "text/markdown", text: workspaceMarkdown(state.tree) } };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "workspace.import",
      title: "Import workspace",
      description: importAsNew
        ? 'Imports an exported workspace (file): into "new" (default) adds it as a new workspace and opens it; into "current" replaces the open workspace (no merge, undo history cleared). From the UI without file, opens the file picker.'
        : "Replaces the whole workspace with an exported one (file); it does not merge. Undo history is cleared. From the UI without file, opens the file picker.",
      inputSchema: {
        type: "object",
        properties: {
          file: EXPORT_FILE,
          into: { type: "string", enum: ["new", "current"] },
        },
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant"],
      /**
       * An imported tree is gated like a created card (`assistant.htmlApps`, spec 08-assistant §4),
       * and one as a new workspace like a new workspace.
       */
      canCall: ({ file, into }, env) => {
        if (transfer?.import === false) return IMPORT_OFF;
        if (file === undefined) {
          const reason = "Invalid arguments: file is required";
          return env.caller === "ui"
            ? true
            : refuse("invalidArguments", reason, { details: reason });
        }
        const parsed = parseImport(file, rootTypesFor(into, env.state));
        if (!parsed.ok) return invalidImport(parsed.error);
        if (importAsNew && into !== "current") {
          const args = { rootType: parsed.tree.type };
          const creates = registry.checkCall("workspace.directory.create", args, env.caller);
          if (creates !== true && creates.code !== "unknownTool") return creates;
        }
        return htmlAppProblem(env, "workspace.import", parsed.tree);
      },
      handler: async ({ file, into }, env) => {
        if (file === undefined) {
          if (!openImport()) throw new ToolError(refuse("refused", "Import is not available"));
          return null;
        }
        const parsed = parseImport(file, rootTypesFor(into, env.state));
        if (!parsed.ok) {
          throw new ToolError(invalidImport(parsed.error));
        }
        flush();
        const tree = env.caller === "ui" ? parsed.tree : withoutConversations(parsed.tree);
        if (importAsNew && into !== "current") {
          await importAsNew(tree);
          return { cards: cardCount(tree), into: "new" };
        }
        const imported = { tree, ui: importedUi(env.state.ui) };
        commit(
          env,
          { type: "replaceWorkspace", state: imported },
          "The workspace was not replaced",
        );
        replaced();
        return importAsNew
          ? { cards: cardCount(tree), into: "current" }
          : { cards: cardCount(tree) };
      },
      _meta: { "chlorofil/action": "replaceWorkspace", "chlorofil/operationId": "importWorkspace" },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
