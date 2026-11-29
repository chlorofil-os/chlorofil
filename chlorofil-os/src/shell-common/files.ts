/**
 * Plus's entry for a type made from an uploaded file (spec 05-shell §4.2, decision 164), shared by
 * every shell: `ui.file.add` (shell-common/tools/fileTools.ts), its refusal a warning toast.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import { resultText, type ShellStrings } from "./strings";
import { notify } from "./toasts";

/**
 * Runs `ui.file.add` for a `type` card under `parentId`; its refusal (a file too large, a failed
 * upload) is a warning toast in the app's words. Call it from the user's gesture: the tool opens
 * the browser's file picker before it awaits anything.
 */
export function addFromFile(
  registry: CommandRegistry,
  strings: ShellStrings,
  parentId: string,
  type: string,
): void {
  void registry.callTool("ui.file.add", { parentId, type }, "ui").then((result) => {
    if (result.isError) notify(registry, "warning", resultText(strings, result) ?? "");
  });
}
