/**
 * A channel's edit form (channelsController.ts): its title, Deliver to this channel and, for a
 * `form` connector, its config fields; a secret field shows empty and is sent only when typed.
 *
 * @jsxImportSource solid-js
 */
import { For, type JSX, untrack } from "solid-js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { fieldCheckbox, fieldInput } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputChecked, inputValue } from "@/shell-common/inputEvents";
import { useControllerSnapshot } from "@/bindings/solid";
import { createEditChannel } from "@/shell-common/channelsController";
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
  const form = untrack(() =>
    createEditChannel({
      api: props.api,
      target: props.target,
      channel: props.channel,
      connector: props.connector,
      onDone: (saved) => {
        props.onDone(saved);
      },
      onFailure: (error) => {
        props.onFailure(error);
      },
    }),
  );
  const view = useControllerSnapshot(form);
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
          value={view().title}
          maxlength="100"
          on:input={(event) => {
            form.setTitle(inputValue(event));
          }}
        />
      </label>
      <label class="flex items-center gap-2 text-sm text-foreground">
        <input
          type="checkbox"
          class={fieldCheckbox}
          data-channel-enabled=""
          checked={view().enabled}
          on:change={(event) => {
            form.setEnabled(inputChecked(event));
          }}
        />
        {strings.channelEnabled}
      </label>
      <For each={view().fields}>
        {(field) => (
          <ChannelFieldInput
            field={field}
            value={view().values[field.name]}
            error={view().errors[field.name]}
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
