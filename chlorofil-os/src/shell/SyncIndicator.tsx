import { useSyncStatus } from "@/bindings/react";
import { resolveIcon } from "@/components/icons";
import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import type { ShellStrings } from "@/shell-common/strings";
import { syncStatusView } from "@/shell-common/workspaceMenuEntries";

/**
 * Save and sync status (spec 06-persistence-sync §1.1) as text; "N conflicts" is a button that
 * opens the conflict dialog.
 */
export function SyncIndicator({
  strings,
  className,
  onConflicts,
}: {
  strings: ShellStrings;
  className: string;
  onConflicts: () => void;
}) {
  const { status, text, icon, alert } = syncStatusView(strings, useSyncStatus());
  const Icon = resolveIcon(icon);
  const content = (
    <>
      <Icon size={14} aria-hidden="true" className={cn("shrink-0", alert && "text-primary")} />
      {text}
    </>
  );
  const classes = cn(syncStatusLine, className);
  if (status.state !== "conflict") return <div className={classes}>{content}</div>;
  return (
    <button
      type="button"
      className={cn(classes, "rounded-sm px-1.5 py-1", hoverSurface, focusRing)}
      onClick={onConflicts}
    >
      {content}
    </button>
  );
}
