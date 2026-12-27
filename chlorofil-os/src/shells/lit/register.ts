/**
 * The Lit shell's custom elements (`chlorofil-lit-*`), each defined once. The Lit
 * wrapper around the Web Components shell owns `chlorofil-lit-workspace`, so the shell's workspace
 * element is `chlorofil-lit-frame` and its root `chlorofil-lit-shell`.
 */
import { LitAddButton } from "./AddButton";
import { LitCardMenuButton } from "./CardMenuButton";
import { LitCardPicker } from "./CardPicker";
import { LitConflictDialog } from "./ConflictDialog";
import { LitDialogs } from "./Dialogs";
import { LitDockedCard } from "./DockedCard";
import { LitEditableTitle } from "./EditableTitle";
import { LitFieldsForm } from "./FieldsForm";
import { LitHistoryDialog } from "./HistoryDialog";
import { LitInboxButton } from "./InboxButton";
import { LitInboxDialog } from "./InboxDialog";
import { LitInlineTile } from "./InlineTile";
import { LitRecommendedActions } from "./RecommendedActions";
import { LitLayoutCalendar } from "./LayoutCalendar";
import { LitCellInput, LitLayoutTable } from "./LayoutTable";
import { LitManageWorkspaces } from "./ManageWorkspacesDialog";
import {
  LitAddChannel,
  LitChannelSection,
  LitEditChannel,
  LitNotificationSettings,
} from "./NotificationSettings";
import { LitFieldRow, LitSettingsDialog, LitSettingsView } from "./SettingsDialog";
import { LitShareDialog } from "./ShareDialog";
import { LitSyncIndicator } from "./SyncIndicator";
import { LitTabsLayout } from "./TabsLayout";
import { LitEmptyTenant, LitMembersPanel } from "./Tenancy";
import { LitThumbnail } from "./Thumbnail";
import { LitBreadcrumb } from "./Breadcrumb";
import { LitCardMenu } from "./CardMenu";
import { LitCardToolbar } from "./CardToolbar";
import { LitCardView } from "./CardView";
import { LitReorderLine } from "./drag";
import { LitToastStack } from "./ToastStack";
import { defineShellElement } from "./element";
import { LitIconGrid } from "./IconGrid";
import { LitIconViewHost } from "./IconViewHost";
import { LitLayout } from "./Layout";
import { LitPopupMenu, MENU_TAG } from "./menu";
import { LitModalDialog } from "./ModalDialog";
import { LitNavPanel } from "./NavPanel";
import { LitNavTree } from "./NavTree";
import { LitPanelToggle } from "./PanelToggle";
import { LitQuickSwitcher } from "./QuickSwitcher";
import { LitShellRoot } from "./ShellRoot";
import { LitStage } from "./Stage";
import { LitTileGrid } from "./TileGrid";
import { LitCanvas } from "./Canvas";
import { LitWorkspace } from "./Workspace";
import { LitWorkspaceMenu } from "./WorkspaceMenu";

/** Defines every element of the Lit shell that is not defined yet. */
export function defineLitShellElements(): void {
  defineShellElement("chlorofil-lit-shell", LitShellRoot);
  defineShellElement("chlorofil-lit-frame", LitWorkspace);
  defineShellElement("chlorofil-lit-stage", LitStage);
  defineShellElement("chlorofil-lit-view", LitCardView);
  defineShellElement("chlorofil-lit-inline-tile", LitInlineTile);
  defineShellElement("chlorofil-lit-recommended", LitRecommendedActions);
  defineShellElement("chlorofil-lit-icon-view", LitIconViewHost);
  defineShellElement("chlorofil-lit-layout", LitLayout);
  defineShellElement("chlorofil-lit-tabs-layout", LitTabsLayout);
  defineShellElement("chlorofil-lit-add-button", LitAddButton);
  defineShellElement("chlorofil-lit-tile-grid", LitTileGrid);
  defineShellElement("chlorofil-lit-canvas", LitCanvas);
  defineShellElement("chlorofil-lit-icon-grid", LitIconGrid);
  defineShellElement("chlorofil-lit-nav-panel", LitNavPanel);
  defineShellElement("chlorofil-lit-nav-tree", LitNavTree);
  defineShellElement("chlorofil-lit-panel-toggle", LitPanelToggle);
  defineShellElement("chlorofil-lit-breadcrumb", LitBreadcrumb);
  defineShellElement(MENU_TAG, LitPopupMenu);
  defineShellElement("chlorofil-lit-card-menu", LitCardMenu);
  defineShellElement("chlorofil-lit-workspace-menu", LitWorkspaceMenu);
  defineShellElement("chlorofil-lit-card-toolbar", LitCardToolbar);
  defineShellElement("chlorofil-lit-modal", LitModalDialog);
  defineShellElement("chlorofil-lit-switcher", LitQuickSwitcher);
  defineShellElement("chlorofil-lit-title", LitEditableTitle);
  defineShellElement("chlorofil-lit-thumbnail", LitThumbnail);
  defineShellElement("chlorofil-lit-card-menu-button", LitCardMenuButton);
  defineShellElement("chlorofil-lit-dock", LitDockedCard);
  defineShellElement("chlorofil-lit-layout-table", LitLayoutTable);
  defineShellElement("chlorofil-lit-cell-input", LitCellInput);
  defineShellElement("chlorofil-lit-layout-calendar", LitLayoutCalendar);
  defineShellElement("chlorofil-lit-sync-indicator", LitSyncIndicator);
  defineShellElement("chlorofil-lit-inbox-button", LitInboxButton);
  defineShellElement("chlorofil-lit-dialogs", LitDialogs);
  defineShellElement("chlorofil-lit-share-dialog", LitShareDialog);
  defineShellElement("chlorofil-lit-settings-dialog", LitSettingsDialog);
  defineShellElement("chlorofil-lit-settings-view", LitSettingsView);
  defineShellElement("chlorofil-lit-fields-form", LitFieldsForm);
  defineShellElement("chlorofil-lit-field-row", LitFieldRow);
  defineShellElement("chlorofil-lit-history-dialog", LitHistoryDialog);
  defineShellElement("chlorofil-lit-inbox-dialog", LitInboxDialog);
  defineShellElement("chlorofil-lit-notification-settings", LitNotificationSettings);
  defineShellElement("chlorofil-lit-channel-section", LitChannelSection);
  defineShellElement("chlorofil-lit-edit-channel", LitEditChannel);
  defineShellElement("chlorofil-lit-add-channel", LitAddChannel);
  defineShellElement("chlorofil-lit-card-picker", LitCardPicker);
  defineShellElement("chlorofil-lit-conflict-dialog", LitConflictDialog);
  defineShellElement("chlorofil-lit-manage-workspaces", LitManageWorkspaces);
  defineShellElement("chlorofil-lit-members", LitMembersPanel);
  defineShellElement("chlorofil-lit-empty-tenant", LitEmptyTenant);
  defineShellElement("chlorofil-lit-reorder-line", LitReorderLine);
  defineShellElement("chlorofil-lit-toasts", LitToastStack);
}
