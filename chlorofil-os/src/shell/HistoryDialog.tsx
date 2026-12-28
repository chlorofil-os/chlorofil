import { useMemo } from "react";
import type { CardId } from "@/core";
import { useControllerSnapshot, useControllerStart } from "@/bindings/react";
import { Button, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import { fieldCheckbox, sheetScroll, toastAction } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import { createHistoryController } from "@/shell-common/historyController";
import { localDateTime } from "@/shell-common/strings";

/**
 * The History dialog of a card (spec 07-commands §7.3, decision 162; historyController.ts): who
 * changed it, when and what, newest first, the subtree switch and Restore on an entry.
 */
export function HistoryDialog({
  shell,
  cardId,
  onClose,
}: {
  shell: ShellContext;
  cardId: CardId;
  onClose: () => void;
}) {
  const { strings } = shell.config;
  const history = useMemo(() => createHistoryController(shell, cardId), [shell, cardId]);
  useControllerStart(history);
  const { title, subtree, rows, empty, error } = useControllerSnapshot(history);
  return (
    <Modal
      open
      onDismiss={onClose}
      title={title}
      className="flex max-h-[80vh] !max-w-lg flex-col gap-4 overflow-hidden"
    >
      <label className="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          data-history-subtree=""
          checked={subtree}
          onChange={(e) => history.setSubtree(e.target.checked)}
          className={fieldCheckbox}
        />
        {strings.historySubtree}
      </label>
      <p aria-live="polite" className="text-sm text-destructive empty:hidden">
        {error}
      </p>
      <ol data-sheet="history" tabIndex={0} className={cn("flex flex-col gap-2", sheetScroll)}>
        {empty ? (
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
                onClick={() => history.restore(row.id)}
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
