import { type BlobInfo, formatBytes, isPlainObject, type Summary } from "@/core";

/** The built-in file type's name (spec 02-card-types §4, decision 164). */
export const FILE_TYPE = "file";

/**
 * A file card's data (spec 02-card-types §4): the stored blob and the file's name. The default
 * data holds no blob yet (`blob.id` empty): a file card is made from an upload (`fromFile`).
 */
export interface FileData {
  readonly blob: BlobInfo;
  readonly name: string;
}

/** Longest file name kept. */
export const FILE_NAME_MAX = 255;

/** The data of a card without a file. */
export const NO_FILE: FileData = {
  blob: { id: "", mime: "application/octet-stream", size: 0 },
  name: "",
};

/**
 * Whether `data` is file data: a blob of a string id (empty: none yet), MIME and size, and a name.
 */
export function isFileData(data: unknown): data is FileData {
  if (!isPlainObject(data)) return false;
  const { blob, name } = data;
  if (typeof name !== "string" || name.length > FILE_NAME_MAX || !isPlainObject(blob)) return false;
  const { id, mime, size } = blob;
  return (
    typeof id === "string" &&
    id.length <= 128 &&
    typeof mime === "string" &&
    mime.length <= 255 &&
    typeof size === "number" &&
    Number.isInteger(size) &&
    size >= 0
  );
}

/** Whether the card holds a stored file. */
export const hasFile = (data: FileData): boolean => data.blob.id !== "";

/** Whether the file is an image the full view previews. */
export const isImage = (data: FileData): boolean => /^image\//i.test(data.blob.mime);

/** "name · size", facts `{ mime, size }`; "No file" without a blob (spec 02-card-types §4). */
export function fileSummary(data: FileData): Summary {
  if (!hasFile(data)) return { text: "No file" };
  const { mime, size } = data.blob;
  return { text: `${data.name || "File"} · ${formatBytes(size)}`, facts: { mime, size } };
}
