/**
 * The card URLs of spec 05-shell §2.5 as data (decision 107): `#/` and `#/c/<id>`, and with
 * more than one workspace `#/w/<ws>` and `#/w/<ws>/c/<id>`. Pure: core/browser/history.ts keeps
 * the URL in step with them.
 */
import { type CardId, ROOT_ID, type WorkspaceId } from "./model";

/** The hash of card `id`; with `workspaceId`, the multi-workspace form. */
export function hashFor(id: CardId, workspaceId?: WorkspaceId): string {
  const card = id === ROOT_ID ? "" : `/c/${encodeURIComponent(id)}`;
  if (workspaceId !== undefined) return `#/w/${encodeURIComponent(workspaceId)}${card}`;
  return card === "" ? "#/" : `#${card}`;
}

/** A card URL's parts: the card, and the workspace when the hash names one. */
export interface CardTarget {
  readonly cardId: CardId;
  readonly workspaceId?: WorkspaceId;
}

const decode = (part: string): string | undefined => {
  try {
    return decodeURIComponent(part);
  } catch {
    return undefined;
  }
};

/** The card URL a hash names; undefined when it is none (a bad escape, an unknown path). */
export function parseCardHash(hash: string): CardTarget | undefined {
  if (hash === "" || hash === "#" || hash === "#/") return { cardId: ROOT_ID };
  const match = /^#(?:\/w\/([^/?#]+))?(?:\/c\/([^/?#]+))?$/.exec(hash);
  if (!match || (match[1] === undefined && match[2] === undefined)) return undefined;
  const workspaceId = match[1] === undefined ? undefined : decode(match[1]);
  const cardId = match[2] === undefined ? ROOT_ID : decode(match[2]);
  if (cardId === undefined || (match[1] !== undefined && workspaceId === undefined)) {
    return undefined;
  }
  return workspaceId === undefined ? { cardId } : { cardId, workspaceId };
}

/**
 * What a card hash asks for: `here`, card `cardId` of the active workspace (its canonical hash
 * `hash`); `open`, another listed workspace first; `unknownWorkspace` (focus stays in the active
 * one, "Workspace not found"); `invalid`, no card URL ("Card not found"). Without `workspaces`
 * (one workspace) a `#/w/` hash is invalid; with it, `#/` and `#/c/<id>` mean the active (the
 * last active) workspace and are rewritten to its form.
 */
export type CardRoute =
  | { readonly kind: "here"; readonly cardId: CardId; readonly hash: string }
  | { readonly kind: "open"; readonly workspaceId: WorkspaceId; readonly cardId: CardId }
  | { readonly kind: "unknownWorkspace" }
  | { readonly kind: "invalid" };

/** The route of `hash`; `workspaces` the active workspace and which ids are listed. */
export function routeOf(
  hash: string,
  workspaces?: { readonly active: WorkspaceId; readonly known: (id: WorkspaceId) => boolean },
): CardRoute {
  const target = parseCardHash(hash);
  if (!target) return { kind: "invalid" };
  const { cardId, workspaceId } = target;
  if (!workspaces) {
    return workspaceId === undefined
      ? { kind: "here", cardId, hash: hashFor(cardId) }
      : { kind: "invalid" };
  }
  const { active, known } = workspaces;
  if (workspaceId === undefined || workspaceId === active) {
    return { kind: "here", cardId, hash: hashFor(cardId, active) };
  }
  return known(workspaceId) ? { kind: "open", workspaceId, cardId } : { kind: "unknownWorkspace" };
}
