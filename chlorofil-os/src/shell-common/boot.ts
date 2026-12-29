/** The framework-free boot every shell shares (spec 09-architecture §5). */
import { historySteps } from "@/core/browser/history";
import type { Boot, BootOptions, HistorySteps } from "./bootParts";
import { bootWorkspaces } from "./workspacesBoot";

export { type Boot, type BootOptions, NO_HISTORY, rootTypeProblem, whenReady } from "./bootParts";

/**
 * Returns a page's boot function; the card types must be registered before it runs. `history` is
 * what Back and Forward move (default the browser's). `shell.dock: false` undocks a card another
 * shell docked.
 *
 * It boots once per page, not once per effect run: StrictMode runs effects twice in dev, an invalid
 * stored payload must warn exactly once, and the mount exposes the same registry to the console in
 * dev builds. A boot that fails is not kept: the next call boots again.
 *
 * The trash is purged after load and hourly until `dispose`. The persistence loop is attached
 * before the boot resolves, so a write made right after it is saved.
 */
export function createBoot(
  options: BootOptions = {},
  history: HistorySteps = historySteps,
  shell: { readonly dock?: boolean } = {},
): () => Promise<Boot> {
  const boot = () => bootWorkspaces(options, history, shell);
  let booting: Promise<Boot> | undefined;
  return () => {
    if (!booting) {
      const attempt = boot();
      booting = attempt;
      attempt.catch(() => {
        if (booting === attempt) booting = undefined;
      });
    }
    return booting;
  };
}
