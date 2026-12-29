/** The shell model of a native shell: Vue, Svelte, Solid and Lit (decisions 222, 240). */
import type { Boot } from "./boot";
import { documentPage } from "./documentPage";
import { createShellModel, type ShellModel, type ShellModelOptions } from "./shellModel";

/** What a native shell's framework gives its model. */
interface NativeShellFramework {
  /** Resolves once the framework has rendered the pending state changes (`nextTick`, `tick`). */
  readonly flush: () => Promise<void>;
}

/**
 * The shell model of a booted workspace. The framework renders a state change in its next flush,
 * so a zoom's change waits for `flush` (a caller's change also for one more task, as the React
 * shell does) before the zoom reads the landed element.
 */
export function createNativeShell(
  boot: Boot,
  options: ShellModelOptions,
  { flush }: NativeShellFramework,
): ShellModel {
  return createShellModel(
    boot,
    options,
    documentPage({
      apply: async (change, { own }) => {
        await change();
        await flush();
        if (!own) await new Promise((resolve) => setTimeout(resolve, 0));
      },
      show: async (focus) => {
        focus();
        await flush();
      },
    }),
  );
}
