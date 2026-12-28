<script lang="ts">
  /**
   * Add a channel (channelsController.ts): the connector, then its generated form, or Connect for
   * an OAuth connector (the browser goes to the backend's flow).
   */
  import type { ChannelTarget, NotificationsApi } from "@/core/browser/services";
  import type { Connector } from "@/core/notifications";
  import { fieldInput, fieldSelect } from "@/shell-common/classes";
  import { fill, type ShellStrings } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue } from "@/shell-common/inputEvents";
  import { controllerState } from "@/bindings/svelte";
  import { createAddChannel } from "@/shell-common/channelsController";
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
  const form = createAddChannel({
    api,
    target,
    choices,
    onAdded: () => onadded?.(),
    onFailure: (error) => onfailure?.(error),
  });
  const snapshot = controllerState(form);
  const view = $derived(snapshot.current);
  const uid = $props.id();
  const kindId = `${uid}-kind`;
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    form.submit();
  };
</script>

{#if view.connector}
  {@const connector = view.connector}
  <div data-add-channel="" class="mt-3 flex flex-col gap-2 rounded-md border border-border p-3">
    <label for={kindId} class="text-xs text-muted-foreground">{strings.channelKind}</label>
    <select
      id={kindId}
      class={fieldSelect}
      value={connector.kind}
      onchange={(event) => form.chooseKind(inputValue(event))}
    >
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
            value={view.title}
            maxlength="100"
            placeholder={connector.title}
            oninput={(event) => form.setTitle(inputValue(event))}
          />
        </label>
        {#each view.fields as field (`${connector.kind}:${field.name}`)}
          <ChannelFieldInput
            {field}
            value={view.values[field.name]}
            error={view.errors[field.name]}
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
