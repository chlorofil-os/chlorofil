/**
 * Tenants and members (spec 05-shell §1.3, decisions 317–319), as the React shell's Tenancy.tsx:
 * `tenantPicker`, the tenant `select` heading Manage workspaces and the empty state (more than one
 * tenant); `<chlorofil-lit-members>`, the Members tab over shell-common's
 * `createMembersController` (started while connected); and `<chlorofil-lit-empty-tenant>`, the
 * modal that does not close while the active tenant has no workspace, with New workspace.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  fieldInput,
  memberEmail,
  memberError,
  memberRoleSelect,
  tenantPickerSelect,
  workspaceActiveBadge,
  workspaceRow,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import {
  createMembersController,
  createWorkspace,
  emptyTenantView,
  type MembersController,
  type MembersScope,
  type MembersSnapshot,
  pickTenant,
  type RoleChoice,
  tenantChoices,
} from "@/shell-common/tenancy";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { ShellElement, uniqueId } from "./element";
import { Listen } from "./reactive";
import type { LitShell } from "./shell";

/** The options of a select, `value` selected. */
function options(
  choices: readonly { readonly value: string; readonly label: string }[],
  value: string,
): TemplateResult {
  return html`${choices.map(
    (choice) =>
      html`<option value=${choice.value} .selected=${live(choice.value === value)}>
        ${choice.label}
      </option>`,
  )}`;
}

/**
 * The tenant picker (decision 317): the tenants, the active one chosen, a choice a
 * `workspace.tenant.open` call; nothing with one tenant. Its host re-renders on the root state.
 */
export function tenantPicker(shell: LitShell): TemplateResult | typeof nothing {
  const state = shell.workspaces?.root.getState();
  const tenants = state ? tenantChoices(state) : null;
  if (!tenants) return nothing;
  const { registry, config } = shell.context;
  return html`<label class="flex items-center gap-2 text-sm text-muted-foreground">
    ${config.strings.tenantPicker}
    <select
      data-tenant-picker=""
      class=${tenantPickerSelect}
      @change=${(event: Event) => {
        void pickTenant(registry, shell.workspaces?.root, event.target as HTMLSelectElement);
      }}
    >
      ${options(
        tenants.map((t) => ({ value: t.id, label: t.label })),
        tenants.find((t) => t.checked)?.id ?? "",
      )}
    </select>
  </label>`;
}

/** The Members tab of Manage workspaces (decision 318). */
export class LitMembersPanel extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    email: { state: true },
    role: { state: true },
  };

  declare shell: LitShell;
  declare email: string;
  declare role: string | null;
  private controller: MembersController | undefined;
  private view: ControllerState<MembersSnapshot> | undefined;

  constructor() {
    super();
    this.email = "";
    this.role = null;
  }

  override connectedCallback(): void {
    const root = this.shell.workspaces?.root;
    if (!this.controller && root) {
      const { registry, config } = this.shell.context;
      this.controller = createMembersController(registry, root, config.strings);
      this.view = new ControllerState(this, this.controller);
      new ControllerStart(this, this.controller);
    }
    super.connectedCallback();
  }

  private inviteRole(roles: readonly RoleChoice[]): string | undefined {
    const role = this.role;
    return role && roles.some((r) => r.value === role) ? role : roles[0]?.value;
  }

  protected override render(): TemplateResult | typeof nothing {
    const controller = this.controller;
    const view = this.view?.value;
    if (!controller || !view) return nothing;
    const { strings } = this.shell.context.config;
    const inviteRole = this.inviteRole(view.roles);
    return html`<div data-members-panel=${view.scope} class="flex flex-col gap-3">
      ${view.scopes.length > 0
        ? html`<label class="flex items-center gap-2 text-sm text-muted-foreground">
            ${strings.membersScope}
            <select
              data-member-scope=""
              class=${tenantPickerSelect}
              @change=${(event: Event) => {
                controller.setScope(inputValue(event) as MembersScope);
              }}
            >
              ${options(view.scopes, view.scope)}
            </select>
          </label>`
        : nothing}
      ${view.error
        ? html`<p role="alert" data-member-error="" class=${memberError}>${view.error}</p>`
        : nothing}
      <ul class="flex max-h-72 flex-col gap-2 overflow-y-auto" aria-busy=${String(view.loading)}>
        ${view.rows.length === 0
          ? html`<li class="text-sm text-muted-foreground">
              ${view.loading ? strings.membersLoading : strings.membersEmpty}
            </li>`
          : nothing}
        ${repeat(
          view.rows,
          (row) => row.id,
          (row) =>
            html`<li data-member-row=${row.id} class=${workspaceRow}>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="flex min-w-0 items-center gap-2">
                  <span class="min-w-0 truncate font-medium text-foreground">${row.name}</span>
                  ${row.you
                    ? html`<span class=${workspaceActiveBadge}>${strings.membersYou}</span>`
                    : nothing}
                </span>
                ${row.email ? html`<span class=${memberEmail}>${row.email}</span>` : nothing}
              </div>
              <div class="flex shrink-0 items-center gap-1">
                <select
                  data-member-role=""
                  aria-label=${fill(strings.memberRoleOf, { name: row.name })}
                  class=${memberRoleSelect}
                  ?disabled=${row.lockedReason !== null}
                  title=${row.lockedReason ?? nothing}
                  @change=${(event: Event) => {
                    void controller.setRole(row.id, inputValue(event));
                  }}
                >
                  ${options(view.roles, row.role)}
                </select>
                <button
                  type="button"
                  data-member-remove=""
                  aria-label=${fill(strings.memberRemoveOf, { name: row.name })}
                  title=${row.lockedReason ?? strings.memberRemove}
                  aria-disabled=${row.lockedReason === null ? nothing : "true"}
                  aria-description=${row.lockedReason ?? nothing}
                  class=${textButton("ghost", "h-8 px-2 text-xs")}
                  @click=${() => {
                    if (row.lockedReason === null) void controller.remove(row.id);
                  }}
                >
                  ${strings.memberRemove}
                </button>
              </div>
            </li>`,
        )}
      </ul>
      ${view.editable
        ? html`<form
            data-member-invite=""
            class="flex gap-2"
            @submit=${(event: Event) => {
              event.preventDefault();
              if (!this.email.trim() || !inviteRole) return;
              void controller.invite(this.email, inviteRole).then((done) => {
                if (done) this.email = "";
              });
            }}
          >
            <input
              type="email"
              class=${cn(fieldInput, "min-w-0 flex-1")}
              aria-label=${strings.memberInviteEmail}
              placeholder=${strings.memberInviteEmail}
              .value=${live(this.email)}
              @input=${(event: Event) => {
                this.email = inputValue(event);
              }}
            />
            <select
              aria-label=${strings.memberInviteRole}
              class=${memberRoleSelect}
              @change=${(event: Event) => {
                this.role = inputValue(event);
              }}
            >
              ${options(view.roles, inviteRole ?? "")}
            </select>
            <button type="submit" class=${textButton("primary")}>${strings.memberInvite}</button>
          </form>`
        : nothing}
    </div>`;
  }
}

/** The empty state of a tenant without workspaces (decision 319), mounted once at the root. */
export class LitEmptyTenant extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    draft: { state: true },
  };

  declare shell: LitShell;
  declare draft: string;
  private started = false;
  private readonly titleId = uniqueId();

  constructor() {
    super();
    this.draft = "";
  }

  override connectedCallback(): void {
    const root = this.shell.workspaces?.root;
    if (!this.started && root) {
      this.started = true;
      new Listen(this, (changed) => root.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const shell = this.shell;
    const state = shell.workspaces?.root.getState();
    const { strings } = shell.context.config;
    const view = state ? emptyTenantView(state, strings) : null;
    if (!view) return nothing;
    const content = html`<div data-empty-tenant=${view.tenantId} class="flex flex-col gap-4">
      <h2 id=${this.titleId} class="text-lg font-semibold text-foreground">${view.title}</h2>
      <p class="text-sm text-muted-foreground">${view.body}</p>
      ${tenantPicker(shell)}
      <form
        class="flex gap-2"
        @submit=${(event: Event) => {
          event.preventDefault();
          void createWorkspace(shell.context.registry, this.draft).then((done) => {
            if (done) this.draft = "";
          });
        }}
      >
        <input
          type="text"
          class=${cn(fieldInput, "min-w-0 flex-1")}
          aria-label=${strings.newWorkspacePlaceholder}
          placeholder=${strings.newWorkspacePlaceholder}
          .value=${live(this.draft)}
          @input=${(event: Event) => {
            this.draft = inputValue(event);
          }}
        />
        <button type="submit" class=${textButton("primary")}>${strings.newWorkspace}</button>
      </form>
    </div>`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .initialFocus=${() => this.querySelector<HTMLElement>("[data-empty-tenant] input")}
      .panelClass=${"flex w-full max-w-md flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
