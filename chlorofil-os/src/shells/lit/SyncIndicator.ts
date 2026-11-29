/**
 * The save and sync status in the `classic` top bar (spec 05-shell §1.2, 06-persistence-sync
 * §1.1), `<chlorofil-lit-sync-indicator>`, as the Solid shell's `SyncIndicator`: "Saved",
 * "Syncing…", "Offline — N changes pending", "N conflicts" or "Not saved", text with its icon;
 * "N conflicts" is a button that opens the conflict dialog.
 */
import { html, type PropertyDeclarations, type TemplateResult, nothing } from "lit";
import { selectSyncStatus, type SyncStatus } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { focusRing, hoverSurface, syncStatusLine } from "@/shell-common/classes";
import { syncStatusText } from "@/shell-common/strings";
import { SYNC_STATUS_ICONS } from "@/shell-common/workspaceMenu";
import { iconSpan } from "./controls";
import { ShellElement } from "./element";
import type { LitShell } from "./shell";

const LINE = cn(syncStatusLine, "shrink-0 gap-1.5");

export class LitSyncIndicator extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
  };

  declare shell: LitShell;
  private status: WorkspaceController<SyncStatus> | undefined;

  override connectedCallback(): void {
    this.status ??= new WorkspaceController(this, this.shell.context.store, selectSyncStatus);
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const status = this.status?.value;
    if (!status) return nothing;
    const shell = this.shell;
    const text = syncStatusText(shell.context.config.strings, status);
    const ref = { name: SYNC_STATUS_ICONS[status.state] };
    if (status.state === "conflict") {
      return html`<button
        type="button"
        class=${cn(LINE, "rounded-sm px-1.5 py-1", hoverSurface, focusRing)}
        @click=${() => {
          shell.dialogs.showConflicts();
        }}
      >
        ${iconSpan(ref, 14, "shrink-0 text-primary", shell.iconResolver)} ${text}
      </button>`;
    }
    const alert = status.state === "error";
    return html`<div class=${LINE}>
      ${iconSpan(ref, 14, cn("shrink-0", alert && "text-primary"), shell.iconResolver)} ${text}
    </div>`;
  }
}
