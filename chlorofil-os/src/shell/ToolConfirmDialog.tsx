import { useState } from "react";
import type { CardId, ConfirmAnswer, ConfirmRequest } from "@/core";
import { Button, ConfirmDialog } from "@/components/ui";
import { focusRing, scrollArea } from "@/shell-common/classes";
import { confirmText } from "@/shell-common/confirm";
import type { ShellStrings } from "@/shell-common/strings";
import { cn } from "@/lib/cn";

/**
 * The command registry's confirmation dialog (spec 07-commands §4): tool title, caller, target card
 * number (where `showNumber` allows it) and title, and behind a "Details" disclosure (closed for
 * each new request) the arguments as formatted JSON, strings cut at 200 characters with a "Show
 * all" toggle. Cancel is the default button; closing in any other way declines. Every word comes
 * from the shell's `strings` (`allow`, `allowSession`, `allowAlways`, `cancel`, `confirmDetails`,
 * `showAll`, `showLess`, and through shell-common/confirm.ts the title and sentence).
 */
export function ToolConfirmDialog({
  request,
  strings,
  showNumber,
  onClose,
}: {
  request: ConfirmRequest | null;
  strings: ShellStrings;
  showNumber: (id: CardId) => boolean;
  onClose: (confirmed: ConfirmAnswer) => void;
}) {
  const [showAllFor, setShowAllFor] = useState<ConfirmRequest | null>(null);
  const showAll = !!request && showAllFor === request;
  const [detailsFor, setDetailsFor] = useState<ConfirmRequest | null>(null);
  const detailsOpen = !!request && detailsFor === request;
  const text = request ? confirmText(strings, request, showNumber) : null;
  const full = text?.full ?? "";
  const short = text?.short ?? "";

  return (
    <ConfirmDialog
      open={!!request}
      title={text?.title ?? ""}
      message={text?.message ?? ""}
      confirmLabel={strings.allow}
      cancelLabel={strings.cancel}
      confirmAnswer="once"
      onConfirm={() => onClose(true)}
      onCancel={() => onClose(false)}
      extraActions={
        request?.remember ? (
          <>
            <Button data-confirm-answer="session" onClick={() => onClose("session")}>
              {strings.allowSession}
            </Button>
            <Button data-confirm-answer="always" onClick={() => onClose("always")}>
              {strings.allowAlways}
            </Button>
          </>
        ) : undefined
      }
    >
      <details
        open={detailsOpen}
        onToggle={(e) => setDetailsFor(e.currentTarget.open ? request : null)}
        className="mt-3"
      >
        <summary
          className={cn(
            "w-fit cursor-pointer rounded-sm text-xs text-muted-foreground hover:text-foreground",
            focusRing,
          )}
        >
          {strings.confirmDetails}
        </summary>
        <pre
          className={cn(
            "mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-sm border border-border bg-background p-3 font-mono text-xs text-foreground",
            scrollArea,
          )}
        >
          {showAll ? full : short}
        </pre>
        {full !== short ? (
          <button
            type="button"
            onClick={() => setShowAllFor(showAll ? null : request)}
            className={cn("mt-1 rounded-sm text-xs text-primary hover:underline", focusRing)}
          >
            {showAll ? strings.showLess : strings.showAll}
          </button>
        ) : null}
      </details>
    </ConfirmDialog>
  );
}
