<script lang="ts">
  /**
   * A message with a Close button (an import refused, spec 06-persistence-sync §3), as the React
   * shell's `NoticeDialog`; Escape, the backdrop and Close call `onclose`.
   */
  import { textButton } from "@/shell-common/dialogParts";
  import ModalDialog from "./ModalDialog.svelte";

  let {
    title,
    message,
    closeLabel,
    onclose,
  }: { title: string; message: string; closeLabel: string; onclose?: () => void } = $props();
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const messageId = `${uid}-message`;
</script>

<ModalDialog labelledBy={titleId} describedBy={messageId} ondismiss={() => onclose?.()}>
  <h2 id={titleId} class="text-lg font-semibold text-foreground">{title}</h2>
  <p id={messageId} class="mt-2 break-words text-sm text-muted-foreground">{message}</p>
  <div class="mt-6 flex justify-end">
    <button type="button" class={textButton()} onclick={() => onclose?.()}>{closeLabel}</button>
  </div>
</ModalDialog>
