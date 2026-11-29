/**
 * The built-in half of a shell mount's boot (decision 220): every shell's mount registers the
 * framework-free built-in types through it (React: mount.tsx; Vue: shells/vue/mount.ts).
 */
import type { BootOptions } from "@/shell-common/boot";
import { registerA2uiType, registerBuiltInCardTypes } from "./index";

/**
 * Registers the built-in card types unless `builtInTypes` is false, and the declarative UI type
 * `a2ui` when flag `assistant.a2ui` is on; returns the function that removes them
 * again.
 */
export function registerTypesFor({ builtInTypes = true, flags }: BootOptions): () => void {
  const offBuiltIn = builtInTypes ? registerBuiltInCardTypes() : () => undefined;
  const offA2ui = flags?.["assistant.a2ui"] ? registerA2uiType() : () => undefined;
  return () => {
    offA2ui();
    offBuiltIn();
  };
}
