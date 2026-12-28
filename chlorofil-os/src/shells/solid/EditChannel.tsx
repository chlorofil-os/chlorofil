/**
 * A channel's edit form (`data-edit-channel`), as the React shell's `EditChannel`: its title,
 * Deliver to this channel (`data-channel-enabled`) and, for a `form` connector, its config fields
 * filled from the listed config; a secret field shows empty (`secretKept`) and is sent only when
 * typed. Save (`data-channel-save`) sends the patch, validated first; Cancel closes. State:
 * notifications.ts `useEditChannel`.
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX } from "solid-js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { useEditChannel } from "./notifications";
import { ChannelFieldInput } from "./ChannelFieldInput";

export function EditChannel(props: {
  api: NotificationsApi;
  target: ChannelTarget;
  channel: Channel;
  connector?: Connector | undefined;
  strings: ShellStrings;
  onDone: (saved: Channel | null) => void;
  onFailure: (error: unknown) => void;
}): JSX.Element {
  const strings = props.strings;
  const form = useEditChannel(
    props.api,
    props.target,
    props.channel,
    props.connector,
    (saved) => {
      props.onDone(saved);
    },
    (error) => {
      props.onFailure(error);
    },
  );
  return (
    <form
      novalidate
      data-edit-channel={props.channel.id}
      class="flex flex-col gap-2 rounded-md border border-border p-3"
      on:submit={(event) => {
        event.preventDefault();
        form.submit();
      }}
    >
      <label class="flex flex-col gap-1 text-xs text-muted-foreground">
        {strings.channelName}
        <input
          class={fieldInput}
          value={form.title}
          maxlength="100"
          on:input={(event) => {
            form.title = inputValue(event);
          }}
        />
      </label>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          class={fieldCheckbox}
          data-channel-enabled=""
          checked={form.enabled}
          on:change={(event) => {
            form.enabled = inputChecked(event);
          }}
        />
        {strings.channelEnabled}
      </label>
      <For each={form.fields}>
        {(field) => (
          <ChannelFieldInput
            field={field}
            value={form.values[field.name]}
            error={form.tried ? form.errors[field.name] : undefined}
            strings={strings}
            placeholder={form.secrets.has(field.name) ? strings.secretKept : undefined}
            onChange={(value) => {
              form.setValue(field.name, value);
            }}
          />
        )}
      </For>
      <div class="flex gap-2">
        <button type="submit" class={textButton("primary")} data-channel-save="">
          {strings.saveChannel}
        </button>
        <button
          type="button"
          class={textButton()}
          on:click={() => {
            props.onDone(null);
          }}
        >
          {strings.cancelEdit}
        </button>
      </div>
    </form>
  );
}
