<script lang="ts">
  /**
   * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3; shareController.ts): People,
   * Link access, Copy link. Without `actions.share` it only lists access and copies the link.
   */
  import { onMount } from "svelte";
  import type { CardId } from "@/core";
  import { copyText } from "@/core/browser/history";
  import type { ShareApi } from "@/core/browser/shareClient";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { createShareController } from "@/shell-common/shareController";
  import { cn } from "@/lib/cn";
  import { fieldInput } from "@/shell-common/classes";
  import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
  import { fill } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue, selectInput } from "@/shell-common/inputEvents";
  import type { SvelteShell } from "./shell";
  import ModalDialog from "./ModalDialog.svelte";
  import RoleSelect from "./RoleSelect.svelte";

  let {
    shell,
    share,
    cardId,
    onclose,
  }: { shell: SvelteShell; share: ShareApi; cardId: CardId; onclose?: () => void } = $props();
  const { strings } = shell.context.config;
  const controller = createShareController(shell.context, { share, cardId, copy: copyText });
  onMount(() => controllerStart(controller));
  const snapshot = controllerState(controller);
  const view = $derived(snapshot.current);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const peopleId = `${uid}-people`;
  const linksId = `${uid}-links`;
  const setEmail = (event: Event) => controller.setEmail(inputValue(event));
  const setExpiry = (event: Event) => controller.setExpiry(inputValue(event));
  const addPerson = (event: SubmitEvent) => {
    event.preventDefault();
    controller.addPerson();
  };
</script>

<ModalDialog labelledBy={titleId} panelClass="max-w-lg" ondismiss={() => onclose?.()}>
  <h2 id={titleId} class="truncate text-lg font-semibold text-foreground">{view.title}</h2>
  <p class="mt-1 truncate text-sm text-muted-foreground">{view.homePath}</p>
  {#if view.roleLine}
    <p class="mt-1 text-sm text-foreground">{view.roleLine}</p>
  {/if}
  {#if view.error}
    <p role="alert" class="mt-3 text-sm text-destructive">{view.error}</p>
  {/if}
  <section aria-labelledby={peopleId} class="mt-5">
    <h3 id={peopleId} class="text-sm font-semibold text-foreground">{strings.sharePeople}</h3>
    {#if view.grants.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>
    {:else}
      <ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
        {#each view.grants as row (row.id)}
          <li aria-label={row.name} class="flex items-center gap-2 py-1">
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm text-foreground">{row.name}</div>
              {#if row.inherited}
                <div class="truncate text-xs text-muted-foreground">{row.inherited}</div>
              {/if}
            </div>
            <RoleSelect
              value={row.role}
              roles={SHARE_ROLES}
              label={fill(strings.shareRoleOf, { name: row.name })}
              disabled={!row.editable || !row.who}
              {strings}
              onchange={(role) => controller.setRole(row, role)}
            />
            <button
              type="button"
              class={textButton()}
              disabled={!row.editable}
              onclick={() => controller.removeGrant(row)}
            >
              {strings.shareRemove}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if view.canShare}
      <form class="mt-3 flex items-center gap-2" onsubmit={addPerson}>
        <input
          type="email"
          aria-label={strings.shareEmail}
          placeholder={strings.shareEmail}
          value={view.email}
          class={cn(fieldInput, "min-w-0 flex-1")}
          oninput={setEmail}
        />
        <RoleSelect
          value={view.newRole}
          roles={SHARE_ROLES}
          label={strings.shareNewRole}
          {strings}
          onchange={controller.setNewRole}
        />
        <button type="submit" class={textButton("primary")} disabled={!view.email.trim()}>
          {strings.shareAdd}
        </button>
      </form>
    {:else if view.canShare === false}
      <p class="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
    {/if}
  </section>
  <section aria-labelledby={linksId} class="mt-5">
    <h3 id={linksId} class="text-sm font-semibold text-foreground">{strings.shareLinks}</h3>
    {#if view.links.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>
    {:else}
      <ul class="mt-2 flex flex-col gap-1">
        {#each view.links as link (link.id)}
          <li class="flex items-center gap-2 py-1">
            <span class="flex-1 truncate text-sm text-foreground">{link.text}</span>
            <button
              type="button"
              class={textButton()}
              disabled={!view.canShare}
              onclick={() => controller.revokeLink(link.id)}
            >
              {strings.shareRevoke}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if view.canShare}
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <RoleSelect
          value={view.linkRole}
          roles={LINK_ROLES}
          label={strings.shareLinkRole}
          {strings}
          onchange={controller.setLinkRole}
        />
        <input
          type="date"
          aria-label={strings.shareExpires}
          value={view.expiry}
          class={fieldInput}
          oninput={setExpiry}
        />
        <button type="button" class={textButton()} onclick={() => controller.createLink()}>
          {strings.shareCreateLink}
        </button>
      </div>
    {/if}
    {#if view.created}
      <div class="mt-3">
        <input
          readonly
          aria-label={strings.shareNewLink}
          value={view.created.url}
          class={cn(fieldInput, "w-full font-mono text-xs")}
          onfocus={selectInput}
        />
        <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
          {view.created.copied ? strings.shareLinkCopied : strings.shareLinkShown}
        </p>
      </div>
    {/if}
  </section>
  <div class="mt-6 flex justify-end gap-2">
    <button type="button" class={textButton()} onclick={() => controller.copyLink()}>
      {view.copied ? strings.linkCopied : strings.copyLinkTitle}
    </button>
    <button type="button" class={textButton("primary")} onclick={() => onclose?.()}>
      {strings.close}
    </button>
  </div>
</ModalDialog>
