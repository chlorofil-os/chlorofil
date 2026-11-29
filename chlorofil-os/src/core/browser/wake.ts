/**
 * The wake timer (spec 04-facts-query §7, 07-commands §6.2, decision 163): when the earliest
 * summary `wakeAt` of the loaded workspace passes, it calls `workspace.tick` (subscribers read the
 * recomputed summaries) and then, for each card due whose type declares `onWake`, that action
 * (`card.<type>.<action>` with `{ now }`, caller `ui`, audited) once per `wakeAt` value per client.
 * Re-armed on every store change; browser timers only, so it lives in core/browser.
 */
import type { CommandRegistry } from "../commandTypes";
import { actionToolName, getCardType } from "../registry";
import { selectNode, selectWakeups, type Wakeup } from "../selectors";
import { TICK_TOOL } from "../tools/wakeTool";
import type { WorkspaceStore } from "../workspace";

/** `setTimeout` holds at most this delay; a later wake re-arms on firing. */
const MAX_DELAY = 2 ** 31 - 1;

/**
 * Starts the timer for `store` and `registry`; returns the function that stops it. `now` is the
 * clock (default the system's).
 */
export function startWakeTimer(
  store: WorkspaceStore,
  registry: CommandRegistry,
  now: () => number = Date.now,
): () => void {
  const done = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armedFor: string | undefined;
  let scheduled: readonly Wakeup[] = [];
  let stopped = false;

  /**
   * The wakeups due at `at` and not run yet: those armed for (a summary may drop its `wakeAt`
   * once recomputed) and those of the current tree, each once.
   */
  const due = (list: readonly Wakeup[], at: number) => {
    const seen = new Set<string>();
    return list.filter((w) => {
      const key = `${w.id}@${w.at}`;
      if (seen.has(key) || done.has(key) || Date.parse(w.at) > at) return false;
      seen.add(key);
      return true;
    });
  };

  const fire = (): void => {
    timer = undefined;
    armedFor = undefined;
    if (stopped) return;
    const at = now();
    const list = due([...scheduled, ...selectWakeups(store.getState().tree)], at);
    const iso = new Date(at).toISOString();
    if (list.length > 0) {
      for (const w of list) done.add(`${w.id}@${w.at}`);
      registry.callTool(TICK_TOOL, { at: iso }, "ui").catch(console.error);
      for (const w of list) {
        const node = selectNode(store.getState().tree, w.id);
        const action = node && getCardType(node.type)?.onWake;
        if (!node || !action) continue;
        registry
          .callTool(actionToolName(node.type, action), { cardId: w.id, now: iso }, "ui")
          .catch(console.error);
      }
    }
    arm();
  };

  const arm = (): void => {
    if (stopped) return;
    scheduled = selectWakeups(store.getState().tree);
    const next = scheduled.find((w) => !done.has(`${w.id}@${w.at}`));
    if (!next) {
      clearTimeout(timer);
      timer = undefined;
      armedFor = undefined;
      return;
    }
    if (next.at === armedFor && timer !== undefined) return;
    clearTimeout(timer);
    armedFor = next.at;
    const delay = Math.max(0, Date.parse(next.at) - now());
    timer = setTimeout(fire, Math.min(delay, MAX_DELAY));
  };

  const off = store.subscribe(arm);
  arm();
  return () => {
    stopped = true;
    off();
    clearTimeout(timer);
  };
}
