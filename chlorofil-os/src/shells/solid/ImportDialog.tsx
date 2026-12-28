/**
 * The import's confirmation (spec 06-persistence-sync §3), as the React shell's `ImportDialog`:
 * with one workspace a confirmation replacing it; with more than one (decision 108) Cancel,
 * "Replace current workspace" and "Import as new workspace". `onConfirm` gets where it goes.
 *
 * @jsxImportSource solid-js
 */
import { createMemo, createUniqueId, type JSX, Show } from "solid-js";
import { importConfirm, type PendingImport } from "@/shell-common/dialogs";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { ConfirmDialog } from "./ConfirmDialog";
import { ModalDialog } from "./ModalDialog";

export function ImportDialog(props: {
  pending: PendingImport;
  strings: ShellStrings;
  hasDirectory?: boolean | undefined;
  onCancel: () => void;
  onConfirm: (into: "new" | "current") => void;
}): JSX.Element {
  const wording = createMemo(() => importConfirm(props.strings, props.pending));
  const titleId = createUniqueId();
  const messageId = createUniqueId();
  const cancel = () => {
    props.onCancel();
  };
  return (
    <Show
      when={props.hasDirectory}
      fallback={
        <ConfirmDialog
          title={wording().title}
          message={wording().message}
          confirmLabel={wording().confirmLabel}
          cancelLabel={props.strings.cancel}
          onCancel={cancel}
          onConfirm={() => {
            props.onConfirm("current");
          }}
        />
      }
    >
      <ModalDialog labelledBy={titleId} describedBy={messageId} onDismiss={cancel}>
        <h2 id={titleId} class="text-lg font-semibold text-foreground">
          {wording().title}
        </h2>
        <p id={messageId} class="mt-2 text-sm text-muted-foreground">
          {wording().message}
        </p>
        <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button type="button" class={textButton()} on:click={cancel}>
            {props.strings.cancel}
          </button>
          <button
            type="button"
            class={textButton()}
            on:click={() => {
              props.onConfirm("current");
            }}
          >
            {props.strings.importIntoCurrent}
          </button>
          <button
            type="button"
            class={textButton("primary")}
            on:click={() => {
              props.onConfirm("new");
            }}
          >
            {props.strings.importIntoNew}
          </button>
        </div>
      </ModalDialog>
    </Show>
  );
}
