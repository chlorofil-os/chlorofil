/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162): its history, or its subtree's,
 * read again after every workspace change while started, the latest read winning; and Restore. A
 * change arrives before the call that made it is in the audit log, so the read waits for the next
 * task.
 */
import { type CardId, selectNode } from "@/core";
import { type Controller, createController, follow, type ShellContext } from "./controller";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "./history";
import { fill, refusalText } from "./strings";

export interface HistorySnapshot {
  readonly title: string;
  /** The cards inside it are listed too. */
  readonly subtree: boolean;
  /** Newest first. */
  readonly rows: ReturnType<typeof historyRows>;
  /** It was read and has no entries. */
  readonly empty: boolean;
  /** Why the last read or Restore was refused; "" without one. */
  readonly error: string;
}

export interface HistoryController extends Controller<HistorySnapshot> {
  readonly setSubtree: (subtree: boolean) => void;
  /** Writes the version entry `entryId` left back. */
  readonly restore: (entryId: string) => void;
}

export function createHistoryController(
  shell: Pick<ShellContext, "store" | "registry" | "config">,
  cardId: CardId,
): HistoryController {
  const { store, registry, config } = shell;
  const { strings } = config;
  let reads = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const titled = () =>
    fill(strings.historyTitle, { title: selectNode(store.getState().tree, cardId)?.title ?? "" });
  const { controller, state } = createController<HistorySnapshot>(
    { title: titled(), subtree: false, rows: [], empty: false, error: "" },
    () => [
      follow(
        store,
        (now) => now.tree,
        () => {
          const title = titled();
          if (title !== state.get().title) patch({ title });
          clearTimeout(timer);
          timer = setTimeout(() => void read(), 0);
        },
      ),
      () => {
        clearTimeout(timer);
        reads += 1;
      },
    ],
  );
  const patch = (next: Partial<HistorySnapshot>) => state.update((now) => ({ ...now, ...next }));
  const read = async () => {
    const mine = (reads += 1);
    const list = await loadHistory(registry, cardId, state.get().subtree);
    if (mine !== reads) return;
    patch(
      historyFailed(list)
        ? { error: refusalText(strings, list) }
        : {
            rows: historyRows(registry, strings, cardId, list),
            empty: list.length === 0,
            error: "",
          },
    );
  };
  return {
    ...controller,
    setSubtree: (subtree) => {
      if (subtree === state.get().subtree) return;
      patch({ subtree });
      void read();
    },
    restore: (entryId) =>
      void restoreVersion(registry, cardId, entryId).then((outcome) =>
        patch({ error: outcome === true ? "" : refusalText(strings, outcome) }),
      ),
  };
}
