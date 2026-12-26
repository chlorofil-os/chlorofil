/**
 * The framework-free boot every shell shares (spec 09-architecture §5): the directory, the active
 * workspace's store, audit log and command registry with the `workspace.*` and card-type tools,
 * the seed of the first workspace, the trash purge, the persistence loops. The React mount
 * (mount.tsx), `<chlorofil-workspace>` (elements/workspace.ts) and the native shells boot through
 * it; it is always the multi-workspace boot (workspacesBoot.ts, decision 250).
 */
import { historySteps } from "@/core/browser/history";
import type { Boot, BootOptions, HistorySteps } from "./bootParts";
import { bootWorkspaces } from "./workspacesBoot";

export {
  type Boot,
  type BootOptions,
  type BootStorage,
  type HistorySteps,
  NO_HISTORY,
  rootTypeProblem,
  whenReady,
} from "./bootParts";

/**
 * Returns a page's boot function (spec 09-architecture §5); the card types (the React mount's
 * `registerTypesFor`, the host page or the element's `registry` for `<chlorofil-workspace>`) are
 * registered before it runs; `history` is what Back and Forward move (default the browser's). Each
 * boot loads the workspace and the audit log, and creates the store, the audit log and the command
 * registry with the `workspace.*` tools (`workspace.template.use` included) and every card type's
 * `card.<type>.*` tools (spec 02-card-types §2.1, 06-persistence-sync §1.1, 07-commands). Once per
 * page, not once per effect run: StrictMode runs effects twice in dev, an invalid stored payload
 * must warn exactly once, and the mount exposes the same registry to the console in dev builds. A
 * boot that fails (an unregistered root type, a seed that throws) is not kept: the next call boots
 * again.
 *
 * Loading (bootParts.ts `loadReady`): the root-type check, a fresh workspace's root and cleared
 * audit log, the seed (saved at once), and `shell.dock: false` (a shell without a dock, spec
 * 05-shell §1.2 "Dock"): a card another shell docked is undocked in the loaded state, its parent
 * focused, before the store exists.
 *
 * After load the boot purges the trash, saving at once when that removed anything, then attaches
 * the persistence loop (spec 06-persistence-sync §1.1), so a write made as soon as the boot
 * resolves is saved (decision 267), and purges hourly until `dispose` (spec 05-shell §4.6), which
 * also stops the loop after a last flush; with or without a shell mounted. It registers the provision tools `workspace.notify`, `.notify.cancel`
 * and `workspace.people.list` over the adapter's `services` (none: local), and hands each audited
 * call's cards to them as write meta for the backend's activity feed. With flag `external.webmcp`
 * it registers the `external` tools with WebMCP until `dispose` (core/browser/webmcp.ts). Always
 * more than one workspace (workspacesBoot.ts, decision 250).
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
