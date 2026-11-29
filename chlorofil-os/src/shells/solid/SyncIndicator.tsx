/**
 * The save and sync status in the `classic` top bar (spec 05-shell §1.2, 06-persistence-sync
 * §1.1), as the React shell's `SyncIndicator`: "Saved", "Syncing…", "Offline — N changes pending",
 * "N conflicts" or "Not saved", text with its icon; "N conflicts" is a button that opens the
 * conflict dialog.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
import type { SolidShell } from "./shell";
import { useSyncStatus } from "./workspaceMenu";
import { Icon } from "./Icon";

const LINE = cn(syncStatusLine, "shrink-0 gap-1.5");

export function SyncIndicator(props: { shell: SolidShell }): JSX.Element {
  const { shell } = props;
  const sync = useSyncStatus(shell);
  return (
    <Show
      when={sync().status.state === "conflict"}
      fallback={
        <div class={LINE}>
          <Icon
            icon={sync().icon}
            px={14}
            iconClass={cn("shrink-0", sync().alert && "text-primary")}
            resolver={shell.iconResolver}
          />
          {sync().text}
        </div>
      }
    >
      <button
        type="button"
        class={cn(LINE, "rounded-sm px-1.5 py-1", hoverSurface, focusRing)}
        on:click={() => {
          shell.dialogs.showConflicts();
        }}
      >
        <Icon
          icon={sync().icon}
          px={14}
          iconClass="shrink-0 text-primary"
          resolver={shell.iconResolver}
        />
        {sync().text}
      </button>
    </Show>
  );
}
