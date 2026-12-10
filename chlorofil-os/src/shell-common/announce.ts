/**
 * The polite live region's wording (spec 05-shell §6.1) that every shell announces the same way: a
 * finished registry call (trash tools, copies, moves, pins, a refused `ui` sibling step or move),
 * an undo, a focus change ("Opened …") and the purge at boot. Framework-free: a shell subscribes to
 * `onToolCalled` and the store and puts the text in its own live region.
 */
import {
  type CardId,
  type CardNode,
  conforms,
  CREATE_OUTPUT,
  DELETE_OUTPUT,
  DELETED_OUTPUT,
  HISTORY_RESTORE_OUTPUT,
  MOVE_OUTPUT,
  selectDescendantCount,
  selectNode,
  selectPath,
  selectTrash,
  type ToolCall,
  type ToolCalledDetail,
  type ToolDescriptor,
  type ToolResult,
  REDO_OUTPUT,
  UNDO_OUTPUT,
  isPlainObject,
  type JsonValue,
} from "@/core";
import { counted, fill, resultText, type ShellStrings } from "./strings";
import { PIN_OUTPUT } from "./tools/pinTools";

/** Live-region wording of the pin tools (spec 05-shell §6.1), by tool. */
const PIN_TEXT: Readonly<Record<string, "pinned" | "unpinned">> = {
  "ui.pins.add": "pinned",
  "ui.pins.remove": "unpinned",
};

/** Arguments that name a card (`cardId`). */
const CARD_ARG = {
  type: "object",
  properties: { cardId: { type: "string" } },
  required: ["cardId"],
} as const;

/** A result that names a card (`id`). */
const CARD_RESULT = {
  type: "object",
  properties: { id: { type: "string" } },
  required: ["id"],
} as const;

/** The new card's id from `workspace.card.create`'s or `workspace.card.copy`'s result. */
export function createdId(content: unknown): CardId | undefined {
  return conforms(CREATE_OUTPUT, content) ? content.id : undefined;
}

/** "Moved <title> to <parent>" (spec 05-shell §6.1) for a `workspace.card.move` result. */
function movedText(tree: CardNode, strings: ShellStrings, result: ToolResult): string {
  const content = result.structuredContent;
  if (!conforms(MOVE_OUTPUT, content)) return "";
  const node = selectNode(tree, content.id);
  const parent = selectNode(tree, content.parentId);
  return node && parent ? fill(strings.moved, { title: node.title, parent: parent.title }) : "";
}

/**
 * The live-region text of a successful bin tool (spec 05-shell §4.6, §4.7): "Moved … to the trash",
 * "Archived …", "Restored … to …", a delete (permanent while a trash is left, since only its items
 * can then be deleted; else the no-trash delete or the trash itself), "Emptied the trash", and a
 * purge that removed anything; undefined for any other call.
 */
function trashText(tree: CardNode, strings: ShellStrings, tool: string, result: ToolResult) {
  const content = result.structuredContent;
  if (tool === "workspace.trash.empty") return strings.emptied;
  if (tool === "workspace.trash.purge") {
    if (!conforms(DELETED_OUTPUT, content) || content.deleted === 0) return "";
    return counted(content.deleted, strings.purgedOne, strings.purged);
  }
  if (tool === "workspace.card.delete") {
    if (!conforms(DELETE_OUTPUT, content)) return "";
    const text = selectTrash(tree) ? strings.deletedPermanently : strings.deleted;
    return fill(text, { title: content.title });
  }
  if (tool === "workspace.card.history.restore") {
    if (!conforms(HISTORY_RESTORE_OUTPUT, content) || !content.restored) return "";
    return fill(strings.historyRestored, { title: selectNode(tree, content.id)?.title ?? "" });
  }
  const binTools = ["workspace.card.trash", "workspace.card.archive", "workspace.card.restore"];
  if (!binTools.includes(tool)) return undefined;
  if (!conforms(MOVE_OUTPUT, content)) return "";
  const title = selectNode(tree, content.id)?.title ?? "";
  if (tool === "workspace.card.trash") return fill(strings.trashed, { title });
  if (tool === "workspace.card.archive") return fill(strings.archived, { title });
  const parent = selectNode(tree, content.parentId)?.title ?? "";
  return fill(strings.restored, { title, parent });
}

/**
 * "Moved N cards to the trash" / "Archived N cards" / "Moved N cards to <parent>" (spec 05-shell
 * §4.10) for a `ui` trash, archive or move of more than one card (`cardIds`); "" otherwise.
 */
function bulkText(
  tree: CardNode,
  strings: ShellStrings,
  tool: string,
  result: ToolResult,
  args: JsonValue | undefined,
): string {
  const ids = isPlainObject(args) && Array.isArray(args["cardIds"]) ? args["cardIds"] : [];
  const n = ids.length;
  if (n < 2) return "";
  if (tool === "workspace.card.trash") return fill(strings.trashedMany, { n });
  if (tool === "workspace.card.archive") return fill(strings.archivedMany, { n });
  const content = result.structuredContent;
  if (tool !== "workspace.card.move" || !conforms(MOVE_OUTPUT, content)) return "";
  const parent = selectNode(tree, content.parentId)?.title ?? "";
  return fill(strings.movedMany, { n, parent });
}

/**
 * What the live region says after a call with caller `ui` (spec 05-shell §6.1, §4.6): a trash tool,
 * a copy ("Copied N cards"), a move, a refused sibling step at either end or a refused move (its
 * error text), a pin or unpin; "" for any other call. Creates and undos are the shell's own
 * (`undoAnnouncement`; a create moves focus instead). `tree` is the state after the call.
 */
export function toolAnnouncement(
  tree: CardNode,
  strings: ShellStrings,
  detail: Pick<ToolCalledDetail, "tool" | "caller" | "isError">,
  result: ToolResult,
  args?: JsonValue,
): string {
  const { tool, isError } = detail;
  if (detail.caller !== "ui") return "";
  if (isError) {
    const heard = tool === "workspace.nav.sibling" || tool === "workspace.card.move";
    return heard ? (resultText(strings, result) ?? "") : "";
  }
  const many = bulkText(tree, strings, tool, result, args);
  if (many) return many;
  const trash = trashText(tree, strings, tool, result);
  if (trash !== undefined) return trash;
  if (tool === "workspace.card.copy") {
    const id = createdId(result.structuredContent);
    if (id === undefined) return "";
    const n = selectDescendantCount(tree, id) + 1;
    return n === 1 ? strings.copiedOne : fill(strings.copied, { n });
  }
  if (tool === "workspace.card.move") return movedText(tree, strings, result);
  const pin = PIN_TEXT[tool];
  if (!pin || !conforms(PIN_OUTPUT, result.structuredContent)) return "";
  const node = selectNode(tree, result.structuredContent.id);
  return node ? fill(strings[pin], { title: node.title }) : "";
}

/**
 * The card an assistant call acted on: its `cardId` argument, else the card its result names (a
 * create, copy, move or trash), else the deleted card's title from a delete's result.
 */
function assistantTarget(tree: CardNode, call: ToolCall): string {
  const content = call.result.structuredContent;
  const id = conforms(CARD_ARG, call.args)
    ? call.args.cardId
    : conforms(CARD_RESULT, content)
      ? content.id
      : undefined;
  const node = id === undefined ? undefined : selectNode(tree, id);
  if (node) return node.title;
  return conforms(DELETE_OUTPUT, content) ? content.title : "";
}

/**
 * "Assistant: <tool title> <target title>" (spec 05-shell §6.1) after a write the assistant made (a
 * tool that is not read-only and did not fail); "" for any other call. `tool` is the called tool's
 * descriptor; `tree` is the state after the call.
 */
export function assistantAnnouncement(
  tree: CardNode,
  strings: ShellStrings,
  tool: ToolDescriptor | undefined,
  call: ToolCall,
): string {
  const { detail } = call;
  if (detail.caller !== "assistant" || detail.isError || !tool) return "";
  if (tool.annotations.readOnlyHint) return "";
  return fill(strings.assistantCalled, {
    tool: tool.title,
    target: assistantTarget(tree, call),
  }).trim();
}

/**
 * After `workspace.undo` (any caller): "Undid <title>" for an undo that ran, else the refusal's
 * text or "Cannot undo" (`refused`, which the React shell shows as the stage notice).
 */
export function undoAnnouncement(
  strings: ShellStrings,
  isError: boolean,
  result: ToolResult,
): { readonly text: string; readonly refused: boolean } {
  if (isError) return { text: resultText(strings, result) ?? strings.cannotUndo, refused: true };
  const content = result.structuredContent;
  const title = conforms(UNDO_OUTPUT, content) ? content.undid.title : "";
  return { text: title ? fill(strings.undid, { title }) : "", refused: false };
}

/**
 * After `workspace.redo` (any caller, decision 284): "Redid <title>" for a redo that ran, else the
 * refusal's text or "Cannot redo" (`refused`).
 */
export function redoAnnouncement(
  strings: ShellStrings,
  isError: boolean,
  result: ToolResult,
): { readonly text: string; readonly refused: boolean } {
  if (isError) return { text: resultText(strings, result) ?? strings.cannotRedo, refused: true };
  const content = result.structuredContent;
  const title = conforms(REDO_OUTPUT, content) ? content.redid.title : "";
  return { text: title ? fill(strings.redid, { title }) : "", refused: false };
}

/** "Opened <title>, level n" (spec 05-shell §6.1) for the focused card; "" when it is gone. */
export function openedAnnouncement(tree: CardNode, strings: ShellStrings, focusId: CardId): string {
  const path = selectPath(tree, focusId);
  const node = path.at(-1);
  return node ? fill(strings.opened, { title: node.title, n: path.length }) : "";
}

/**
 * The purge at boot (spec 05-shell §4.6): "Removed N cards from the trash"; "" when it removed
 * none.
 */
export function purgedAnnouncement(strings: ShellStrings, purged: number): string {
  return purged > 0 ? counted(purged, strings.purgedOne, strings.purged) : "";
}
