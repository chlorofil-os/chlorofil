<script lang="ts">
  /**
   * The Notifications settings sheet (spec 05-shell §5, decision 126), opened by
   * `ui.notifications.open` and `#/settings/channels`, as the React shell's: the user's channels;
   * the workspace's channels for an owner of the root, or below L4 (no roles) while the backend
   * lists them; the preferences matrix (`data-pref-kind` × `data-pref-channel`), the digest and
   * quiet hours (`data-save-preferences`); the cards the user watches; push on this device
   * (`data-push-enable`). Everything is read when it opens; the status line
   * (`data-settings-status`) and failures show in it. State: notifications.svelte.ts.
   */
  import type { NotificationsApi } from "@/core/browser/services";
  import { cn } from "@/lib/cn";
  import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputChecked, inputValue } from "@/shell-common/inputEvents";
  import { browserZone, type QuietChange, useNotificationSettings } from "./notifications.svelte";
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
  const settings = useNotificationSettings(shell, api, () => seenKinds);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const digests = ["instant", "hourly", "daily"] as const;
  const zone = browserZone();
  const setStatus = (text: string) => {
    settings.status = text;
  };
  const check = (kind: string, channel: string, event: Event) =>
    settings.setChecked(kind, channel, inputChecked(event));
  const setDigest = (event: Event) => {
    const digest = digests.find((d) => d === inputValue(event));
    if (digest) settings.setDigest(digest);
  };
  const quiet = (key: keyof QuietChange, event: Event) =>
    settings.setQuiet({ [key]: inputValue(event) });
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
    {#if settings.failure}
      <p role="alert" class="text-sm text-destructive">{settings.failure}</p>
    {/if}
    <p aria-live="polite" data-settings-status="" class="text-sm text-muted-foreground">
      {settings.status}
    </p>
    <ChannelSection
      {api}
      target="user"
      connectors={settings.connectors}
      {strings}
      heading={strings.channelsHeading}
      empty={strings.channelsEmpty}
      onlist={settings.setChannels}
      onstatus={setStatus}
      onfailure={settings.fail}
    />
    {#if settings.rootRole === undefined || settings.rootRole === "owner"}
      <ChannelSection
        {api}
        target="workspace"
        connectors={settings.connectors}
        {strings}
        heading={strings.workspaceChannelsHeading}
        hint={strings.workspaceChannelsHint}
        empty={strings.workspaceChannelsEmpty}
        optional={settings.rootRole === undefined}
        onstatus={setStatus}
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
              {#each settings.columns as column (column.id)}
                <th scope="col" class="px-2 py-1 text-xs font-medium text-muted-foreground">
                  {column.title}
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each settings.kinds as kind (kind)}
              <tr data-pref-kind={kind}>
                <th scope="row" class="py-1 pr-2 text-left font-normal text-foreground">
                  {settings.kindText(kind)}
                </th>
                {#each settings.columns as column (column.id)}
                  <td class="px-2 py-1 text-center">
                    <input
                      type="checkbox"
                      class={fieldCheckbox}
                      data-pref-channel={column.id}
                      aria-label={`${settings.kindText(kind)} · ${column.title}`}
                      checked={settings.checked(kind, column.id)}
                      onchange={(event) => check(kind, column.id, event)}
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
          <select class={fieldSelect} value={settings.prefs.digest} onchange={setDigest}>
            {#each digests as digest (digest)}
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
              value={settings.prefs.quietHours?.start ?? ""}
              oninput={(event) => quiet("start", event)}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.quietTo}
            <input
              type="time"
              class={fieldInput}
              value={settings.prefs.quietHours?.end ?? ""}
              oninput={(event) => quiet("end", event)}
            />
          </label>
          <label class="flex flex-col gap-1 text-xs text-muted-foreground">
            {strings.quietZone}
            <input
              class={cn(fieldInput, "w-40")}
              value={settings.prefs.quietHours?.tz ?? ""}
              placeholder={zone}
              oninput={(event) => quiet("tz", event)}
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
        {#if settings.push === "unavailable"}
          <span class="text-muted-foreground">{strings.pushUnavailable}</span>
        {:else if settings.push === "denied"}
          <span class="text-muted-foreground">{strings.pushDenied}</span>
        {:else if settings.push === "on"}
          <span class="text-foreground">{strings.pushOn}</span>
          <button type="button" class={textButton()} onclick={() => settings.disablePush()}>
            {strings.pushDisable}
          </button>
        {:else if settings.push === "off"}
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
