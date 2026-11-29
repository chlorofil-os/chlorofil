/**
 * One list of notification channels of a target (`data-section` `channels` or
 * `workspace-channels`), as the React shell's `ChannelSection`: read when it mounts, each row
 * (`data-channel`, `data-channel-kind`, `data-channel-off`) with Edit (`data-channel-edit`), Send
 * test and Remove, then Add. `optional`: a list refused for access hides the section. State:
 * notifications.ts `useChannelSection`.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
import type { Channel, Connector } from "@/core/notifications";
import { toastAction } from "@/shell-common/classes";
import type { ShellStrings } from "@/shell-common/strings";
import { KeyedFor } from "./dom";
import { useChannelSection } from "./notifications";
import { AddChannel } from "./AddChannel";
import { EditChannel } from "./EditChannel";

export function ChannelSection(props: {
  api: NotificationsApi;
  target: ChannelTarget;
  connectors: readonly Connector[];
  strings: ShellStrings;
  heading: string;
  hint?: string | undefined;
  empty: string;
  optional?: boolean | undefined;
  onList?: ((channels: readonly Channel[]) => void) | undefined;
  onStatus: (status: string) => void;
  onFailure: (error: unknown) => void;
}): JSX.Element {
  const strings = props.strings;
  const failed = (error: unknown) => {
    props.onFailure(error);
  };
  const section = useChannelSection({
    api: props.api,
    strings,
    target: props.target,
    connectors: props.connectors,
    optional: props.optional ?? false,
    onList: (list) => props.onList?.(list),
    onStatus: (status) => {
      props.onStatus(status);
    },
    onFailure: failed,
  });
  const name = props.target === "user" ? "channels" : "workspace-channels";
  const toggleEdit = (channel: Channel) => {
    section.editing = section.editing === channel.id ? null : channel.id;
  };
  return (
    <Show when={!section.hidden}>
      <section aria-label={props.heading} data-section={name}>
        <h3 class="text-sm font-semibold text-foreground">{props.heading}</h3>
        <Show when={props.hint}>
          <p class="mt-1 text-xs text-muted-foreground">{props.hint}</p>
        </Show>
        <Show
          when={section.channels.length > 0}
          fallback={<p class="mt-2 text-sm text-muted-foreground">{props.empty}</p>}
        >
          <ul class="mt-2 flex flex-col gap-1">
            <KeyedFor each={section.channels} by={(channel) => channel.id}>
              {(channel) => (
                <li
                  aria-label={channel().title}
                  data-channel={channel().id}
                  data-channel-kind={channel().kind}
                  data-channel-off={channel().enabled ? undefined : ""}
                  class="flex flex-col gap-1 py-1"
                >
                  <div class="flex items-center gap-2">
                    <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                      {channel().title}
                      <span class="ml-2 text-xs text-muted-foreground">{channel().kind}</span>
                      <Show when={!channel().enabled}>
                        <span class="ml-2 text-xs text-muted-foreground">{strings.channelOff}</span>
                      </Show>
                    </span>
                    <button
                      type="button"
                      data-channel-edit=""
                      aria-expanded={section.editing === channel().id ? "true" : "false"}
                      class={toastAction}
                      on:click={() => {
                        toggleEdit(channel());
                      }}
                    >
                      {strings.editChannel}
                    </button>
                    <button
                      type="button"
                      class={toastAction}
                      on:click={() => {
                        section.test(channel());
                      }}
                    >
                      {strings.testChannel}
                    </button>
                    <button
                      type="button"
                      class={toastAction}
                      on:click={() => {
                        section.remove(channel());
                      }}
                    >
                      {strings.removeChannel}
                    </button>
                  </div>
                  <Show when={section.editing === channel().id}>
                    <EditChannel
                      api={props.api}
                      target={props.target}
                      channel={channel()}
                      connector={section.connectorOf(channel())}
                      strings={strings}
                      onDone={section.edited}
                      onFailure={failed}
                    />
                  </Show>
                </li>
              )}
            </KeyedFor>
          </ul>
        </Show>
        <Show when={section.choices.length > 0}>
          <AddChannel
            api={props.api}
            target={props.target}
            choices={section.choices}
            strings={strings}
            onAdded={() => {
              section.reload();
            }}
            onFailure={failed}
          />
        </Show>
      </section>
    </Show>
  );
}
