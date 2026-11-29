import { useEffect, useId, useRef } from "react";
import type { JsonValue } from "@/core";
import { Button, ConfirmDialog, Modal } from "@/components/ui";
import { fieldInput } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import {
  deleteConfirm,
  importConfirm,
  type PendingDelete,
  type PendingImport,
} from "@/shell-common/dialogs";
import { emptyTrashConfirm, type ShellStrings } from "@/shell-common/strings";

export type { PendingDelete, PendingImport };

/**
 * The delete confirmation (spec 05-shell §4.6), open while `pending` is set; for a permanent delete
 * the permanent-delete dialog with a `destructive` confirm.
 */
export function DeleteDialog({
  pending,
  strings,
  onCancel,
  onConfirm,
}: {
  pending: PendingDelete | null;
  strings: ShellStrings;
  onCancel: () => void;
  onConfirm: (pending: PendingDelete) => void;
}) {
  const wording = pending ? deleteConfirm(strings, pending) : null;
  return (
    <ConfirmDialog
      open={!!pending}
      destructive={pending?.permanent ?? false}
      title={wording?.title ?? ""}
      message={wording?.message ?? ""}
      confirmLabel={wording?.confirmLabel ?? ""}
      cancelLabel={strings.cancel}
      onCancel={onCancel}
      onConfirm={() => {
        if (pending) onConfirm(pending);
      }}
    />
  );
}

/**
 * The Empty trash confirmation (spec 05-shell §4.6), open while `open`; `n` items, `links` left
 * broken.
 */
export function EmptyTrashDialog({
  open,
  n,
  links,
  strings,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  n: number;
  links: number;
  strings: ShellStrings;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      destructive
      {...emptyTrashConfirm(strings, n, links)}
      cancelLabel={strings.cancel}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}

/** The import confirmation (spec 06-persistence-sync §3), open while `pending` is set. */
export function ImportDialog({
  pending,
  strings,
  hasDirectory = false,
  onCancel,
  onConfirm,
}: {
  pending: PendingImport | null;
  strings: ShellStrings;
  hasDirectory?: boolean;
  onCancel: () => void;
  onConfirm: (file: JsonValue, into?: "new" | "current") => void;
}) {
  const wording = pending ? importConfirm(strings, pending) : null;
  const titleId = useId();
  const messageId = useId();

  if (!hasDirectory) {
    return (
      <ConfirmDialog
        open={!!pending}
        title={wording?.title ?? ""}
        message={wording?.message ?? ""}
        confirmLabel={wording?.confirmLabel ?? ""}
        cancelLabel={strings.cancel}
        onCancel={onCancel}
        onConfirm={() => {
          if (pending) onConfirm(pending.file, "current");
        }}
      />
    );
  }

  return (
    <Modal open={!!pending} onDismiss={onCancel} labelledBy={titleId} describedBy={messageId}>
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {wording?.title ?? ""}
      </h2>
      <p id={messageId} className="mt-2 text-sm text-muted-foreground">
        {wording?.message ?? ""}
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel}>
          {strings.cancel}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (pending) onConfirm(pending.file, "current");
          }}
        >
          {strings.importIntoCurrent}
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            if (pending) onConfirm(pending.file, "new");
          }}
        >
          {strings.importIntoNew}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * A message with a Close button (an import refused, spec 06-persistence-sync §3); shown while
 * `message` is set.
 */
export function NoticeDialog({
  title,
  message,
  closeLabel,
  onClose,
}: {
  title: string;
  message: string | null;
  closeLabel: string;
  onClose: () => void;
}) {
  const titleId = useId();
  const messageId = useId();
  return (
    <Modal open={message !== null} onDismiss={onClose} labelledBy={titleId} describedBy={messageId}>
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {title}
      </h2>
      <p id={messageId} className="mt-2 break-words text-sm text-muted-foreground">
        {message}
      </p>
      <div className="mt-6 flex justify-end">
        <Button onClick={onClose}>{closeLabel}</Button>
      </div>
    </Modal>
  );
}

/** Clipboard API unavailable (e.g. plain-http origin): the link, selected, to copy by hand. */
export function ShareFallbackDialog({
  url,
  strings,
  onClose,
}: {
  url: string | null;
  strings: ShellStrings;
  onClose: () => void;
}) {
  const titleId = useId();
  const noteId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (url) inputRef.current?.select();
  }, [url]);
  return (
    <Modal
      open={!!url}
      onDismiss={onClose}
      labelledBy={titleId}
      describedBy={noteId}
      initialFocusRef={inputRef}
    >
      <h2 id={titleId} className="text-lg font-semibold text-foreground">
        {strings.copyLinkTitle}
      </h2>
      <input
        ref={inputRef}
        readOnly
        aria-label={strings.linkLabel}
        value={url ?? ""}
        onFocus={(e) => e.currentTarget.select()}
        className={cn(fieldInput, "mt-3 w-full font-mono")}
      />
      <p id={noteId} className="mt-2 text-sm text-muted-foreground">
        {strings.linkNote}
      </p>
      <div className="mt-6 flex justify-end">
        <Button onClick={onClose}>{strings.close}</Button>
      </div>
    </Modal>
  );
}
