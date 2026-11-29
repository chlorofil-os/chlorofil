<script lang="ts">
  /**
   * One list of notification channels of a target (`data-section` `channels` or
   * `workspace-channels`), as the React shell's `ChannelSection`: read when it mounts, each row
   * (`data-channel`, `data-channel-kind`, `data-channel-off`) with Edit (`data-channel-edit`),
   * Send test and Remove, then Add. `optional`: a list refused for access hides the section.
   * State: notifications.svelte.ts `useChannelSection`.
   */
  import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
  import type { Channel, Connector } from "@/core/notifications";
  import { toastAction } from "@/shell-common/classes";
  import type { ShellStrings } from "@/shell-common/strings";
  import { useChannelSection } from "./notifications.svelte";
  import AddChannel from "./AddChannel.svelte";
  import EditChannel from "./EditChannel.svelte";

  let {
    api,
    target,
    connectors,
    strings,
    heading,
    hint,
    empty,
    optional = false,
    onlist,
    onstatus,
    onfailure,
  }: {
    api: NotificationsApi;
    target: ChannelTarget;
    connectors: readonly Connector[];
    strings: ShellStrings;
    heading: string;
    hint?: string | undefined;
    empty: string;
    optional?: boolean;
    onlist?: (channels: readonly Channel[]) => void;
    onstatus?: (status: string) => void;
    onfailure?: (error: unknown) => void;
  } = $props();
  const section = useChannelSection({
    api,
    strings,
    target,
    connectors,
    optional,
    onList: (list) => onlist?.(list),
    onStatus: (status) => onstatus?.(status),
    onFailure: (error) => onfailure?.(error),
  });
  const name = target === "user" ? "channels" : "workspace-channels";
  const toggleEdit = (channel: Channel) => {
    section.editing = section.editing === channel.id ? null : channel.id;
  };
</script>

{#if !section.hidden}
  <section aria-label={heading} data-section={name}>
    <h3 class="text-sm font-semibold text-foreground">{heading}</h3>
    {#if hint}
      <p class="mt-1 text-xs text-muted-foreground">{hint}</p>
    {/if}
    {#if section.channels.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{empty}</p>
    {:else}
      <ul class="mt-2 flex flex-col gap-1">
        {#each section.channels as channel (channel.id)}
          <li
            aria-label={channel.title}
            data-channel={channel.id}
            data-channel-kind={channel.kind}
            data-channel-off={channel.enabled ? undefined : ""}
            class="flex flex-col gap-1 py-1"
          >
            <div class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate text-sm text-foreground">
                {channel.title}
                <span class="ml-2 text-xs text-muted-foreground">{channel.kind}</span>
                {#if !channel.enabled}
                  <span class="ml-2 text-xs text-muted-foreground">{strings.channelOff}</span>
                {/if}
              </span>
              <button
                type="button"
                data-channel-edit=""
                aria-expanded={section.editing === channel.id ? "true" : "false"}
                class={toastAction}
                onclick={() => toggleEdit(channel)}
              >
                {strings.editChannel}
              </button>
              <button type="button" class={toastAction} onclick={() => section.test(channel)}>
                {strings.testChannel}
              </button>
              <button type="button" class={toastAction} onclick={() => section.remove(channel)}>
                {strings.removeChannel}
              </button>
            </div>
            {#if section.editing === channel.id}
              <EditChannel
                {api}
                {target}
                {channel}
                connector={section.connectorOf(channel)}
                {strings}
                ondone={section.edited}
                onfailure={(error) => onfailure?.(error)}
              />
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if section.choices.length > 0}
      <AddChannel
        {api}
        {target}
        choices={section.choices}
        {strings}
        onadded={() => section.reload()}
        onfailure={(error) => onfailure?.(error)}
      />
    {/if}
  </section>
{/if}
