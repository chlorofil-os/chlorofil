/**
 * Why a tool call is refused or failed (spec 07-commands §2): a stable `code` with `params`, beside
 * the default English `reason`. A shell words it in the app's language from the code
 * (`strings.refusals`) and falls back to `reason`; `byType` marks a reason a card type wrote
 * itself, which takes precedence. An expected outcome is a `Refusal` value, never a throw; only
 * programming errors throw.
 */
import { isPlainObject, type JsonObject, type JsonValue } from "./jsonSchema";

export const REFUSAL_CODES = [
  "unknownTool",
  "notExposed",
  "invalidArguments",
  "outsideScope",
  "notFound",
  "idTaken",
  "notRenamable",
  "notMovable",
  "notDockable",
  "notDocked",
  "notResizable",
  "notCopyable",
  "intoItself",
  "notDeletable",
  "unknownParentType",
  "unknownType",
  "notAccepted",
  "acceptsNone",
  "invalidData",
  "linkTargetMissing",
  "linkToSelf",
  "alreadyThere",
  "invalidImport",
  "notEditable",
  "wrongType",
  "storedDataInvalid",
  "noAction",
  "actionInvalidResult",
  "actionFailed",
  "blankTitle",
  "atTop",
  "noSiblings",
  "firstSibling",
  "lastSibling",
  "nothingBack",
  "nothingForward",
  "nothingToUndo",
  "nothingToRedo",
  "undoOutsideScope",
  "changedSince",
  "notPinned",
  "alreadyPinned",
  "firstPin",
  "lastPin",
  "layoutFixed",
  "titleNotOnScreen",
  "notOnScreen",
  "unmounted",
  "clipboardUnavailable",
  "rejected",
  "declined",
  "failed",
  "refused",
  "trashExists",
  "alreadyInTrash",
  "intoTrash",
  "notInTrash",
  "trashNotEmpty",
  "alreadyArchived",
  "intoArchive",
  "noArchive",
  "locked",
  "privatePath",
  "readOnly",
  "cannotLeave",
  "childrenLocked",
  "childrenKept",
  "childrenClosed",
  "parentNotAllowed",
  "parentFull",
  "singletonExists",
  "notNewest",
  "notATemplate",
  "templateOutOfScope",
  "lastWorkspace",
  "notSaved",
  "notAllowed",
  "lastOwner",
  "lastAdmin",
  "notMember",
  "blobsUnavailable",
  "fileTooLarge",
] as const;

/**
 * The codes whose name does not say it all:
 * - `readOnly`: the caller may only view the card. `rejected`: the reducer refused the change the
 *   tool made. `unmounted`: a view called `ctx` after its unmount. `failed`: an unexpected error.
 *   `refused`: a tool refused without a more specific code.
 * - Bins: `intoTrash` / `intoArchive` (an add, move or copy into one), `alreadyInTrash` /
 *   `alreadyArchived` (a card in one), `trashNotEmpty` (a permanent delete of the trash while it
 *   holds items), `noArchive` (no archive owner above the card).
 * - `locked` names the locked card or the locking ancestor; `privatePath` is a write of a private
 *   path below its grant level.
 * - Placement (spec 01-model §6): `cannotLeave` (the card's `canMoveOut`), `childrenLocked` /
 *   `childrenKept` (the parent's `canMoveChildren` / `canMoveChildrenOut`), `childrenClosed`
 *   (`canAddChildren`), `parentNotAllowed` (the child type's `allowedParents`), `parentFull`
 *   (`maxChildren`, `maxPerParent`).
 * - Workspaces and members: `notSaved` (a switch whose save of the current workspace failed),
 *   `notAllowed` (the caller's tenant or root role does not allow it), `lastOwner` / `lastAdmin`
 *   (of a root, of a tenant), `notMember` (a tenant the user is not in, a member who is not there).
 * - Files: `blobsUnavailable` (no blob store is advertised), `fileTooLarge` `{ max, limit }`.
 * - `templateOutOfScope`: a destination outside the template's scope.
 */
export type RefusalCode = (typeof REFUSAL_CODES)[number];

export type RefusalParams = Readonly<Record<string, string | number>>;

export interface Refusal {
  readonly kind: "refusal";
  readonly code: RefusalCode;
  readonly reason: string;
  readonly params: RefusalParams;
  /** `reason` comes from the card type's `messages`. */
  readonly byType?: true;
}

export function refuse(
  code: RefusalCode,
  reason: string,
  params: RefusalParams = {},
  byType = false,
): Refusal {
  return { kind: "refusal", code, reason, params, ...(byType ? { byType: true } : {}) };
}

/**
 * Refusals more than one module gives, so each code has one default English reason. Single-use
 * refusals stay beside their check.
 */
export const NOT_FOUND = refuse("notFound", "Card not found");
export const NOT_MOVABLE = refuse("notMovable", "This card cannot be moved");
export const NOT_DELETABLE = refuse("notDeletable", "This card cannot be deleted");
export const NOT_COPYABLE = refuse("notCopyable", "The workspace root cannot be copied");

export const CANCELLED = refuse("declined", "cancelled by the caller");

export function invalidArguments(details: string, params: RefusalParams = {}): Refusal {
  return refuse("invalidArguments", `Invalid arguments: ${details}`, { details, ...params });
}

/** Binned cards count too. */
export function idTaken(cardId: string): Refusal {
  return refuse("idTaken", "A card with this id already exists", { cardId });
}

export function alreadyInTrash(cardId: string): Refusal {
  return refuse("alreadyInTrash", "This card is in the trash", { cardId });
}

export function alreadyArchived(cardId: string): Refusal {
  return refuse("alreadyArchived", "This card is archived", { cardId });
}

/** `cardId` is the locked card or the locking ancestor. */
export function lockedRefusal(cardId: string): Refusal {
  return refuse("locked", "This card is locked", { cardId });
}

export function outsideScope(cardId: string): Refusal {
  return refuse("outsideScope", `Card ${cardId} is outside scope`, { cardId });
}

export function unknownParentType(type: string): Refusal {
  return refuse("unknownParentType", `Cards of the unknown type ${type} cannot hold cards`, {
    type,
  });
}

/** `details` is the first validation error of the import file. */
export function invalidImport(details: string): Refusal {
  return refuse("invalidImport", details, { details });
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function isRefusal(value: unknown): value is Refusal {
  return isPlainObject(value) && value["kind"] === "refusal";
}

/** What a `canCall` answers for a plan it made only to see whether it can be. */
export function allowed(plan: unknown): true | Refusal {
  return isRefusal(plan) ? plan : true;
}

/** The `structuredContent` fields an error result carries for `refusal`. */
export function refusalContent(refusal: Refusal): JsonObject {
  return {
    code: refusal.code,
    params: { ...refusal.params },
    ...(refusal.byType ? { byType: true } : {}),
  };
}

const CODES: ReadonlySet<string> = new Set(REFUSAL_CODES);

function isRefusalCode(value: unknown): value is RefusalCode {
  return typeof value === "string" && CODES.has(value);
}

export function refusalOfResult(result: {
  readonly content: readonly { readonly text: string }[];
  readonly structuredContent?: JsonValue;
  readonly isError?: boolean;
}): Refusal | undefined {
  const content = result.structuredContent;
  if (!result.isError || !isPlainObject(content)) return undefined;
  const { code, params, byType } = content;
  if (!isRefusalCode(code)) return undefined;
  const flat: Record<string, string | number> = {};
  if (isPlainObject(params)) {
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" || typeof value === "number") flat[key] = value;
    }
  }
  return refuse(code, result.content[0]?.text ?? "", flat, byType === true);
}

/**
 * A tool result as an outcome: true for a success, else its refusal (`failed` when it carries no
 * refusal code).
 */
export function resultOutcome(result: {
  readonly content: readonly { readonly text: string }[];
  readonly structuredContent?: JsonValue;
  readonly isError?: boolean;
}): true | Refusal {
  if (!result.isError) return true;
  const message = result.content[0]?.text ?? "";
  return refusalOfResult(result) ?? refuse("failed", message, { message });
}
