<script lang="ts">
  /**
   * The bell (spec 05-shell §5.3), as the React shell's `InboxButton`: left of `[⋯]` while the
   * backend offers notifications, the unread count over it (`data-inbox-count`) and in its label;
   * it opens the inbox (`ui.inbox.open`).
   */
  import { bellCount } from "@/shell-common/classes";
  import { callUi } from "@/shell-common/controller";
  import type { InboxModel } from "@/shell-common/notifications";
  import { useBell, useInbox } from "./notices.svelte";
  import type { SvelteShell } from "./shell";
  import IconButton from "./IconButton.svelte";

  let { shell, inbox }: { shell: SvelteShell; inbox: InboxModel } = $props();
  const { context } = shell;
  const bell = useBell(useInbox(inbox), context.config.strings);
  const open = () => void callUi(context, "ui.inbox.open", {});
</script>

<span class="relative inline-flex shrink-0">
  <IconButton
    icon="bell"
    label={bell.label}
    resolver={shell.iconResolver}
    data-inbox-button=""
    onclick={open}
  />
  {#if bell.count !== null}
    <span aria-hidden="true" data-inbox-count={bell.unread} class={bellCount}>{bell.count}</span>
  {/if}
</span>
