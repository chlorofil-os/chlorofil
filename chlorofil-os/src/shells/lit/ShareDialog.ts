/**
 * The Share dialog of an L4 backend (spec 06-persistence-sync §9.3),
 * `<chlorofil-lit-share-dialog>`, as the Solid shell's `ShareDialog`, `RoleSelect` and share.ts:
 * the card's title, home path and the caller's role; People (its grants, inherited ones read-only
 * with "from <ancestor>"; a native role select, Remove, Add by email); Link access (active links
 * with Revoke; Create link, whose `#/s/<token>` URL is copied and shown once); Copy link. Without
 * `actions.share` it only lists access and copies the link. Permissions, grants and links are read
 * from the adapter's share API when it connects and after every change; changes are the registry's
 * share tools (caller `ui`), link revocation the API's. A refusal shows inline in the shell's
 * words.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  type CardNode,
  type JsonObject,
  messageOf,
  type Role,
  selectHomePath,
  selectNode,
  type ToolResult,
} from "@/core";
import { copyText } from "@/core/browser/history";
import type { EffectivePermissions, Grant, LinkToken, ShareApi } from "@/core/browser/shareClient";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { fieldInput, fieldSelect } from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import {
  createdLinkUrl,
  createLinkArgs,
  LINK_ROLES,
  principalArgs,
  principalName,
  roleLabel,
  SHARE_ROLES,
  shareRefusedText,
} from "@/shell-common/share";
import { fill, localDate, resultText, type ShellStrings } from "@/shell-common/strings";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue, selectInput } from "@/shell-common/inputEvents";
import { Flash } from "./dialogState";
import { ShellElement, uniqueId } from "./element";
import type { LitShell } from "./shell";

/** A grant row: who, from which ancestor, whether it can be changed here. */
interface GrantRow {
  readonly grant: Grant;
  readonly name: string;
  readonly inherited: string | null;
  readonly who: JsonObject | null;
  readonly editable: boolean;
}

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
    cardId: { attribute: false },
    permissions: { state: true },
    grantList: { state: true },
    links: { state: true },
    error: { state: true },
    created: { state: true },
    email: { state: true },
    newRole: { state: true },
    linkRole: { state: true },
    expiry: { state: true },
  };

  declare shell: LitShell;
  declare cardId: CardId;
  onClose: (() => void) | undefined;
  declare permissions: EffectivePermissions | null;
  declare grantList: readonly Grant[];
  declare links: readonly LinkToken[];
  declare error: string | null;
  declare created: { readonly url: string; readonly copied: boolean } | null;
  declare email: string;
  declare newRole: Role;
  declare linkRole: LinkToken["role"];
  declare expiry: string;
  private tree: WorkspaceController<CardNode> | undefined;
  private readonly copied = new Flash(this, 2000);
  private alive = false;
  private readonly ids = { title: uniqueId(), people: uniqueId(), links: uniqueId() };

  constructor() {
    super();
    this.permissions = null;
    this.grantList = [];
    this.links = [];
    this.error = null;
    this.created = null;
    this.email = "";
    this.newRole = "viewer";
    this.linkRole = "viewer";
    this.expiry = "";
  }

  override connectedCallback(): void {
    this.tree ??= new WorkspaceController(this, this.shell.context.store, (state) => state.tree);
    super.connectedCallback();
    if (this.alive) return;
    this.alive = true;
    void this.reload();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.alive = false;
  }

  private get api(): ShareApi | null {
    return this.shell.share;
  }

  private get strings(): ShellStrings {
    return this.shell.context.config.strings;
  }

  private async reload(): Promise<void> {
    const api = this.api;
    if (!api) return;
    try {
      const [p, g, l] = await Promise.all([
        api.permissions(this.cardId),
        api.grants(this.cardId),
        api.links(this.cardId),
      ]);
      if (!this.alive) return;
      this.permissions = p;
      this.grantList = g;
      this.links = l;
    } catch (e) {
      if (this.alive) this.error = fill(this.strings.shareLoadFailed, { reason: messageOf(e) });
    }
  }

  private async run(tool: string, args: JsonObject): Promise<ToolResult | null> {
    this.error = null;
    const result = await callUi(this.shell.context, tool, { cardId: this.cardId, ...args });
    if (result.isError && this.alive) this.error = shareRefusedText(this.strings, result);
    await this.reload();
    return result.isError ? null : result;
  }

  private canShare(): boolean {
    return this.permissions?.actions.share === true;
  }

  private rows(tree: CardNode): GrantRow[] {
    const canShare = this.canShare();
    return this.grantList.map((grant) => {
      const from = grant.inheritedFrom;
      return {
        grant,
        name: principalName(grant.principal),
        inherited:
          from === undefined
            ? null
            : fill(this.strings.shareInherited, { title: selectNode(tree, from)?.title ?? from }),
        who: principalArgs(grant.principal),
        editable: canShare && from === undefined,
      };
    });
  }

  private linkText(link: LinkToken): string {
    const strings = this.strings;
    return `${roleLabel(strings, link.role)} · ${
      link.expiresAt
        ? fill(strings.shareExpiresOn, { date: localDate(link.expiresAt) })
        : strings.shareNoExpiry
    }`;
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private readonly addPerson = (event: Event) => {
    event.preventDefault();
    const address = this.email.trim();
    if (!address) return;
    void this.run("workspace.share.grant", { email: address, role: this.newRole }).then((done) => {
      if (done) this.email = "";
    });
  };

  private readonly createLink = () =>
    void this.run("workspace.share.createLink", createLinkArgs(this.linkRole, this.expiry)).then(
      async (done) => {
        const url = createdLinkUrl(done);
        if (url) this.created = { url, copied: await copyText(url) };
      },
    );

  private readonly copyLink = () =>
    void callUi(this.shell.context, "workspace.share.copyLink", { cardId: this.cardId }).then(
      (result) => {
        if (result.isError) this.error = resultText(this.strings, result) ?? null;
        else this.copied.flash();
      },
    );

  private revokeLink(linkId: string): void {
    const api = this.api;
    if (!api) return;
    this.error = null;
    void api
      .revokeLink(this.cardId, linkId)
      .catch((e: unknown) => {
        if (this.alive) this.error = fill(this.strings.shareFailed, { reason: messageOf(e) });
      })
      .then(() => this.reload());
  }

  private people(tree: CardNode): TemplateResult {
    const strings = this.strings;
    const rows = this.rows(tree);
    const list =
      rows.length > 0
        ? html`<ul class="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            ${repeat(
              rows,
              (row) => row.grant.id,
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
                    row.grant.role,
                    SHARE_ROLES,
                    fill(strings.shareRoleOf, { name: row.name }),
                    strings,
                    (role) => {
                      if (row.who) void this.run("workspace.share.grant", { ...row.who, role });
                    },
                    !row.editable || !row.who,
                  )}
                  <button
                    type="button"
                    class=${textButton()}
                    ?disabled=${!row.editable}
                    @click=${() =>
                      void this.run("workspace.share.revoke", { grantId: row.grant.id })}
                  >
                    ${strings.shareRemove}
                  </button>
                </li>`,
            )}
          </ul>`
        : html`<p class="mt-2 text-sm text-muted-foreground">${strings.shareNobody}</p>`;
    const add = this.canShare()
      ? html`<form class="mt-3 flex items-center gap-2" @submit=${this.addPerson}>
          <input
            type="email"
            aria-label=${strings.shareEmail}
            placeholder=${strings.shareEmail}
            .value=${live(this.email)}
            class=${cn(fieldInput, "min-w-0 flex-1")}
            @input=${(event: Event) => {
              this.email = inputValue(event);
            }}
          />
          ${roleSelect(this.newRole, SHARE_ROLES, strings.shareNewRole, strings, (role) => {
            this.newRole = role;
          })}
          <button type="submit" class=${textButton("primary")} ?disabled=${!this.email.trim()}>
            ${strings.shareAdd}
          </button>
        </form>`
      : this.permissions
        ? html`<p class="mt-3 text-sm text-muted-foreground">${strings.shareOwnersOnly}</p>`
        : nothing;
    return html`<section aria-labelledby=${this.ids.people} class="mt-5">
      <h3 id=${this.ids.people} class="text-sm font-semibold text-foreground">
        ${strings.sharePeople}
      </h3>
      ${list} ${add}
    </section>`;
  }

  private linkSection(): TemplateResult {
    const strings = this.strings;
    const canShare = this.canShare();
    const made = this.created;
    return html`<section aria-labelledby=${this.ids.links} class="mt-5">
      <h3 id=${this.ids.links} class="text-sm font-semibold text-foreground">
        ${strings.shareLinks}
      </h3>
      ${this.links.length > 0
        ? html`<ul class="mt-2 flex flex-col gap-1">
            ${this.links.map(
              (link) =>
                html`<li class="flex items-center gap-2 py-1">
                  <span class="flex-1 truncate text-sm text-foreground"
                    >${this.linkText(link)}</span
                  >
                  <button
                    type="button"
                    class=${textButton()}
                    ?disabled=${!canShare}
                    @click=${() => {
                      this.revokeLink(link.id);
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
            ${roleSelect(this.linkRole, LINK_ROLES, strings.shareLinkRole, strings, (role) => {
              if (role !== "owner") this.linkRole = role;
            })}
            <input
              type="date"
              aria-label=${strings.shareExpires}
              .value=${live(this.expiry)}
              class=${fieldInput}
              @input=${(event: Event) => {
                this.expiry = inputValue(event);
              }}
            />
            <button type="button" class=${textButton()} @click=${this.createLink}>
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
    const tree = this.tree?.value;
    if (!tree) return nothing;
    const strings = this.strings;
    const p = this.permissions;
    const roleLine = p
      ? p.role
        ? fill(strings.shareYourRole, { role: roleLabel(strings, p.role) })
        : strings.shareNoRole
      : null;
    const content = html`<h2
        id=${this.ids.title}
        class="truncate text-lg font-semibold text-foreground"
      >
        ${fill(strings.shareTitle, { title: selectNode(tree, this.cardId)?.title ?? "" })}
      </h2>
      <p class="mt-1 truncate text-sm text-muted-foreground">
        ${selectHomePath(tree, this.cardId)}
      </p>
      ${roleLine ? html`<p class="mt-1 text-sm text-foreground">${roleLine}</p>` : nothing}
      ${this.error
        ? html`<p role="alert" class="mt-3 text-sm text-destructive">${this.error}</p>`
        : nothing}
      ${this.people(tree)} ${this.linkSection()}
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class=${textButton()} @click=${this.copyLink}>
          ${this.copied.on ? strings.linkCopied : strings.copyLinkTitle}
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
