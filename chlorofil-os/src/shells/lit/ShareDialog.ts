/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3; shareController.ts),
 * `<chlorofil-lit-share-dialog>`: People, Link access, Copy link. Without `actions.share` it only
 * lists access and copies the link.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import type { CardId, Role } from "@/core";
import { copyText } from "@/core/browser/history";
import type { ShareApi } from "@/core/browser/shareClient";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { LINK_ROLES, roleLabel, SHARE_ROLES } from "@/shell-common/share";
import {
  createShareController,
  type ShareController,
  type ShareSnapshot,
} from "@/shell-common/shareController";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

/** A role `<select>` (native); `onChange` gets the role picked. */
function roleSelect(
  value: Role,
  roles: readonly Role[],
  label: string,
  strings: ShellStrings,
  onChange: (role: Role) => void,
  disabled = false,
): TemplateResult {
  return html`<select
    aria-label=${label}
    ?disabled=${disabled}
    class=${fieldSelect}
    @change=${(event: Event) => {
      const next = roles.find((role) => role === inputValue(event));
      if (next) onChange(next);
    }}
  >
    ${roles.map(
      (role) =>
        html`<option value=${role} .selected=${live(role === value)}>
          ${roleLabel(strings, role)}
        </option>`,
    )}
  </select>`;
}

export class LitShareDialog extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    share: { attribute: false },
    cardId: { attribute: false },
  };

  declare shell: LitShell;
  declare share: ShareApi;
  declare cardId: CardId;
  onClose: (() => void) | undefined;
  private controller: ShareController | undefined;
  private view: ControllerState<ShareSnapshot> | undefined;
  private readonly ids = { title: uniqueId(), people: uniqueId(), links: uniqueId() };

  override connectedCallback(): void {
    if (!this.controller) {
      const { shell, share, cardId } = this;
      this.controller = createShareController(shell.context, { share, cardId, copy: copyText });
      this.view = new ControllerState(this, this.controller);
      new ControllerStart(this, this.controller);
    }
    super.connectedCallback();
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private people(controller: ShareController, view: ShareSnapshot): TemplateResult {
    const { strings } = this.shell.context.config;
    const list =
      view.grants.length > 0
        ? html`<ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            ${repeat(
              view.grants,
              (row) => row.id,
              (row) =>
                html`<li aria-label=${row.name} class="flex items-center gap-2 py-1">
                  <div class="min-w-0 flex-1">
                    <div class="truncate text-sm text-foreground">${row.name}</div>
                    ${row.inherited
                      ? html`<div class="truncate text-xs text-muted-foreground">
                          ${row.inherited}
                        </div>`
                      : nothing}
                  </div>
                  ${roleSelect(
                    row.role,
                    SHARE_ROLES,
                    fill(strings.shareRoleOf, { name: row.name }),
                    strings,
                    (role) => {
                      controller.setRole(row, role);
                    },
                    !row.editable || !row.who,
                  )}
                  <button
                    type="button"
                    class=${textButton()}
                    ?disabled=${!row.editable}
                    @click=${() => {
                      controller.removeGrant(row);
                    }}
                  >
                    ${strings.shareRemove}
                  </button>
                </li>`,
            )}
          </ul>`
        : html`<p class="mt-2 text-sm text-muted-foreground">${strings.shareNobody}</p>`;
    const add = view.canShare
      ? html`<form
          class="mt-3 flex items-center gap-2"
          @submit=${(event: Event) => {
            event.preventDefault();
            controller.addPerson();
          }}
        >
          <input
            type="email"
            aria-label=${strings.shareEmail}
            placeholder=${strings.shareEmail}
            .value=${live(view.email)}
            class=${cn(fieldInput, "min-w-0 flex-1")}
            @input=${(event: Event) => {
              controller.setEmail(inputValue(event));
            }}
          />
          ${roleSelect(
            view.newRole,
            SHARE_ROLES,
            strings.shareNewRole,
            strings,
            controller.setNewRole,
          )}
          <button type="submit" class=${textButton("primary")} ?disabled=${!view.email.trim()}>
            ${strings.shareAdd}
          </button>
        </form>`
      : view.canShare === false
        ? html`<p class="mt-3 text-sm text-muted-foreground">${strings.shareOwnersOnly}</p>`
        : nothing;
    return html`<section aria-labelledby=${this.ids.people} class="mt-5">
      <h3 id=${this.ids.people} class="text-sm font-semibold text-foreground">
        ${strings.sharePeople}
      </h3>
      ${list} ${add}
    </section>`;
  }

  private linkSection(controller: ShareController, view: ShareSnapshot): TemplateResult {
    const { strings } = this.shell.context.config;
    const { canShare, links, created: made } = view;
    return html`<section aria-labelledby=${this.ids.links} class="mt-5">
      <h3 id=${this.ids.links} class="text-sm font-semibold text-foreground">
        ${strings.shareLinks}
      </h3>
      ${links.length > 0
        ? html`<ul class="mt-2 flex flex-col gap-1">
            ${links.map(
              (link) =>
                html`<li class="flex items-center gap-2 py-1">
                  <span class="flex-1 truncate text-sm text-foreground">${link.text}</span>
                  <button
                    type="button"
                    class=${textButton()}
                    ?disabled=${!canShare}
                    @click=${() => {
                      controller.revokeLink(link.id);
                    }}
                  >
                    ${strings.shareRevoke}
                  </button>
                </li>`,
            )}
          </ul>`
        : html`<p class="mt-2 text-sm text-muted-foreground">${strings.shareNoLinks}</p>`}
      ${canShare
        ? html`<div class="mt-3 flex flex-wrap items-center gap-2">
            ${roleSelect(
              view.linkRole,
              LINK_ROLES,
              strings.shareLinkRole,
              strings,
              controller.setLinkRole,
            )}
            <input
              type="date"
              aria-label=${strings.shareExpires}
              .value=${live(view.expiry)}
              class=${fieldInput}
              @input=${(event: Event) => {
                controller.setExpiry(inputValue(event));
              }}
            />
            <button type="button" class=${textButton()} @click=${controller.createLink}>
              ${strings.shareCreateLink}
            </button>
          </div>`
        : nothing}
      ${made
        ? html`<div class="mt-3">
            <input
              readonly
              aria-label=${strings.shareNewLink}
              .value=${made.url}
              class=${cn(fieldInput, "w-full font-mono text-xs")}
              @focus=${selectInput}
            />
            <p aria-live="polite" class="mt-1 text-xs text-muted-foreground">
              ${made.copied ? strings.shareLinkCopied : strings.shareLinkShown}
            </p>
          </div>`
        : nothing}
    </section>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { controller } = this;
    const view = this.view?.value;
    if (!controller || !view) return nothing;
    const { strings } = this.shell.context.config;
    const content = html`<h2
        id=${this.ids.title}
        class="truncate text-lg font-semibold text-foreground"
      >
        ${view.title}
      </h2>
      <p class="mt-1 truncate text-sm text-muted-foreground">${view.homePath}</p>
      ${view.roleLine
        ? html`<p class="mt-1 text-sm text-foreground">${view.roleLine}</p>`
        : nothing}
      ${view.error
        ? html`<p role="alert" class="mt-3 text-sm text-destructive">${view.error}</p>`
        : nothing}
      ${this.people(controller, view)} ${this.linkSection(controller, view)}
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class=${textButton()} @click=${controller.copyLink}>
          ${view.copied ? strings.linkCopied : strings.copyLinkTitle}
        </button>
        <button type="button" class=${textButton("primary")} @click=${this.close}>
          ${strings.close}
        </button>
      </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.ids.title}
      .panelClass=${"max-w-lg"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
