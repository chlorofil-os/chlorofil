/**
 * The built-in half of a shell mount's boot: every shell's mount registers the built-in types
 * through it.
 */
import type { BootOptions } from "@/shell-common/boot";
import { registerA2uiType, registerBuiltInCardTypes } from "./index";

/** Returns the function that removes the types again. */
export function registerTypesFor({ builtInTypes = true, flags }: BootOptions): () => void {
  const offBuiltIn = builtInTypes ? registerBuiltInCardTypes() : () => undefined;
  const offA2ui = flags?.["assistant.a2ui"] ? registerA2uiType() : () => undefined;
  return () => {
    offA2ui();
    offBuiltIn();
  };
}
