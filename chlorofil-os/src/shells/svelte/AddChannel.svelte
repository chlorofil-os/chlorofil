<script lang="ts">
  /**
   * Add a channel (`data-add-channel`), as the React shell's `AddChannel`: the connector, then its
   * generated form (a form connector, validated against its `configSchema` before it is sent) or
   * Connect (`data-connect`, an OAuth connector: the browser goes to the backend's flow). State:
   * notifications.svelte.ts `useAddChannel`.
   */
  import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
  import type { Connector } from "@/core/notifications";
  import { fieldInput, fieldSelect } from "@/shell-common/classes";
  import { fill, type ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import { useAddChannel } from "./notifications.svelte";
  import ChannelFieldInput from "./ChannelFieldInput.svelte";

  let {
    api,
    target,
    choices,
    strings,
    onadded,
    onfailure,
  }: {
    api: NotificationsApi;
    target: ChannelTarget;
    choices: readonly Connector[];
    strings: ShellStrings;
    onadded?: () => void;
    onfailure?: (error: unknown) => void;
  } = $props();
  const form = useAddChannel(
    api,
    target,
    choices,
    () => onadded?.(),
    (error) => onfailure?.(error),
  );
  const uid = $props.id();
  const kindId = `${uid}-kind`;
  const chooseKind = (event: Event) => form.chooseKind(inputValue(event));
  const setTitle = (event: Event) => {
    form.title = inputValue(event);
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    form.submit();
  };
</script>

{#if form.connector}
  {@const connector = form.connector}
  <div data-add-channel="" class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3">
    <label for={kindId} class="text-xs text-muted-foreground">{strings.channelKind}</label>
    <select id={kindId} class={fieldSelect} value={connector.kind} onchange={chooseKind}>
      {#each choices as choice (choice.kind)}
        <option value={choice.kind}>{choice.title}</option>
      {/each}
    </select>
    {#if connector.connect === "oauth"}
      <div>
        <button
          type="button"
          class={textButton("primary")}
          data-connect={connector.kind}
          onclick={() => form.connect()}
        >
          {fill(strings.connectChannel, { title: connector.title })}
        </button>
      </div>
    {:else}
      <form novalidate class="flex flex-col gap-2" onsubmit={submit}>
        <label class="flex flex-col gap-1 text-xs text-muted-foreground">
          {strings.channelName}
          <input
            class={fieldInput}
            value={form.title}
            maxlength="100"
            placeholder={connector.title}
            oninput={setTitle}
          />
        </label>
        {#each form.fields as field (`${connector.kind}:${field.name}`)}
          <ChannelFieldInput
            {field}
            value={form.values[field.name]}
            error={form.tried ? form.errors[field.name] : undefined}
            {strings}
            onchange={(value) => form.setValue(field.name, value)}
          />
        {/each}
        <div>
          <button type="submit" class={textButton("primary")}>{strings.addChannel}</button>
        </div>
      </form>
    {/if}
  </div>
{/if}
