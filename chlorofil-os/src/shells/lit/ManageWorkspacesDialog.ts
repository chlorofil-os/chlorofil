/**
 * "Manage workspaces…" (spec 05-shell §1.2, decision 108), `<chlorofil-lit-manage-workspaces>`,
 * as the Solid shell's `ManageWorkspacesDialog` and dialogs.ts `useManageWorkspaces`: one row per
 * workspace (`data-workspace-row`, shell-common `workspaceRows`, re-read on every directory and
 * tool list change) to open, rename and delete it, and "New workspace…", each a
 * `workspace.directory.*` call with caller `ui`. Delete asks first and is disabled with the tool's
 * reason on the last workspace. Rename and delete keep the dialog; opening or creating a workspace
 * closes it. The title form replaces "New workspace…" while open and takes focus (also when opened
 * with `create`); Cancel brings the button back with focus. Focus moves after the shell flush.
 * With more than one tenant the tenant picker heads it (decision 317); while member writes are
 * offered the tabs Workspaces and Members split it, Members drawing `<chlorofil-lit-members>`
 * (decision 318).
 */
import {
  html,
  nothing,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import type { WorkspaceId } from "@/core";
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
import { callUi } from "@/shell-common/controller";
import { fill } from "@/shell-common/strings";
import { membersOffered } from "@/shell-common/tenancy";
import {
  newWorkspaceArgs,
  rootTypeChoices,
  type WorkspaceRow,
  workspaceRows,
} from "@/shell-common/workspaces";
import { iconSpan } from "./controls";
import { textButton } from "@/shell-common/dialogParts";
import { inputValue } from "@/shell-common/inputEvents";
import { confirmDialog } from "./dialogState";
import { flushShell, ShellElement, uniqueId } from "./element";
import type { LitModalDialog } from "./ModalDialog";
import { Listen, toolsListen } from "./reactive";
import type { LitShell } from "./shell";
import { tenantPicker } from "./Tenancy";

/** A workspace being renamed or asked about. */
interface WorkspaceRef {
  readonly id: WorkspaceId;
  readonly title: string;
}

export class LitManageWorkspaces extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    create: { attribute: false },
    editing: { state: true },
    creating: { state: true },
    newTitle: { state: true },
    pendingDelete: { state: true },
    tab: { state: true },
  };

  declare shell: LitShell;
  declare create: boolean;
  onClose: (() => void) | undefined;
  declare editing: WorkspaceRef | null;
  declare creating: boolean;
  declare newTitle: string;
  declare pendingDelete: WorkspaceRef | null;
  declare tab: "workspaces" | "members";
  private started = false;
  private cancelled = false;
  private refocusNew = false;
  private readonly titleId = uniqueId();
  private readonly tabsId = uniqueId();

  constructor() {
    super();
    this.create = false;
    this.editing = null;
    this.creating = false;
    this.newTitle = "";
    this.pendingDelete = null;
    this.tab = "workspaces";
  }

  override connectedCallback(): void {
    if (!this.started) {
      this.started = true;
      this.creating = this.create;
      const { workspaces, context } = this.shell;
      toolsListen(this, context.registry);
      if (workspaces) new Listen(this, (changed) => workspaces.root.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  private rows(): readonly WorkspaceRow[] {
    const { workspaces, context } = this.shell;
    return workspaces ? workspaceRows(workspaces, context.registry, context.config.strings) : [];
  }

  private readonly close = () => {
    this.onClose?.();
  };

  private focusAfter(selector: string): void {
    void flushShell().then(() => this.querySelector<HTMLElement>(selector)?.focus());
  }

  private setCreating(now: boolean): void {
    this.creating = now;
    if (now) this.focusAfter("[data-new-workspace-title]");
    else if (this.refocusNew) this.focusAfter("[data-new-workspace]");
    this.refocusNew = false;
  }

  private saveRename(): void {
    const now = this.editing;
    if (this.cancelled || !now) {
      this.cancelled = false;
      return;
    }
    const title = now.title.trim();
    const row = this.rows().find((r) => r.id === now.id);
    if (title && row && title !== row.title) {
      void callUi(this.shell.context, "workspace.directory.rename", { workspaceId: now.id, title });
    }
    this.editing = null;
  }

  private readonly submitCreate = (event: Event) => {
    event.preventDefault();
    const args = newWorkspaceArgs(this.newTitle, event.currentTarget as HTMLFormElement);
    void callUi(this.shell.context, "workspace.directory.create", args);
    this.newTitle = "";
    this.creating = false;
    this.close();
  };

  private row(row: WorkspaceRow): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const editing = this.editing?.id === row.id ? this.editing : null;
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
                this.editing = { id: row.id, title: inputValue(event) };
              }}
              @blur=${() => {
                this.saveRename();
              }}
              @keydown=${(event: KeyboardEvent) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  this.saveRename();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  this.cancelled = true;
                  this.editing = null;
                }
              }}
            />`
          : html`<button
              type="button"
              class=${workspaceRowName}
              @click=${() => {
                if (!row.active) {
                  void callUi(shell.context, "workspace.directory.open", { workspaceId: row.id });
                }
                this.close();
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
                this.cancelled = false;
                this.editing = { id: row.id, title: row.title };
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
            this.pendingDelete = { id: row.id, title: row.title };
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
  protected override willUpdate(changed: PropertyValues): void {
    if (!changed.has("pendingDelete") || !changed.get("pendingDelete") || this.pendingDelete)
      return;
    const inner = this.querySelector<LitModalDialog>("chlorofil-lit-modal chlorofil-lit-modal");
    const play = inner?.leave();
    if (play) void this.updateComplete.then(play);
  }

  /** The tabs Workspaces and Members while member writes are offered (decision 318). */
  private tabs(): TemplateResult | typeof nothing {
    const { registry, config } = this.shell.context;
    if (!membersOffered(registry)) return nothing;
    return html`<div role="tablist" class=${dialogTabList}>
      ${(["workspaces", "members"] as const).map(
        (key) =>
          html`<button
            type="button"
            role="tab"
            id=${`${this.tabsId}-${key}`}
            data-workspaces-tab=${key}
            aria-selected=${String(this.tab === key)}
            aria-controls=${`${this.tabsId}-panel`}
            class=${cn(dialogTab, this.tab === key && dialogTabActive)}
            @click=${() => {
              this.tab = key;
            }}
          >
            ${key === "workspaces" ? config.strings.workspacesTab : config.strings.membersTab}
          </button>`,
      )}
    </div>`;
  }

  protected override render(): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const pending = this.pendingDelete;
    const members = this.tab === "members" && membersOffered(shell.context.registry);
    const content = html`<div class="flex items-center justify-between gap-2">
        <h2 id=${this.titleId} class="text-lg font-semibold text-foreground">
          ${strings.manageWorkspacesTitle}
        </h2>
        ${this.creating || members
          ? nothing
          : html`<button
              type="button"
              data-new-workspace=""
              class=${textButton("secondary", "inline-flex shrink-0 items-center gap-1.5")}
              @click=${() => {
                this.setCreating(true);
              }}
            >
              ${iconSpan({ name: "plus" }, 16, "h-4 w-4", shell.iconResolver)}
              ${strings.newWorkspace}
            </button>`}
      </div>
      ${tenantPicker(shell)} ${this.tabs()}
      ${members
        ? html`<div
            role="tabpanel"
            id=${`${this.tabsId}-panel`}
            aria-labelledby=${`${this.tabsId}-members`}
          >
            <chlorofil-lit-members .shell=${shell}></chlorofil-lit-members>
          </div>`
        : nothing}
      ${this.creating && !members
        ? html`<form class="flex gap-2" @submit=${this.submitCreate}>
            <input
              type="text"
              data-new-workspace-title=""
              class=${fieldInput}
              aria-label=${strings.newWorkspacePlaceholder}
              placeholder=${strings.newWorkspacePlaceholder}
              .value=${live(this.newTitle)}
              @input=${(event: Event) => {
                this.newTitle = inputValue(event);
              }}
            />
            ${this.rootTypes()}
            <button type="submit" class=${textButton("primary")}>${strings.addWorkspace}</button>
            <button
              type="button"
              class=${textButton("ghost")}
              @click=${() => {
                this.refocusNew = true;
                this.newTitle = "";
                this.setCreating(false);
              }}
            >
              ${strings.cancel}
            </button>
          </form>`
        : nothing}
      <ul class=${cn("flex max-h-80 flex-col gap-2 overflow-y-auto", members && "hidden")}>
        ${repeat(
          this.rows(),
          (row) => row.id,
          (row) => this.row(row),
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
            onCancel: () => {
              this.pendingDelete = null;
            },
            onConfirm: () => {
              void callUi(shell.context, "workspace.directory.delete", { workspaceId: pending.id });
              this.pendingDelete = null;
            },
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
