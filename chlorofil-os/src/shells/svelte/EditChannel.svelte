<script lang="ts">
  /**
   * A channel's edit form (`data-edit-channel`), as the React shell's `EditChannel`: its title,
   * Deliver to this channel (`data-channel-enabled`) and, for a `form` connector, its config fields
   * filled from the listed config; a secret field shows empty (`secretKept`) and is sent only when
   * typed. Save (`data-channel-save`) sends the patch, validated first; Cancel closes. State:
   * notifications.svelte.ts `useEditChannel`.
   */
  import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
  import type { Channel, Connector } from "@/core/notifications";
  import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
  import type { ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { useEditChannel } from "./notifications.svelte";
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
  const form = useEditChannel(
    api,
    target,
    channel,
    connector,
    (saved) => ondone?.(saved),
    (error) => onfailure?.(error),
  );
  const setTitle = (event: Event) => {
    form.title = inputValue(event);
  };
  const setEnabled = (event: Event) => {
    form.enabled = inputChecked(event);
  };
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
    <input class={fieldInput} value={form.title} maxlength="100" oninput={setTitle} />
  </label>
  <label class="flex items-center gap-2 text-sm text-foreground">
    <input
      type="checkbox"
      class={fieldCheckbox}
      data-channel-enabled=""
      checked={form.enabled}
      onchange={setEnabled}
    />
    {strings.channelEnabled}
  </label>
  {#each form.fields as field (field.name)}
    <ChannelFieldInput
      {field}
      value={form.values[field.name]}
      error={form.tried ? form.errors[field.name] : undefined}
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
