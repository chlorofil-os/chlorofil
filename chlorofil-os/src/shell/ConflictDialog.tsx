import { useEffect, useId } from "react";
import { usePersistence, useSyncStatus } from "@/bindings/react";
import { Button, Modal } from "@/components/ui";
import { fill, type ShellStrings } from "@/shell-common/strings";

/**
 * The conflict dialog (spec 06-persistence-sync §7), open while `open` and conflicts are listed:
 * per card its title, the fields changed on both sides, "Keep mine" (the local values replace the
 * server's) and "Keep theirs" (the server's stay). Closing keeps theirs for every card still
 * listed, since the losing local values are held only until the dialog is closed. Closes itself
 * when the list is empty.
 */
export function ConflictDialog({
  open,
  strings,
  onClose,
}: {
  open: boolean;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const persistence = usePersistence();
  const { conflicts } = useSyncStatus();
  const titleId = useId();
  const bodyId = useId();
  const shown = open && conflicts.length > 0;

  useEffect(() => {
    if (open && conflicts.length === 0) onClose();
  }, [open, conflicts.length, onClose]);

  const dismiss = () => {
    for (const { id } of conflicts) persistence.resolveConflict(id, "theirs");
    onClose();
  };

  return (
    <Modal open={shown} onDismiss={dismiss} labelledBy={titleId} describedBy={bodyId}>
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {strings.conflictTitle}
      </h2>
      <p id={bodyId} className="mt-2 text-sm text-muted-foreground">
        {strings.conflictBody}
      </p>
      <ul className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
        {conflicts.map(({ id, title, fields }) => (
          <li
            key={id}
            aria-label={title}
            className="flex items-center gap-3 rounded-md border border-border p-3"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-foreground">{title}</div>
              <div className="truncate text-xs text-muted-foreground">
                {fill(strings.conflictFields, { fields: fields.join(", ") })}
              </div>
            </div>
            <Button onClick={() => persistence.resolveConflict(id, "mine")}>
              {strings.keepMine}
            </Button>
            <Button variant="primary" onClick={() => persistence.resolveConflict(id, "theirs")}>
              {strings.keepTheirs}
            </Button>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-end">
        <Button onClick={dismiss}>{strings.close}</Button>
      </div>
    </Modal>
  );
}
