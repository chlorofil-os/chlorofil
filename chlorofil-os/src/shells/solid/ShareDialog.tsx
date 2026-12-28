/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3), as the React shell's: the
 * card's title, home path and the caller's role; People (its grants, inherited ones read-only with
 * "from <ancestor>"; role select, Remove, Add by email); Link access (active links with Revoke;
 * Create link, whose `#/s/<token>` URL is copied and shown once); Copy link. Without
 * `actions.share` it only lists access and copies the link. State and calls: share.ts.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show } from "solid-js";
import type { CardId, Role } from "@/core";
import type { ShareApi } from "@/core/browser/shareClient";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
import { fill } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
import { useShareDialog } from "./share";
import type { SolidShell } from "./shell";
import { ModalDialog } from "./ModalDialog";
import { RoleSelect } from "./RoleSelect";

export function ShareDialog(props: {
  shell: SolidShell;
  share: ShareApi;
  cardId: CardId;
  onClose: () => void;
}): JSX.Element {
  const { strings } = props.shell.context.config;
  const state = useShareDialog(props.shell, props.share, props.cardId);
  const titleId = createUniqueId();
  const peopleId = createUniqueId();
  const linksId = createUniqueId();
  const close = () => {
    props.onClose();
  };
  const setLinkRole = (role: Role) => {
    if (role !== "owner") state.setLinkRole(role);
  };
  return (
    <ModalDialog labelledBy={titleId} panelClass="max-w-lg" onDismiss={close}>
      <h2 id={titleId} class="truncate text-lg font-semibold text-foreground">
        {state.title()}
      </h2>
      <p class="mt-1 truncate text-sm text-muted-foreground">{state.homePath()}</p>
      <Show when={state.roleLine()}>
        <p class="mt-1 text-sm text-foreground">{state.roleLine()}</p>
      </Show>
      <Show when={state.error()}>
        <p role="alert" class="mt-3 text-sm text-destructive">
          {state.error()}
        </p>
      </Show>

      <section aria-labelledby={peopleId} class="mt-5">
        <h3 id={peopleId} class="text-sm font-semibold text-foreground">
          {strings.sharePeople}
        </h3>
        <Show
          when={state.grants().length > 0}
          fallback={<p class="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>}
        >
          <ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            <KeyedFor each={state.grants()} by={(row) => row.grant.id}>
              {(row) => (
                <li aria-label={row().name} class="flex items-center gap-2 py-1">
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-sm text-foreground">{row().name}</div>
                    <Show when={row().inherited}>
                      <div class="truncate text-xs text-muted-foreground">{row().inherited}</div>
                    </Show>
                  </div>
                  <RoleSelect
                    value={row().grant.role}
                    roles={SHARE_ROLES}
                    label={fill(strings.shareRoleOf, { name: row().name })}
                    disabled={!row().editable || !row().who}
                    strings={strings}
                    onChange={(role) => {
                      state.setRole(row(), role);
                    }}
                  />
                  <button
                    type="button"
                    class={textButton()}
                    disabled={!row().editable}
                    on:click={() => {
                      state.removeGrant(row());
                    }}
                  >
                    {strings.shareRemove}
                  </button>
                </li>
              )}
            </KeyedFor>
          </ul>
        </Show>
        <Show
          when={state.canShare()}
          fallback={
            <Show when={state.permissions()}>
              <p class="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
            </Show>
          }
        >
          <form
            class="mt-3 flex items-center gap-2"
            on:submit={(event) => {
              event.preventDefault();
              state.addPerson();
            }}
          >
            <input
              type="email"
              aria-label={strings.shareEmail}
              placeholder={strings.shareEmail}
              value={state.email()}
              class={cn(fieldInput, "min-w-0 flex-1")}
              on:input={(event) => {
                state.setEmail(inputValue(event));
              }}
            />
            <RoleSelect
              value={state.newRole()}
              roles={SHARE_ROLES}
              label={strings.shareNewRole}
              strings={strings}
              onChange={(role) => {
                state.setNewRole(role);
              }}
            />
            <button type="submit" class={textButton("primary")} disabled={!state.email().trim()}>
              {strings.shareAdd}
            </button>
          </form>
        </Show>
      </section>

      <section aria-labelledby={linksId} class="mt-5">
        <h3 id={linksId} class="text-sm font-semibold text-foreground">
          {strings.shareLinks}
        </h3>
        <Show
          when={state.links().length > 0}
          fallback={<p class="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>}
        >
          <ul class="mt-2 flex flex-col gap-1">
            <For each={state.links()}>
              {(link) => (
                <li class="flex items-center gap-2 py-1">
                  <span class="flex-1 truncate text-sm text-foreground">
                    {state.linkText(link)}
                  </span>
                  <button
                    type="button"
                    class={textButton()}
                    disabled={!state.canShare()}
                    on:click={() => {
                      state.revokeLink(link.id);
                    }}
                  >
                    {strings.shareRevoke}
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={state.canShare()}>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <RoleSelect
              value={state.linkRole()}
              roles={LINK_ROLES}
              label={strings.shareLinkRole}
              strings={strings}
              onChange={setLinkRole}
            />
            <input
              type="date"
              aria-label={strings.shareExpires}
              value={state.expiry()}
              class={fieldInput}
              on:input={(event) => {
                state.setExpiry(inputValue(event));
              }}
            />
            <button type="button" class={textButton()} on:click={() => state.createLink()}>
              {strings.shareCreateLink}
            </button>
          </div>
        </Show>
        <Show when={state.created()}>
          {(made) => (
            <div class="mt-3">
              <input
                readonly
                aria-label={strings.shareNewLink}
                value={made().url}
                class={cn(fieldInput, "w-full font-mono text-xs")}
                on:focus={selectInput}
              />
              <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
                {made().copied ? strings.shareLinkCopied : strings.shareLinkShown}
              </p>
            </div>
          )}
        </Show>
      </section>

      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class={textButton()} on:click={() => state.copyLink()}>
          {state.copied() ? strings.linkCopied : strings.copyLinkTitle}
        </button>
        <button type="button" class={textButton("primary")} on:click={close}>
          {strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
