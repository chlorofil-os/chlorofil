/**
 * The conflict dialog (spec 06-persistence-sync §7), as the React shell's `ConflictDialog`, what
 * the dialog queue's `conflicts` slot opens ("N conflicts" in the workspace menu and the top bar):
 * per card its title, the fields changed on both sides, "Keep mine" (the local values replace the
 * server's) and "Keep theirs" (the server's stay). Closing keeps theirs for every card still
 * listed; it calls `onClose` itself once the list is empty (banners.ts `useConflicts`).
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX, Show } from "solid-js";
import { fill } from "@/shell-common/strings";
import { useConflicts } from "./banners";
import { textButton } from "@/shell-common/dialogParts";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { ModalDialog } from "./ModalDialog";

export function ConflictDialog(props: { shell: SolidShell; onClose?: () => void }): JSX.Element {
  const { shell, onClose } = props;
  const { strings } = shell.context.config;
  const state = useConflicts(shell, () => onClose?.());
  const titleId = createUniqueId();
  const bodyId = createUniqueId();

  return (
    <Show when={state.conflicts().length > 0}>
      <ModalDialog labelledBy={titleId} describedBy={bodyId} onDismiss={state.dismiss}>
        <h2 id={titleId} class="text-lg font-semibold text-foreground">
          {strings.conflictTitle}
        </h2>
        <p id={bodyId} class="mt-2 text-sm text-muted-foreground">
          {strings.conflictBody}
        </p>
        <ul class="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
          <KeyedFor each={state.conflicts()} by={(conflict) => conflict.id}>
            {(conflict) => (
              <li
                aria-label={conflict().title}
                class="flex items-center gap-3 rounded-md border border-border p-3"
              >
                <div class="min-w-0 flex-1">
                  <div class="truncate text-sm font-medium text-foreground">{conflict().title}</div>
                  <div class="truncate text-xs text-muted-foreground">
                    {fill(strings.conflictFields, { fields: conflict().fields.join(", ") })}
                  </div>
                </div>
                <button
                  type="button"
                  class={textButton()}
                  on:click={() => state.keep(conflict().id, "mine")}
                >
                  {strings.keepMine}
                </button>
                <button
                  type="button"
                  class={textButton("primary")}
                  on:click={() => state.keep(conflict().id, "theirs")}
                >
                  {strings.keepTheirs}
                </button>
              </li>
            )}
          </KeyedFor>
        </ul>
        <div class="mt-6 flex justify-end">
          <button type="button" class={textButton()} on:click={state.dismiss}>
            {strings.close}
          </button>
        </div>
      </ModalDialog>
    </Show>
  );
}
