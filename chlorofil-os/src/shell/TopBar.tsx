import { Download, Search, Sparkles, Upload } from "lucide-react";
import { IconButton } from "@/components/ui";
import { useCommandRegistry, useToolList, useUiCall } from "@/bindings/react";
import { modKeyShortcut } from "@/lib/dom";
import { useShellModel } from "@/state/shellModel";
import { BarSeparator } from "./BarSeparator";
import { PanelToggle } from "./NavPanel";
import { PageHoldBanner } from "./PageHoldBanner";
import { SaveFailureBanner } from "./SaveFailureBanner";
import { SyncIndicator } from "./SyncIndicator";
import { toolReason } from "@/shell-common/controls";
import { jumpLabel } from "@/shell-common/strings";
import { WorkspaceBreadcrumb } from "./WorkspaceBreadcrumb";
import { InboxButton } from "./Inbox";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { ThemeToggleButton, WorkspaceMenu } from "./WorkspaceMenu";

/**
 * Top bar (layout `classic`, spec 05-shell §1.2), over the storage banner and the page-hold
 * indicator.
 */
export function TopBar() {
  const { actions, inbox, onConflicts } = useShellModel();
  const { strings, transfer } = actions.config;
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
        <PanelToggle />
        <BarSeparator />
        <WorkspaceBreadcrumb className="flex-1" />
        <IconButton
          icon={Search}
          label={jumpLabel(strings)}
          aria-keyshortcuts={modKeyShortcut("K")}
          className="shrink-0"
          onClick={() => void call("ui.switcher.open")}
        />
        <ThemeToggleButton />
        {transfer.export ? (
          <IconButton
            icon={Download}
            label={strings.exportLabel}
            disabledReason={why("workspace.export")}
            className="shrink-0"
            onClick={() => void call("workspace.export")}
          />
        ) : null}
        {transfer.import ? (
          <IconButton
            icon={Upload}
            label={strings.importLabelShort}
            disabledReason={why("workspace.import")}
            className="shrink-0"
            onClick={() => void call("workspace.import")}
          />
        ) : null}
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
        {inbox ? <InboxButton inbox={inbox} /> : null}
        <WorkspaceMenu />
      </div>
      <SaveFailureBanner />
      <PageHoldBanner />
    </header>
  );
}
