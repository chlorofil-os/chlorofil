<script lang="ts">
  /**
   * A channel's edit form (channelsController.ts): its title, Deliver to this channel and, for a
   * `form` connector, its config fields; a secret field shows empty and is sent only when typed.
   */
  import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
  import type { Channel, Connector } from "@/core/notifications";
  import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
  import type { ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { controllerState } from "@/bindings/svelte";
  import { createEditChannel } from "@/shell-common/channelsController";
  import ChannelFieldInput from "./ChannelFieldInput.svelte";

  let {
    api,
    target,
    channel,
    connector,
    strings,
    ondone,
    onfailure,
  }: {
    api: NotificationsApi;
    target: ChannelTarget;
    channel: Channel;
    connector?: Connector | undefined;
    strings: ShellStrings;
    ondone?: (saved: Channel | null) => void;
    onfailure?: (error: unknown) => void;
  } = $props();
  const form = createEditChannel({
    api,
    target,
    channel,
    connector,
    onDone: (saved) => ondone?.(saved),
    onFailure: (error) => onfailure?.(error),
  });
  const snapshot = controllerState(form);
  const view = $derived(snapshot.current);
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    form.submit();
  };
</script>

<form
  novalidate
  data-edit-channel={channel.id}
  class="flex flex-col gap-2 rounded-md border border-border p-3"
  onsubmit={submit}
>
  <label class="flex flex-col gap-1 text-xs text-muted-foreground">
    {strings.channelName}
    <input
      class={fieldInput}
      value={view.title}
      maxlength="100"
      oninput={(event) => form.setTitle(inputValue(event))}
    />
  </label>
  <label class="flex items-center gap-2 text-sm text-foreground">
    <input
      type="checkbox"
      class={fieldCheckbox}
      data-channel-enabled=""
      checked={view.enabled}
      onchange={(event) => form.setEnabled(inputChecked(event))}
    />
    {strings.channelEnabled}
  </label>
  {#each view.fields as field (field.name)}
    <ChannelFieldInput
      {field}
      value={view.values[field.name]}
      error={view.errors[field.name]}
      {strings}
      placeholder={form.secrets.has(field.name) ? strings.secretKept : undefined}
      onchange={(value) => form.setValue(field.name, value)}
    />
  {/each}
  <div class="flex gap-2">
    <button type="submit" class={textButton("primary")} data-channel-save="">
      {strings.saveChannel}
    </button>
    <button type="button" class={textButton()} onclick={() => ondone?.(null)}>
      {strings.cancelEdit}
    </button>
  </div>
</form>
