<script lang="ts">
  /**
   * The Notifications settings sheet (spec 05-shell §5, decision 126;
   * notificationSettingsController.ts): the user's channels; the workspace's for an owner of the
   * root, or below L4 (no roles) while the backend lists them; the preferences; the watched cards;
   * push on this device.
   */
  import { onMount } from "svelte";
  import type { NotificationsApi } from "@/core/browser/services";
  import { preferenceKinds, preferenceOf } from "@/core/notifications";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { kindLabel } from "@/shell-common/notifications";
  import {
    createNotificationSettingsController,
    DIGESTS,
  } from "@/shell-common/notificationSettingsController";
  import type { SvelteShell } from "./shell";
  import ChannelSection from "./ChannelSection.svelte";
  import ModalDialog from "./ModalDialog.svelte";
  import WatchingList from "./WatchingList.svelte";

  let {
    shell,
    api,
    seenKinds = [],
    onclose,
  }: {
    shell: SvelteShell;
    api: NotificationsApi;
    seenKinds?: readonly string[];
    onclose?: () => void;
  } = $props();
  const { strings } = shell.context.config;
  const settings = createNotificationSettingsController(shell.context, api);
  onMount(() => controllerStart(settings));
  const snapshot = controllerState(settings);
  const view = $derived(snapshot.current);
  const kinds = $derived(preferenceKinds(view.prefs, seenKinds));
  const uid = $props.id();
  const titleId = `${uid}-title`;
</script>

<ModalDialog
  labelledBy={titleId}
  panelClass="flex max-h-[85vh] !max-w-2xl flex-col gap-4 overflow-hidden"
  ondismiss={() => onclose?.()}
>
  <h2 id={titleId} class="text-lg font-semibold text-foreground">
    {strings.notificationSettingsTitle}
  </h2>
  <div data-sheet="notifications" class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
    {#if view.failure}
      <p role="alert" class="text-sm text-destructive">{view.failure}</p>
    {/if}
    <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
      {view.status}
    </p>
    <ChannelSection
      {api}
      target="user"
      connectors={settings.connectors}
      {strings}
      heading={strings.channelsHeading}
      empty={strings.channelsEmpty}
      onlist={settings.setChannels}
      onstatus={settings.setStatus}
      onfailure={settings.fail}
    />
    {#if view.rootRole === undefined || view.rootRole === "owner"}
      <ChannelSection
        {api}
        target="workspace"
        connectors={settings.connectors}
        {strings}
        heading={strings.workspaceChannelsHeading}
        hint={strings.workspaceChannelsHint}
        empty={strings.workspaceChannelsEmpty}
        optional={view.rootRole === undefined}
        onstatus={settings.setStatus}
        onfailure={settings.fail}
      />
    {/if}
    <section aria-label={strings.preferencesHeading} data-section="preferences">
      <h3 class="text-sm font-semibold text-foreground">{strings.preferencesHeading}</h3>
      <div class="mt-2 overflow-x-auto">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th></th>
              {#each view.columns as column (column.id)}
                <th scope="col" class="px-2 py-1 text-xs font-medium text-muted-foreground">
                  {column.title}
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each kinds as kind (kind)}
              <tr data-pref-kind={kind}>
                <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                  {kindLabel(strings, kind)}
                </th>
                {#each view.columns as column (column.id)}
                  <td class="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      class={fieldCheckbox}
                      data-pref-channel={column.id}
                      aria-label={`${kindLabel(strings, kind)} · ${column.title}`}
                      checked={preferenceOf(view.prefs, kind, column.id) === "on"}
                      onchange={(event) =>
                        settings.setPreference(kind, column.id, inputChecked(event))}
                    />
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <div class="mt-3 flex flex-wrap items-end gap-3">
        <label class="flex flex-col gap-1 text-xs text-muted-foreground">
          {strings.digestLabel}
          <select
            class={fieldSelect}
            value={view.prefs.digest}
            onchange={(event) => settings.setDigest(inputValue(event))}
          >
            {#each DIGESTS as digest (digest)}
              <option value={digest}>{strings.digestOptions[digest]}</option>
            {/each}
          </select>
        </label>
        <fieldset class="flex items-end gap-2">
          <legend class="text-xs text-muted-foreground">{strings.quietHours}</legend>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.quietFrom}
            <input
              type="time"
              class={fieldInput}
              value={view.prefs.quietHours?.start ?? ""}
              oninput={(event) => settings.setQuiet({ start: inputValue(event) })}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.quietTo}
            <input
              type="time"
              class={fieldInput}
              value={view.prefs.quietHours?.end ?? ""}
              oninput={(event) => settings.setQuiet({ end: inputValue(event) })}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.quietZone}
            <input
              class={cn(fieldInput, "w-40")}
              value={view.prefs.quietHours?.tz ?? ""}
              placeholder={settings.zone}
              oninput={(event) => settings.setQuiet({ tz: inputValue(event) })}
            />
          </label>
        </fieldset>
        <button
          type="button"
          class={textButton("primary")}
          data-save-preferences=""
          onclick={() => settings.savePrefs()}
        >
          {strings.savePreferences}
        </button>
      </div>
    </section>
    <WatchingList {shell} {api} />
    <section aria-label={strings.pushHeading} data-section="push">
      <h3 class="text-sm font-semibold text-foreground">{strings.pushHeading}</h3>
      <div class="mt-2 flex items-center gap-3 text-sm">
        {#if view.push === "unavailable"}
          <span class="text-muted-foreground">{strings.pushUnavailable}</span>
        {:else if view.push === "denied"}
          <span class="text-muted-foreground">{strings.pushDenied}</span>
        {:else if view.push === "on"}
          <span class="text-foreground">{strings.pushOn}</span>
          <button type="button" class={textButton()} onclick={() => settings.disablePush()}>
            {strings.pushDisable}
          </button>
        {:else if view.push === "off"}
          <button
            type="button"
            class={textButton("primary")}
            data-push-enable=""
            onclick={() => settings.enablePush()}
          >
            {strings.pushEnable}
          </button>
        {/if}
      </div>
    </section>
  </div>
  <div class="flex justify-end">
    <button type="button" class={textButton()} onclick={() => onclose?.()}>{strings.close}</button>
  </div>
</ModalDialog>
