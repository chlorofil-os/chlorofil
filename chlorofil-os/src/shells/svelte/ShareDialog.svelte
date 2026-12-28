<script lang="ts">
  /**
   * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3), as the React shell's: the
   * card's title, home path and the caller's role; People (its grants, inherited ones read-only
   * with "from <ancestor>"; role select, Remove, Add by email); Link access (active links with
   * Revoke; Create link, whose `#/s/<token>` URL is copied and shown once); Copy link. Without
   * `actions.share` it only lists access and copies the link. State and calls: share.svelte.ts.
   */
  import type { CardId, Role } from "@/core";
  import type { ShareApi } from "@/core/browser/shareClient";
  import { cn } from "@/lib/cn";
  import { fieldInput } from "@/shell-common/classes";
  import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
  import { fill } from "@/shell-common/strings";
  import { textButton } from "@/shell-common/dialogParts";
  import { inputValue, selectInput } from "@/shell-common/inputEvents";
  import { useShareDialog } from "./share.svelte";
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
  const state = useShareDialog(shell, share, cardId);
  const uid = $props.id();
  const titleId = `${uid}-title`;
  const peopleId = `${uid}-people`;
  const linksId = `${uid}-links`;
  const setNewRole = (role: Role) => {
    state.newRole = role;
  };
  const setLinkRole = (role: Role) => {
    if (role !== "owner") state.linkRole = role;
  };
  const setEmail = (event: Event) => {
    state.email = inputValue(event);
  };
  const setExpiry = (event: Event) => {
    state.expiry = inputValue(event);
  };
  const addPerson = (event: SubmitEvent) => {
    event.preventDefault();
    state.addPerson();
  };
</script>

<ModalDialog labelledBy={titleId} panelClass="max-w-lg" ondismiss={() => onclose?.()}>
  <h2 id={titleId} class="truncate text-lg font-semibold text-foreground">{state.title}</h2>
  <p class="mt-1 truncate text-sm text-muted-foreground">{state.homePath}</p>
  {#if state.roleLine}
    <p class="mt-1 text-sm text-foreground">{state.roleLine}</p>
  {/if}
  {#if state.error}
    <p role="alert" class="mt-3 text-sm text-destructive">{state.error}</p>
  {/if}
  <section aria-labelledby={peopleId} class="mt-5">
    <h3 id={peopleId} class="text-sm font-semibold text-foreground">{strings.sharePeople}</h3>
    {#if state.grants.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>
    {:else}
      <ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
        {#each state.grants as row (row.grant.id)}
          <li aria-label={row.name} class="flex items-center gap-2 py-1">
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm text-foreground">{row.name}</div>
              {#if row.inherited}
                <div class="truncate text-xs text-muted-foreground">{row.inherited}</div>
              {/if}
            </div>
            <RoleSelect
              value={row.grant.role}
              roles={SHARE_ROLES}
              label={fill(strings.shareRoleOf, { name: row.name })}
              disabled={!row.editable || !row.who}
              {strings}
              onchange={(role) => state.setRole(row, role)}
            />
            <button
              type="button"
              class={textButton()}
              disabled={!row.editable}
              onclick={() => state.removeGrant(row)}
            >
              {strings.shareRemove}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if state.canShare}
      <form class="mt-3 flex items-center gap-2" onsubmit={addPerson}>
        <input
          type="email"
          aria-label={strings.shareEmail}
          placeholder={strings.shareEmail}
          value={state.email}
          class={cn(fieldInput, "min-w-0 flex-1")}
          oninput={setEmail}
        />
        <RoleSelect
          value={state.newRole}
          roles={SHARE_ROLES}
          label={strings.shareNewRole}
          {strings}
          onchange={setNewRole}
        />
        <button type="submit" class={textButton("primary")} disabled={!state.email.trim()}>
          {strings.shareAdd}
        </button>
      </form>
    {:else if state.permissions}
      <p class="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
    {/if}
  </section>
  <section aria-labelledby={linksId} class="mt-5">
    <h3 id={linksId} class="text-sm font-semibold text-foreground">{strings.shareLinks}</h3>
    {#if state.links.length === 0}
      <p class="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>
    {:else}
      <ul class="mt-2 flex flex-col gap-1">
        {#each state.links as link (link.id)}
          <li class="flex items-center gap-2 py-1">
            <span class="flex-1 truncate text-sm text-foreground">{state.linkText(link)}</span>
            <button
              type="button"
              class={textButton()}
              disabled={!state.canShare}
              onclick={() => state.revokeLink(link.id)}
            >
              {strings.shareRevoke}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if state.canShare}
      <div class="mt-3 flex flex-wrap items-center gap-2">
        <RoleSelect
          value={state.linkRole}
          roles={LINK_ROLES}
          label={strings.shareLinkRole}
          {strings}
          onchange={setLinkRole}
        />
        <input
          type="date"
          aria-label={strings.shareExpires}
          value={state.expiry}
          class={fieldInput}
          oninput={setExpiry}
        />
        <button type="button" class={textButton()} onclick={() => state.createLink()}>
          {strings.shareCreateLink}
        </button>
      </div>
    {/if}
    {#if state.created}
      <div class="mt-3">
        <input
          readonly
          aria-label={strings.shareNewLink}
          value={state.created.url}
          class={cn(fieldInput, "w-full font-mono text-xs")}
          onfocus={selectInput}
        />
        <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
          {state.created.copied ? strings.shareLinkCopied : strings.shareLinkShown}
        </p>
      </div>
    {/if}
  </section>
  <div class="mt-6 flex justify-end gap-2">
    <button type="button" class={textButton()} onclick={() => state.copyLink()}>
      {state.copied ? strings.linkCopied : strings.copyLinkTitle}
    </button>
    <button type="button" class={textButton("primary")} onclick={() => onclose?.()}>
      {strings.close}
    </button>
  </div>
</ModalDialog>
