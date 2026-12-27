/**
 * Files in the shell (spec 06-persistence-sync §10, 07-commands §2, decisions 164, 167, 199):
 * `ui.file.add`, Plus's entry for a type made from an uploaded file (`fromFile`), which picks a
 * file, uploads it and creates the card; `ui.file.download`, which returns a card's stored file
 * (the `file` type's card-menu Download); and the download of a file a `ui` call returns. Every
 * shell registers them; `ui.file.add` and `ui.file.download` only while the mount stores its
 * workspace on a backend. Plus calls `ui.file.add` through `addFromFile` (shell-common/files.ts).
 */
import { BLOBS_UNAVAILABLE, type BlobInfo, blobsOf } from "@/core";
import type { CommandRegistry, ToolEnv, ToolFileData } from "@/core/commandTypes";
import type { WorkspaceState } from "@/core/model";
import type { JsonValue } from "@/core/jsonSchema";
import { getCardType, listCardTypes } from "@/core/registry";
import { isRefusal, refuse, type Refusal, resultOutcome } from "@/core/refusal";
import { addChildProblem } from "@/core/rules";
import { selectDisplayNumber } from "@/core/selectors";
import { ToolError } from "@/core/toolResults";
import { CREATE_OUTPUT } from "@/core/tools/cardTools";
import { CARD_ID, cardOrReason, commit, MUTATING, READ_ONLY } from "@/core/tools/common";
import type { BlobAccess } from "@/core/view";
import { conforms } from "@/core/jsonSchema";

/** What `ui.file.add` needs from the shell. */
export interface FileToolHooks {
  /** The browser's file picker (a browser module); null when cancelled. */
  readonly pick: () => Promise<File | null>;
  /** The backend's blob store (`ctx.blobs`' shape); undefined while the mount has none. */
  readonly blobs: () => BlobAccess | undefined;
}

/** A stand-in blob for checking that a type's data made from a file may be created. */
const PROBE_BLOB: BlobInfo = {
  id: "00000000-0000-4000-8000-000000000000",
  mime: "application/octet-stream",
  size: 0,
};

/** `type`, else the first registered type made from a file ("" when none is). */
const fileTypeOr = (type: string | undefined): string =>
  type ?? listCardTypes().find((def) => def.fromFile !== undefined)?.type ?? "";

/** Why `type` cannot get a card made from a file under `parentId` now, or true. */
function addProblem(
  registry: CommandRegistry,
  hooks: FileToolHooks,
  parentId: string,
  type: string,
): true | Refusal {
  const def = getCardType(type);
  if (!def?.fromFile) {
    const label = def?.label ?? type;
    return refuse("wrongType", `${label} cards are not made from a file`, { type: label });
  }
  if (!hooks.blobs()?.available()) return BLOBS_UNAVAILABLE;
  const data = def.fromFile(PROBE_BLOB, "file") as JsonValue;
  return registry.checkCall("workspace.card.create", { parentId, type, data }, "ui");
}

/** The blob card `cardId` holds (the first its type declares), or why there is none to download. */
function storedFile(
  state: WorkspaceState,
  hooks: FileToolHooks,
  cardId: string,
): { readonly blob: BlobInfo; readonly title: string } | Refusal {
  const node = cardOrReason(state, cardId);
  if (isRefusal(node)) return node;
  const blob = blobsOf(node)[0];
  if (!blob) {
    const label = getCardType(node.type)?.label ?? node.type;
    return refuse("wrongType", `${label} cards hold no file`, { type: label });
  }
  if (!hooks.blobs()?.available()) return BLOBS_UNAVAILABLE;
  return { blob, title: node.title };
}

/**
 * Registers `ui.file.download` (decision 199): reads the blob card `cardId` holds (the first its
 * type's `blobs` declares) and returns it as a file named after the card's title, which the shell
 * downloads for a `ui` call (`downloadFileResults`). Returns the unregister function.
 */
function registerFileDownload(registry: CommandRegistry, hooks: FileToolHooks): () => void {
  return registry.register({
    name: "ui.file.download",
    title: "Download",
    description:
      "Downloads the file card cardId holds (a card of a type that stores a file, such as file), named after the card's title.",
    inputSchema: {
      type: "object",
      properties: { cardId: CARD_ID },
      required: ["cardId"],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
    exposedTo: ["ui"],
    canCall: ({ cardId }, { state }) => {
      const found = storedFile(state, hooks, cardId);
      return isRefusal(found) ? found : true;
    },
    handler: async ({ cardId }, { state }) => {
      const found = storedFile(state, hooks, cardId);
      if (isRefusal(found)) throw new ToolError(found);
      const blobs = hooks.blobs();
      if (!blobs) throw new ToolError(BLOBS_UNAVAILABLE);
      const blob = await blobs.read(found.blob.id);
      if (isRefusal(blob)) throw new ToolError(blob);
      return { file: { name: found.title || "file", mime: found.blob.mime, blob } };
    },
  });
}

/** The workspace of a call was unloaded or deleted while its file uploaded. */
const WORKSPACE_GONE = refuse("notFound", "The workspace of this call is no longer open");

/**
 * Creates the card in the call's own workspace after another one was opened during the upload
 * (decision 105): a `workspace.card.create` call made now would bind to that one.
 */
function createInOwn(
  env: ToolEnv,
  parentId: string,
  cardType: string,
  data: JsonValue,
): { readonly added: true; readonly id: string; readonly number: string } {
  const before = env.current();
  const placed = addChildProblem(before.tree, parentId, cardType, data);
  if (placed !== true) throw new ToolError(placed);
  const id = env.newId();
  const stamp = env.stamp();
  const { tree } = commit(
    env,
    { type: "addChild", id, parentId, cardType, data, stamp },
    WORKSPACE_GONE,
    before,
  );
  return { added: true, id, number: selectDisplayNumber(tree, id) };
}

/**
 * Registers `ui.file.add` (decision 164): picks a file, uploads it (a file over
 * `limits.maxBlobBytes` is refused `fileTooLarge` before it is sent) and creates the `type` card
 * (default the first registered type made from a file) under `parentId` from it with
 * `workspace.card.create`, in the workspace the call began in (decision 105); cancelling the picker
 * adds nothing; and `ui.file.download`. Returns the unregister function.
 */
export function registerFileTools(registry: CommandRegistry, hooks: FileToolHooks): () => void {
  const download = registerFileDownload(registry, hooks);
  const add = registry.register({
    name: "ui.file.add",
    title: "Add file",
    description:
      "Opens the file picker, uploads the chosen file to the backend and adds a card made from it under parentId, of type (default: the first type made from a file, file). Nothing is added when the picker is cancelled.",
    inputSchema: {
      type: "object",
      properties: { parentId: CARD_ID, type: { type: "string", minLength: 1, maxLength: 40 } },
      required: ["parentId"],
      additionalProperties: false,
    },
    annotations: MUTATING,
    exposedTo: ["ui"],
    canCall: ({ parentId, type }) => addProblem(registry, hooks, parentId, fileTypeOr(type)),
    handler: async ({ parentId, type: asked }, env) => {
      const workspace = registry.activeWorkspace();
      const file = await hooks.pick();
      if (!file) return { added: false };
      const type = fileTypeOr(asked);
      const def = getCardType(type);
      const blobs = hooks.blobs();
      if (!def?.fromFile || !blobs) throw new ToolError(BLOBS_UNAVAILABLE);
      const stored = await blobs.upload(file);
      if (isRefusal(stored)) throw new ToolError(stored);
      const data = def.fromFile(stored, file.name) as JsonValue;
      if (registry.activeWorkspace() !== workspace) return createInOwn(env, parentId, type, data);
      const made = await registry.callTool("workspace.card.create", { parentId, type, data }, "ui");
      const outcome = resultOutcome(made);
      if (outcome !== true) throw new ToolError(outcome);
      const created = made.structuredContent;
      return conforms(CREATE_OUTPUT, created)
        ? { added: true, id: created.id, number: created.number }
        : { added: true };
    },
  });
  return () => {
    add();
    download();
  };
}

/**
 * Downloads every file a `ui` call returns (decision 167) through `download` (a browser module);
 * returns the unsubscribe.
 */
export function downloadFileResults(
  registry: CommandRegistry,
  download: (file: ToolFileData) => void,
): () => void {
  return registry.onToolCalled(({ detail, result }) => {
    if (detail.caller === "ui" && !result.isError && result.file) download(result.file);
  });
}
