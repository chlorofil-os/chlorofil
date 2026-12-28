/**
 * A confirmation (spec 05-shell §4.6), as the React shell's `ConfirmDialog`: title, message, the
 * children's details, Cancel (the default, focused button) and the confirm button, in the
 * `destructive` token for a permanent delete. Escape, the backdrop and Cancel call `onCancel`.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX } from "solid-js";
import { textButton } from "@/shell-common/dialogParts";
import { ModalDialog } from "./ModalDialog";

export function ConfirmDialog(props: {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string | undefined;
  destructive?: boolean | undefined;
  confirmAnswer?: string | undefined;
  extraActions?: JSX.Element;
  onCancel: () => void;
  onConfirm: () => void;
  children?: JSX.Element;
}): JSX.Element {
  const titleId = createUniqueId();
  const messageId = createUniqueId();
  let cancelButton: HTMLButtonElement | undefined;
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={messageId}
      initialFocus={() => cancelButton}
      onDismiss={() => {
        props.onCancel();
      }}
    >
      <h2 id={titleId} class="text-lg font-semibold text-foreground">
        {props.title}
      </h2>
      <p id={messageId} class="mt-2 text-sm text-muted-foreground">
        {props.message}
      </p>
      {props.children}
      <div class="mt-6 flex flex-wrap justify-end gap-2">
        <button
          ref={cancelButton}
          type="button"
          class={textButton()}
          on:click={() => {
            props.onCancel();
          }}
        >
          {props.cancelLabel ?? "Cancel"}
        </button>
        <button
          type="button"
          data-confirm-answer={props.confirmAnswer}
          class={textButton(props.destructive ? "destructive" : "primary")}
          on:click={() => {
            props.onConfirm();
          }}
        >
          {props.confirmLabel}
        </button>
        {props.extraActions}
      </div>
    </ModalDialog>
  );
}
