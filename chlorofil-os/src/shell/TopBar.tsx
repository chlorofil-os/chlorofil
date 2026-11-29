import { Download, Search, Sparkles, Upload } from "lucide-react";
import type { LayoutOptions, PanelState } from "@/core";
import type { ZoomTo } from "@/shell-common/cardDrag";
import type { DragController } from "@/shell-common/dragController";
import { IconButton } from "@/components/ui";
import { useCommandRegistry, useToolList, useUiCall } from "@/bindings/react";
import { modKeyShortcut } from "@/lib/dom";
import { BarSeparator } from "./BarSeparator";
import { PanelToggle } from "./NavPanel";
import { PageHoldBanner } from "./PageHoldBanner";
import { SaveFailureBanner } from "./SaveFailureBanner";
import { SyncIndicator } from "./SyncIndicator";
import { toolReason } from "@/shell-common/controls";
import { jumpLabel, type ShellStrings } from "@/shell-common/strings";
import { WorkspaceBreadcrumb } from "./WorkspaceBreadcrumb";
import { InboxButton } from "./Inbox";
import type { InboxModel } from "@/shell-common/notifications";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { ThemeToggleButton, WorkspaceMenu } from "./WorkspaceMenu";

/**
 * Top bar (layout `classic`, spec 05-shell §1.2): panel toggle, breadcrumb, the workspace actions
 * (Jump to card, Theme, Export, Import, the sync indicator, Assistant last when offered), the bell
 * with the notification inbox and the workspace menu `[⋯]`. The save-failure banner and the
 * page-hold indicator are part of the top bar.
 */
export function TopBar({
  layout,
  panel,
  strings,
  crumbTrail,
  drag,
  navigate,
  onConflicts,
  inbox,
}: {
  layout: LayoutOptions;
  panel: PanelState;
  strings: ShellStrings;
  /** `chrome.crumbTrail`: the breadcrumb shows the forward trail (decision 186). */
  crumbTrail: boolean;
  drag: DragController;
  /** A crumb's navigation as a zoom (`CardActions.navigate`). */
  navigate: ZoomTo;
  onConflicts: () => void;
  inbox: InboxModel | null;
}) {
  const call = useUiCall();
  const registry = useCommandRegistry();
  const assistantOffered = useToolList("ui").some((t) => t.name === "ui.assistant.open");
  const why = (tool: string) => toolReason(registry, strings, tool, {});
  return (
    <header
      {...{ [ZOOM_SWAP_ATTR]: "top-bar" }}
      className="shrink-0 border-b border-border bg-card"
    >
      <div className="flex h-12 items-center gap-2 px-3">
        <PanelToggle panel={panel} strings={strings} />
        <BarSeparator />
        <WorkspaceBreadcrumb
          className="flex-1"
          strings={strings}
          trail={crumbTrail}
          drag={drag}
          navigate={navigate}
        />
        <IconButton
          icon={Search}
          label={jumpLabel(strings)}
          aria-keyshortcuts={modKeyShortcut("K")}
          className="shrink-0"
          onClick={() => void call("ui.switcher.open")}
        />
        <ThemeToggleButton strings={strings} />
        <IconButton
          icon={Download}
          label={strings.exportLabel}
          disabledReason={why("workspace.export")}
          className="shrink-0"
          onClick={() => void call("workspace.export")}
        />
        <IconButton
          icon={Upload}
          label={strings.importLabelShort}
          disabledReason={why("workspace.import")}
          className="shrink-0"
          onClick={() => void call("workspace.import")}
        />
        <SyncIndicator strings={strings} className="shrink-0 gap-1.5" onConflicts={onConflicts} />
        {assistantOffered ? (
          <IconButton
            icon={Sparkles}
            label={strings.assistant}
            disabledReason={why("ui.assistant.open")}
            className="shrink-0"
            onClick={() => void call("ui.assistant.open")}
          />
        ) : null}
        {inbox ? <InboxButton inbox={inbox} strings={strings} /> : null}
        <WorkspaceMenu layout={layout} panel={panel} strings={strings} onConflicts={onConflicts} />
      </div>
      <SaveFailureBanner strings={strings} />
      <PageHoldBanner strings={strings} />
    </header>
  );
}
