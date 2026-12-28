/**
 * A message with a Close button (an import refused, spec 06-persistence-sync §3), as the React
 * shell's `NoticeDialog`; Escape, the backdrop and Close call `onClose`.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, type JSX } from "solid-js";
import { textButton } from "@/shell-common/dialogParts";
import { ModalDialog } from "./ModalDialog";

export function NoticeDialog(props: {
  title: string;
  message: string;
  closeLabel: string;
  onClose: () => void;
}): JSX.Element {
  const titleId = createUniqueId();
  const messageId = createUniqueId();
  const close = () => {
    props.onClose();
  };
  return (
    <ModalDialog labelledBy={titleId} describedBy={messageId} onDismiss={close}>
      <h2 id={titleId} class="text-lg font-semibold text-foreground">
        {props.title}
      </h2>
      <p id={messageId} class="mt-2 break-words text-sm text-muted-foreground">
        {props.message}
      </p>
      <div class="mt-6 flex justify-end">
        <button type="button" class={textButton()} on:click={close}>
          {props.closeLabel}
        </button>
      </div>
    </ModalDialog>
  );
}
