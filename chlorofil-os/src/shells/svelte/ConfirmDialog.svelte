<script lang="ts">
  /**
   * A confirmation (spec 05-shell §4.6), as the React shell's `ConfirmDialog`: title, message,
   * the `children` details, Cancel (the default, focused button) and the confirm button, in the
   * `destructive` token for a permanent delete. Escape, the backdrop and Cancel call `oncancel`.
   */
  import type { Snippet } from "svelte";
  import { textButton } from "@/shell-common/dialogParts";
  import ModalDialog from "./ModalDialog.svelte";

  let {
    title,
    message,
    confirmLabel,
    cancelLabel = "Cancel",
    destructive = false,
    confirmAnswer,
    oncancel,
    onconfirm,
    actions,
    children,
  }: {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel?: string;
    destructive?: boolean;
    confirmAnswer?: string;
    oncancel?: () => void;
    onconfirm?: () => void;
    actions?: Snippet;
    children?: Snippet;
  } = $props();
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const messageId = `${uid}-message`;
  let cancelButton: HTMLButtonElement | undefined = $state();
</script>

<ModalDialog
  labelledBy={titleId}
  describedBy={messageId}
  initialFocus={() => cancelButton}
  ondismiss={() => oncancel?.()}
>
  <h2 id={titleId} class="text-lg font-semibold text-foreground">{title}</h2>
  <p id={messageId} class="mt-2 text-sm text-muted-foreground">{message}</p>
  {@render children?.()}
  <div class="mt-6 flex flex-wrap justify-end gap-2">
    <button bind:this={cancelButton} type="button" class={textButton()} onclick={() => oncancel?.()}>
      {cancelLabel}
    </button>
    <button
      type="button"
      data-confirm-answer={confirmAnswer}
      class={textButton(destructive ? "destructive" : "primary")}
      onclick={() => onconfirm?.()}
    >
      {confirmLabel}
    </button>
    {@render actions?.()}
  </div>
</ModalDialog>
