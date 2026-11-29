/**
 * Files in and out of the browser for export and import (spec 06-persistence-sync §3), tools'
 * file results (decision 167) and uploads (decision 164). Browser module: nothing runs at import
 * time.
 */
import type { ToolFileData } from "../commandTypes";

/** Saves `text` as `fileName`: a `Blob`, an object URL and a temporary `<a download>`. */
export function downloadText(fileName: string, text: string, type = "application/json"): void {
  downloadBlob(fileName, new Blob([text], { type }));
}

/**
 * Saves a tool's file result (decision 167) under its name: its `blob`, or its `text` as its MIME
 * type.
 */
export function downloadFile(file: ToolFileData): void {
  downloadBlob(file.name, file.blob ?? new Blob([file.text], { type: file.mime }));
}

/** Saves `blob` as `fileName`: an object URL and a temporary `<a download>`. */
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
 * the picker is cancelled. Call it from a user gesture (a click or a key), or the browser blocks
 * the picker.
 */
export function pickTextFile(accept: string): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.addEventListener("cancel", () => resolve(null), { once: true });
    input.addEventListener(
      "change",
      () => {
        const file = input.files?.[0];
        if (!file) resolve(null);
        else file.text().then(resolve, reject);
      },
      { once: true },
    );
    input.click();
  });
}

/**
 * Opens the browser's file picker for one file (of `accept`, default any) and resolves it, or null
 * when the picker is cancelled. Call it from a user gesture, as `pickTextFile`.
 */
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
