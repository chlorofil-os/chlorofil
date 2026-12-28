/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3; shareController.ts): People,
 * Link access, Copy link. Without `actions.share` it only lists access and copies the link.
 *
 * @jsxImportSource solid-js
 */
import { createUniqueId, For, type JSX, Show, untrack } from "solid-js";
import type { CardId } from "@/core";
import { copyText } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { useControllerSnapshot, useControllerStart } from "@/bindings/solid";
import { createShareController } from "@/shell-common/shareController";
import { cn } from "@/lib/cn";
import { fieldInput } from "@/shell-common/classes";
import { LINK_ROLES, SHARE_ROLES } from "@/shell-common/share";
import { fill } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
import { KeyedFor } from "./dom";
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
  const controller = untrack(() =>
    createShareController(props.shell.context, {
      share: props.share,
      cardId: props.cardId,
      copy: copyText,
    }),
  );
  useControllerStart(controller);
  const view = useControllerSnapshot(controller);
  const titleId = createUniqueId();
  const peopleId = createUniqueId();
  const linksId = createUniqueId();
  const close = () => {
    props.onClose();
  };
  return (
    <ModalDialog labelledBy={titleId} panelClass="max-w-lg" onDismiss={close}>
      <h2 id={titleId} class="truncate text-lg font-semibold text-foreground">
        {view().title}
      </h2>
      <p class="mt-1 truncate text-sm text-muted-foreground">{view().homePath}</p>
      <Show when={view().roleLine}>
        <p class="mt-1 text-sm text-foreground">{view().roleLine}</p>
      </Show>
      <Show when={view().error}>
        <p role="alert" class="mt-3 text-sm text-destructive">
          {view().error}
        </p>
      </Show>

      <section aria-labelledby={peopleId} class="mt-5">
        <h3 id={peopleId} class="text-sm font-semibold text-foreground">
          {strings.sharePeople}
        </h3>
        <Show
          when={view().grants.length > 0}
          fallback={<p class="mt-2 text-sm text-muted-foreground">{strings.shareNobody}</p>}
        >
          <ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            <KeyedFor each={view().grants} by={(row) => row.id}>
              {(row) => (
                <li aria-label={row().name} class="flex items-center gap-2 py-1">
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-sm text-foreground">{row().name}</div>
                    <Show when={row().inherited}>
                      <div class="truncate text-xs text-muted-foreground">{row().inherited}</div>
                    </Show>
                  </div>
                  <RoleSelect
                    value={row().role}
                    roles={SHARE_ROLES}
                    label={fill(strings.shareRoleOf, { name: row().name })}
                    disabled={!row().editable || !row().who}
                    strings={strings}
                    onChange={(role) => {
                      controller.setRole(row(), role);
                    }}
                  />
                  <button
                    type="button"
                    class={textButton()}
                    disabled={!row().editable}
                    on:click={() => {
                      controller.removeGrant(row());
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
          when={view().canShare}
          fallback={
            <Show when={view().canShare === false}>
              <p class="mt-3 text-sm text-muted-foreground">{strings.shareOwnersOnly}</p>
            </Show>
          }
        >
          <form
            class="mt-3 flex items-center gap-2"
            on:submit={(event) => {
              event.preventDefault();
              controller.addPerson();
            }}
          >
            <input
              type="email"
              aria-label={strings.shareEmail}
              placeholder={strings.shareEmail}
              value={view().email}
              class={cn(fieldInput, "min-w-0 flex-1")}
              on:input={(event) => {
                controller.setEmail(inputValue(event));
              }}
            />
            <RoleSelect
              value={view().newRole}
              roles={SHARE_ROLES}
              label={strings.shareNewRole}
              strings={strings}
              onChange={(role) => {
                controller.setNewRole(role);
              }}
            />
            <button type="submit" class={textButton("primary")} disabled={!view().email.trim()}>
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
          when={view().links.length > 0}
          fallback={<p class="mt-2 text-sm text-muted-foreground">{strings.shareNoLinks}</p>}
        >
          <ul class="mt-2 flex flex-col gap-1">
            <For each={view().links}>
              {(link) => (
                <li class="flex items-center gap-2 py-1">
                  <span class="flex-1 truncate text-sm text-foreground">
                    {link.text}
                  </span>
                  <button
                    type="button"
                    class={textButton()}
                    disabled={!view().canShare}
                    on:click={() => {
                      controller.revokeLink(link.id);
                    }}
                  >
                    {strings.shareRevoke}
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
        <Show when={view().canShare}>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <RoleSelect
              value={view().linkRole}
              roles={LINK_ROLES}
              label={strings.shareLinkRole}
              strings={strings}
              onChange={controller.setLinkRole}
            />
            <input
              type="date"
              aria-label={strings.shareExpires}
              value={view().expiry}
              class={fieldInput}
              on:input={(event) => {
                controller.setExpiry(inputValue(event));
              }}
            />
            <button type="button" class={textButton()} on:click={() => controller.createLink()}>
              {strings.shareCreateLink}
            </button>
          </div>
        </Show>
        <Show when={view().created}>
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
        <button type="button" class={textButton()} on:click={() => controller.copyLink()}>
          {view().copied ? strings.linkCopied : strings.copyLinkTitle}
        </button>
        <button type="button" class={textButton("primary")} on:click={close}>
          {strings.close}
        </button>
      </div>
    </ModalDialog>
  );
}
