/**
 * The decisions and wording behind the shells' delete and import dialogs (spec 05-shell §4.6,
 * 06-persistence-sync §3): whether a Delete asks first, what the dialog says, where focus goes
 * after it, and the checks an import file passes before its confirmation. Framework-free.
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

/** A delete waiting for its confirmation (spec 05-shell §4.6). */
export interface PendingDelete {
  readonly id: CardId;
  readonly title: string;
  readonly count: number;
  /** Link cards outside the subtree whose target is in it (spec 05-shell §4.6). */
  readonly links: number;
  /**
   * An item of the trash or the trash itself: deleted for good, not undoable (spec 02-card-types
   * §4, 05-shell §4.6).
   */
  readonly permanent: boolean;
}

/**
 * A checked import file waiting for its confirmation (spec 06-persistence-sync §3): `n` cards now,
 * `m` in it.
 */
export interface PendingImport {
  readonly file: JsonValue;
  readonly n: number;
  readonly m: number;
}

/**
 * What Delete on `id` does (spec 05-shell §4.6): `null` when the card is gone; `"now"` without a
 * dialog (with a trash, a soft delete; else a leaf with its type's default data and no links to
 * it); else the confirmation to show. A permanent delete (a bin item, or the trash itself) always
 * asks.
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
 * The delete dialog's wording (spec 05-shell §4.6) from `strings.deleteBody` / `deleteBodyOne` /
 * `deleteBodyLeaf`, then the link cards it leaves pointing to nothing (`deleteLinks` /
 * `deleteLinksOne`), if any; a permanent delete has its own wording and no undo hint.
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

/**
 * The sibling whose tile takes focus after `id` is deleted (spec 05-shell §3): the next, else the
 * previous.
 */
export function deleteNeighbour(tree: CardNode, id: CardId): CardNode | undefined {
  const parent = selectParent(tree, id);
  const siblings = parent ? liveChildren(parent) : [];
  const at = siblings.findIndex((c) => c.id === id);
  return siblings[at + 1] ?? siblings[at - 1];
}

/**
 * An import file's text checked as `workspace.import` would (spec 06-persistence-sync §3): not JSON
 * (`importNotJson`), refused by the tool's `canCall` (worded by `strings.refusals`), else the
 * confirmation's counts. `rootTypes`: the mount's, which an import as new may have (decision 298).
 */
export function checkImport(
  registry: CommandRegistry,
  strings: ShellStrings,
  tree: CardNode,
  text: string,
  rootTypes: readonly string[] = [],
): { readonly error: string } | { readonly pending: PendingImport } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: strings.importNotJson };
  }
  if (!isJsonValue(raw)) return { error: strings.importNotJson };
  const allowed = registry.checkCall("workspace.import", { file: raw }, "ui");
  if (allowed !== true) return { error: refusalText(strings, allowed) };
  const parsed = parseImport(raw, [tree.type, ...rootTypes]);
  if (!parsed.ok) return { error: strings.importNotJson };
  return { pending: { file: raw, n: cardCount(tree), m: cardCount(parsed.tree) } };
}

/** The import confirmation's wording (spec 06-persistence-sync §3). */
export function importConfirm(strings: ShellStrings, pending: PendingImport): ConfirmWording {
  return {
    title: strings.importTitle,
    message: fill(strings.importBody, { n: pending.n, m: pending.m }),
    confirmLabel: strings.importConfirm,
  };
}
