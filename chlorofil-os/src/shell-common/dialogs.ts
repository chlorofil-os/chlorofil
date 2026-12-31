/**
 * The decisions and wording behind the shells' delete and import dialogs (spec 05-shell §4.6,
 * 06-persistence-sync §3).
 */
import {
  cardCount,
  type CardId,
  type CardNode,
  type CommandRegistry,
  isJsonValue,
  type JsonValue,
  liveChildren,
  selectDescendantCount,
  selectInBin,
  selectNode,
  selectParent,
  selectTrash,
} from "@/core";
import { deleteToolFor, deletesWithoutAsking } from "./controls";
import { danglingLinks } from "./links";
import {
  type ConfirmWording,
  deletePermanentlyMessage,
  fill,
  linksSentence,
  refusalText,
  type ShellStrings,
} from "./strings";
import { parseImport } from "./tools/transfer";

/** A delete waiting for its confirmation. */
export interface PendingDelete {
  readonly id: CardId;
  readonly title: string;
  readonly count: number;
  /** Link cards outside the subtree whose target is in it. */
  readonly links: number;
  /** An item of the trash or the trash itself: deleted for good, not undoable. */
  readonly permanent: boolean;
}

/**
 * A checked import file waiting for its confirmation: `n` cards now, `m` in it; `asNew`: it may go
 * into a new workspace, so the confirmation asks where (decision 324).
 */
export interface PendingImport {
  readonly file: JsonValue;
  readonly n: number;
  readonly m: number;
  readonly asNew?: boolean;
}

/**
 * What Delete on `id` does (spec 05-shell §4.6): `null` when the card is gone; `"now"` without a
 * dialog (a soft delete, or a card `deletesWithoutAsking`); else the confirmation to show. A
 * permanent delete of a bin item, or of the trash itself, always asks.
 */
export function deleteRequest(tree: CardNode, id: CardId): PendingDelete | "now" | null {
  const node = selectNode(tree, id);
  if (!node) return null;
  const permanent = !!selectInBin(tree, id) || selectTrash(tree)?.id === id;
  if (deleteToolFor(tree, id) === "workspace.card.trash") return "now";
  if (!permanent && deletesWithoutAsking(tree, id)) return "now";
  return {
    id,
    title: node.title,
    count: selectDescendantCount(tree, id),
    links: danglingLinks(tree, id),
    permanent,
  };
}

/**
 * The delete dialog's wording, with the link cards it leaves pointing to nothing; a permanent
 * delete has its own wording and no undo hint.
 */
export function deleteConfirm(strings: ShellStrings, pending: PendingDelete): ConfirmWording {
  if (pending.permanent) {
    return {
      title: strings.deletePermanentlyTitle,
      message: deletePermanentlyMessage(strings, pending),
      confirmLabel: strings.deletePermanently,
    };
  }
  const { title, count, links } = pending;
  const body =
    count === 0 ? strings.deleteBodyLeaf : count === 1 ? strings.deleteBodyOne : strings.deleteBody;
  return {
    title: strings.deleteTitle,
    message: `${fill(body, { title, n: count })}${linksSentence(strings, links)} ${strings.undoHint}`,
    confirmLabel: strings.deleteConfirm,
  };
}

/** The sibling whose tile takes focus after `id` is deleted: the next, else the previous. */
export function deleteNeighbour(tree: CardNode, id: CardId): CardNode | undefined {
  const parent = selectParent(tree, id);
  const siblings = parent ? liveChildren(parent) : [];
  const at = siblings.findIndex((c) => c.id === id);
  return siblings[at + 1] ?? siblings[at - 1];
}

/**
 * An import file's text checked as `workspace.import` would: the error, else the confirmation's
 * counts. `rootTypes`: the mount's, which an import as new may have; `asNew`: the shell imports as
 * a new workspace, offered while `workspace.import` accepts `into: "new"`, else the file must fit
 * the current one.
 */
export function checkImport(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  text: string,
  rootTypes: readonly string[] = [],
  asNew = false,
): { readonly error: string } | { readonly pending: PendingImport } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: strings.importNotJson };
  }
  if (!isJsonValue(raw)) return { error: strings.importNotJson };
  const intoNew = asNew && registry.checkCall("workspace.import", { file: raw }, "ui") === true;
  const allowed =
    intoNew || registry.checkCall("workspace.import", { file: raw, into: "current" }, "ui");
  if (allowed !== true) return { error: refusalText(strings, allowed) };
  const parsed = parseImport(raw, intoNew ? [tree.type, ...rootTypes] : [tree.type]);
  if (!parsed.ok) return { error: strings.importNotJson };
  const counts = { file: raw, n: cardCount(tree), m: cardCount(parsed.tree) };
  return { pending: intoNew ? { ...counts, asNew: true } : counts };
}

export function importConfirm(strings: ShellStrings, pending: PendingImport): ConfirmWording {
  return {
    title: strings.importTitle,
    message: fill(strings.importBody, { n: pending.n, m: pending.m }),
    confirmLabel: strings.importConfirm,
  };
}
