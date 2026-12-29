/**
 * Files in and out of the browser: export and import, tools' file results and uploads. Browser
 * module: nothing runs at import time.
 */
import type { ToolFileData } from "../commandTypes";

export function downloadText(fileName: string, text: string, type = "application/json"): void {
  downloadBlob(fileName, new Blob([text], { type }));
}

/** Saves a tool's file result under its name. */
export function downloadFile(file: ToolFileData): void {
  downloadBlob(file.name, file.blob ?? new Blob([file.text], { type: file.mime }));
}

export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * Opens the browser's file picker for one file of `accept` and resolves its text, or null when
 * cancelled. Call it from a user gesture (a click or a key), or the browser blocks the picker.
 */
export function pickTextFile(accept: string): Promise<string | null> {
  return pickFile(accept).then((file) => file?.text() ?? null);
}

/** As `pickTextFile`, resolving the file itself. */
export function pickFile(accept = ""): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    if (accept) input.accept = accept;
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.addEventListener("change", () => resolve(input.files?.[0] ?? null), { once: true });
    input.click();
  });
}
