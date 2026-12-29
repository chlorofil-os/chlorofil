import { type BlobInfo, formatBytes, isPlainObject, type Summary } from "@/core";

export const FILE_TYPE = "file";

/** The stored blob and the file's name. The default data holds no blob yet (`blob.id` empty). */
export interface FileData {
  readonly blob: BlobInfo;
  readonly name: string;
}

export const FILE_NAME_MAX = 255;

/** The data of a card without a file. */
export const NO_FILE: FileData = {
  blob: { id: "", mime: "application/octet-stream", size: 0 },
  name: "",
};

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

export const hasFile = (data: FileData): boolean => data.blob.id !== "";

/** Whether the full view previews the file. */
export const isImage = (data: FileData): boolean => /^image\//i.test(data.blob.mime);

/** "name · size"; "No file" without a blob. */
export function fileSummary(data: FileData): Summary {
  if (!hasFile(data)) return { text: "No file" };
  const { mime, size } = data.blob;
  return { text: `${data.name || "File"} · ${formatBytes(size)}`, facts: { mime, size } };
}
