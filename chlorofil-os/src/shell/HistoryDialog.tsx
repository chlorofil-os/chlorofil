import { useEffect, useId, useState } from "react";
import { type CardHistoryEntry, type CardId, selectNode, type WorkspaceState } from "@/core";
import { useCommandRegistry, useWorkspace } from "@/bindings/react";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import { historyFailed, historyRows, loadHistory, restoreVersion } from "@/shell-common/history";
import { fill, localDateTime, refusalText, type ShellStrings } from "@/shell-common/strings";

const selectTree = (state: WorkspaceState) => state.tree;

/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162): who changed it, when and
 * what, newest first, from `workspace.card.history` (the subtree's changes with the switch on),
 * read again after every change while open; Restore on an entry writes the version it left back
 * as a new, undoable version (`workspace.card.history.restore`).
 */
export function HistoryDialog({
  cardId,
  strings,
  onClose,
}: {
  cardId: CardId;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const titleId = useId();
  const registry = useCommandRegistry();
  const tree = useWorkspace(selectTree);
  const [subtree, setSubtree] = useState(false);
  const [entries, setEntries] = useState<readonly CardHistoryEntry[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void loadHistory(registry, cardId, subtree).then((list) => {
      if (!live) return;
      if (historyFailed(list)) setError(refusalText(strings, list));
      else setEntries(list);
    });
    return () => {
      live = false;
    };
  }, [registry, cardId, subtree, tree, strings]);
  const node = selectNode(tree, cardId);
  const rows = entries ? historyRows(registry, strings, cardId, entries) : [];
  const restore = (entryId: string) =>
    void restoreVersion(registry, cardId, entryId).then((outcome) =>
      setError(outcome === true ? "" : refusalText(strings, outcome)),
    );
  return (
    <Modal
      open
      onDismiss={onClose}
      labelledBy={titleId}
      className="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
    >
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {fill(strings.historyTitle, { title: node?.title ?? "" })}
      </h2>
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          data-history-subtree=""
          checked={subtree}
          onChange={(e) => setSubtree(e.target.checked)}
          className={fieldCheckbox}
        />
        {strings.historySubtree}
      </label>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
      <ol data-sheet="history" tabIndex={0} className={cn("flex flex-col gap-2", sheetScroll)}>
        {entries?.length === 0 ? (
          <li className="text-sm italic text-muted-foreground">{strings.historyEmpty}</li>
        ) : null}
        {rows.map((row) => (
          <li
            key={row.id}
            data-history-entry={row.id}
            className="flex items-start gap-3 rounded-md border border-border px-3 py-2 text-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs text-muted-foreground">
                {localDateTime(row.at)} · {row.who}
              </p>
              <p className="font-medium">{row.what}</p>
              {row.fields ? <p className="text-xs text-muted-foreground">{row.fields}</p> : null}
            </div>
            {row.restorable ? (
              <button
                type="button"
                data-history-restore=""
                onClick={() => restore(row.id)}
                className={toastAction}
              >
                {strings.historyRestore}
              </button>
            ) : null}
          </li>
        ))}
      </ol>
      <div className="flex justify-end">
        <Button onClick={onClose}>{strings.close}</Button>
      </div>
    </Modal>
  );
}
