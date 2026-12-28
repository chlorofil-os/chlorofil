import type { HTMLAttributes } from "react";
import { useSyncStatus } from "@/bindings/react";
import { resolveIcon } from "@/components/icons";
import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { type ShellStrings, syncStatusText } from "@/shell-common/strings";
import { SYNC_STATUS_ICONS } from "@/shell-common/workspaceMenu";

/**
 * Save and sync status (spec 06-persistence-sync §1.1) as text; "N conflicts" is a button that
 * opens the conflict dialog when `onConflicts` is given.
 */
export function SyncIndicator({
  strings,
  className,
  onConflicts,
  ...rest
}: { strings: ShellStrings; onConflicts?: () => void } & HTMLAttributes<HTMLDivElement>) {
  const status = useSyncStatus();
  const Icon = resolveIcon({ name: SYNC_STATUS_ICONS[status.state] });
  const alert = status.state === "error" || status.state === "conflict";
  const content = (
    <>
      <Icon size={14} aria-hidden="true" className={cn("shrink-0", alert && "text-primary")} />
      {syncStatusText(strings, status)}
    </>
  );
  const classes = cn(syncStatusLine, className);
  if (status.state === "conflict" && onConflicts) {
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
  return (
    <div {...rest} className={classes}>
      {content}
    </div>
  );
}
