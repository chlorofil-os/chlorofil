/**
 * "Manage workspaces…" (spec 05-shell §1.2, decisions 108, 317, 318; manageWorkspacesController.ts),
 * `<chlorofil-lit-manage-workspaces>`: the tenant picker, the tabs Workspaces and Members, and one
 * row per workspace. The title form replaces "New workspace…" while open and takes focus; Cancel
 * brings the button back with focus. Focus moves after the shell flush.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { ControllerStart, ControllerState } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  dialogTab,
  dialogTabActive,
  dialogTabList,
  fieldInput,
  rootTypeSelect,
  workspaceActiveBadge,
  workspaceRow,
  workspaceRowDelete,
  workspaceRowName,
  workspaceRowRename,
} from "@/shell-common/classes";
import { fill } from "@/shell-common/strings";
import {
  createManageWorkspacesController,
  MANAGE_TABS,
  type ManageWorkspacesController,
  type ManageWorkspacesSnapshot,
} from "@/shell-common/manageWorkspacesController";
import { newWorkspaceArgs, rootTypeChoices, type WorkspaceRow } from "@/shell-common/workspaces";
import { iconSpan } from "./controls";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { confirmDialog } from "./dialogState";
import { flushShell, ShellElement, uniqueId } from "./element";
import type { LitModalDialog } from "./ModalDialog";
import type { LitShell } from "./shell";
import { tenantPicker } from "./Tenancy";

export class LitManageWorkspaces extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    create: { attribute: false },
  };

  declare shell: LitShell;
  declare create: boolean;
  onClose: (() => void) | undefined;
  private manage: ManageWorkspacesController | undefined;
  private view: ControllerState<ManageWorkspacesSnapshot> | undefined;
  private asking = false;
  private readonly titleId = uniqueId();
  private readonly tabsId = uniqueId();

  constructor() {
    super();
    this.create = false;
  }

  override connectedCallback(): void {
    if (!this.manage) {
      const { shell, create, close } = this;
      this.manage = createManageWorkspacesController(shell.context, {
        workspaces: shell.workspaces,
        create,
        close,
      });
      this.view = new ControllerState(this, this.manage);
      new ControllerStart(this, this.manage);
    }
    super.connectedCallback();
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private focusAfter(selector: string): void {
    void flushShell().then(() => this.querySelector<HTMLElement>(selector)?.focus());
  }

  private row(
    manage: ManageWorkspacesController,
    view: ManageWorkspacesSnapshot,
    row: WorkspaceRow,
  ): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const editing = view.editing?.id === row.id ? view.editing : null;
    return html`<li data-workspace-row=${row.id} class=${workspaceRow}>
      <div class="flex min-w-0 flex-1 items-center gap-2">
        ${editing
          ? html`<input
              type="text"
              data-workspace-rename=""
              class=${fieldInput}
              aria-label=${strings.rename}
              .value=${live(editing.title)}
              @input=${(event: Event) => {
                manage.setRename(inputValue(event));
              }}
              @blur=${manage.saveRename}
              @keydown=${(event: KeyboardEvent) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  manage.saveRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  manage.cancelRename();
                }
              }}
            />`
          : html`<button
              type="button"
              class=${workspaceRowName}
              @click=${() => {
                manage.open(row);
              }}
            >
              ${row.title}
            </button>`}
        ${row.active
          ? html`<span class=${workspaceActiveBadge}>${strings.activeWorkspaceBadge}</span>`
          : nothing}
        ${row.pending
          ? html`<span class="text-xs text-muted-foreground">${strings.workspacePending}</span>`
          : nothing}
      </div>
      <div class="flex shrink-0 items-center gap-1">
        ${editing
          ? nothing
          : html`<button
              type="button"
              class=${textButton("ghost", workspaceRowRename)}
              @click=${() => {
                manage.startRename(row);
                this.focusAfter("[data-workspace-rename]");
              }}
            >
              ${strings.rename}
            </button>`}
        <button
          type="button"
          aria-label=${strings.deleteWorkspace}
          ?disabled=${row.deleteReason !== null}
          title=${row.deleteReason ?? strings.deleteWorkspace}
          aria-description=${row.deleteReason ?? nothing}
          class=${textButton("ghost", workspaceRowDelete)}
          @click=${() => {
            manage.askDelete(row);
          }}
        >
          ${iconSpan({ name: "trash-2" }, 16, "h-4 w-4", shell.iconResolver)}
        </button>
      </div>
    </li>`;
  }

  /** The root type select, with more than one of the mount's `rootTypes` (decision 298). */
  private rootTypes(): TemplateResult | typeof nothing {
    const { strings } = this.shell.context.config;
    const types = rootTypeChoices(this.shell.workspaces, strings);
    if (!types) return nothing;
    return html`<select
      name="rootType"
      data-new-workspace-root-type=""
      class=${rootTypeSelect}
      aria-label=${strings.newWorkspaceRootType}
    >
      ${types.options.map(
        (type) =>
          html`<option value=${type.value} ?selected=${type.value === types.value}>
            ${type.label}
          </option>`,
      )}
    </select>`;
  }

  /** The delete confirmation, a dialog nested in this one, leaves an exit copy as it closes. */
  protected override willUpdate(): void {
    const was = this.asking;
    this.asking = !!this.view?.value.pendingDelete;
    if (!was || this.asking) return;
    const inner = this.querySelector<LitModalDialog>("chlorofil-lit-modal chlorofil-lit-modal");
    const play = inner?.leave();
    if (play) void this.updateComplete.then(play);
  }

  /** The tabs Workspaces and Members while member writes are offered (decision 318). */
  private tabs(
    manage: ManageWorkspacesController,
    { tabs, tab }: ManageWorkspacesSnapshot,
  ): TemplateResult | typeof nothing {
    if (!tabs) return nothing;
    const { strings } = this.shell.context.config;
    return html`<div role="tablist" class=${dialogTabList}>
      ${MANAGE_TABS.map(
        (key) =>
          html`<button
            type="button"
            role="tab"
            id=${`${this.tabsId}-${key}`}
            data-workspaces-tab=${key}
            aria-selected=${String(tab === key)}
            aria-controls=${`${this.tabsId}-panel`}
            class=${cn(dialogTab, tab === key && dialogTabActive)}
            @click=${() => {
              manage.selectTab(key);
            }}
          >
            ${key === "workspaces" ? strings.workspacesTab : strings.membersTab}
          </button>`,
      )}
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { shell, manage } = this;
    const view = this.view?.value;
    if (!manage || !view) return nothing;
    const { strings } = shell.context.config;
    const { pendingDelete: pending, onMembers: members } = view;
    const content = html`<div class="flex items-center justify-between gap-2">
        <h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
          ${strings.manageWorkspacesTitle}
        </h2>
        ${view.creating || members
          ? nothing
          : html`<button
              type="button"
              data-new-workspace=""
              class=${textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
              @click=${() => {
                manage.startCreate();
                this.focusAfter("[data-new-workspace-title]");
              }}
            >
              ${iconSpan({ name: "plus" }, 16, "h-4 w-4", shell.iconResolver)}
              ${strings.newWorkspace}
            </button>`}
      </div>
      ${tenantPicker(shell)} ${this.tabs(manage, view)}
      ${members
        ? html`<div
            role="tabpanel"
            id=${`${this.tabsId}-panel`}
            aria-labelledby=${`${this.tabsId}-members`}
          >
            <chlorofil-lit-members .shell=${shell}></chlorofil-lit-members>
          </div>`
        : nothing}
      ${view.creating && !members
        ? html`<form
            class="flex gap-2"
            @submit=${(event: Event) => {
              event.preventDefault();
              const form = event.currentTarget as HTMLFormElement;
              manage.submitCreate(newWorkspaceArgs(view.newTitle, form));
            }}
          >
            <input
              type="text"
              data-new-workspace-title=""
              class=${fieldInput}
              aria-label=${strings.newWorkspacePlaceholder}
              placeholder=${strings.newWorkspacePlaceholder}
              .value=${live(view.newTitle)}
              @input=${(event: Event) => {
                manage.setNewTitle(inputValue(event));
              }}
            />
            ${this.rootTypes()}
            <button type="submit" class=${textButton("primary")}>${strings.addWorkspace}</button>
            <button
              type="button"
              class=${textButton("ghost")}
              @click=${() => {
                manage.cancelCreate();
                this.focusAfter("[data-new-workspace]");
              }}
            >
              ${strings.cancel}
            </button>
          </form>`
        : nothing}
      <ul class=${cn("flex max-h-80 flex-col gap-2 overflow-y-auto", members && "hidden")}>
        ${repeat(
          view.rows,
          (row) => row.id,
          (row) => this.row(manage, view, row),
        )}
      </ul>
      <div class="flex justify-end pt-2">
        <button type="button" class=${textButton()} @click=${this.close}>${strings.close}</button>
      </div>
      ${pending
        ? confirmDialog({
            destructive: true,
            title: strings.deleteWorkspace,
            message: fill(strings.deleteWorkspaceConfirm, { title: pending.title }),
            confirmLabel: strings.deleteWorkspace,
            cancelLabel: strings.cancel,
            onCancel: manage.cancelDelete,
            onConfirm: manage.confirmDelete,
          })
        : nothing}`;
    return html`<chlorofil-lit-modal
      .labelledBy=${this.titleId}
      .initialFocus=${() =>
        this.create ? this.querySelector<HTMLElement>("[data-new-workspace-title]") : null}
      .panelClass=${"flex w-full max-w-lg flex-col gap-4 rounded-xl bg-card p-6 text-card-foreground shadow-2xl"}
      .onDismiss=${this.close}
      .content=${content}
    ></chlorofil-lit-modal>`;
  }
}
