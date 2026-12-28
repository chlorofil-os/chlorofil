<script lang="ts">
  /**
   * The copy-link fallback (spec 06-persistence-sync §9.3), as the React shell's
   * `ShareFallbackDialog`: the clipboard API is unavailable (a plain-http origin), so the link
   * shows selected in a read-only input to copy by hand, with Close.
   */
  import { cn } from "@/lib/cn";
  import { fieldInput } from "@/shell-common/classes";
  import type { ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { selectInput } from "@/shell-common/inputEvents";
  import ModalDialog from "./ModalDialog.svelte";

  let { url, strings, onclose }: { url: string; strings: ShellStrings; onclose?: () => void } =
    $props();
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const noteId = `${uid}-note`;
  let input: HTMLInputElement | undefined = $state();
  const focusLink = () => {
    input?.select();
    return input;
  };
</script>

<ModalDialog
  labelledBy={titleId}
  describedBy={noteId}
  initialFocus={focusLink}
  ondismiss={() => onclose?.()}
>
  <h2 id={titleId} class="text-lg font-semibold text-foreground">{strings.copyLinkTitle}</h2>
  <input
    bind:this={input}
    readonly
    aria-label={strings.linkLabel}
    value={url}
    class={cn(fieldInput, "mt-3 w-full font-mono")}
    onfocus={selectInput}
  />
  <p id={noteId} class="mt-2 text-sm text-muted-foreground">{strings.linkNote}</p>
  <div class="mt-6 flex justify-end">
    <button type="button" class={textButton()} onclick={() => onclose?.()}>{strings.close}</button>
  </div>
</ModalDialog>
