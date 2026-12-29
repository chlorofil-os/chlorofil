/**
 * What a native shell package exports for a host besides its mount (spec 09-architecture §7), the
 * names `@chlorofil-os/react` exports. Every native mount module (`shells/<framework>/mount.ts`)
 * re-exports this module.
 */
export {
  type AuditStorage,
  createLocalAuditStorage,
  createLocalStorageAdapter,
} from "@/core/browser/storage";
export {
  createBackendWorkspaceDirectory,
  createFixedWorkspaceDirectory,
  createLocalWorkspaceDirectory,
} from "@/core/browser/workspaces";
export {
  A2UI_TYPE,
  a2uiType,
  ACTIVITY_TYPE,
  activityType,
  appType,
  APPROVALS_TYPE,
  approvalsType,
  ASSISTANT_TYPE,
  assistantType,
  containerType,
  DEBUG_TYPE,
  debugType,
  dockType,
  FILE_TYPE,
  fileType,
  linkType,
  NOTE_TYPE,
  noteType,
  QUERY_TYPE,
  queryType,
  SHORTCUTS_TYPE,
  shortcutsType,
  templatesType,
  trashType,
} from "./index";
export type { ShellChrome, ShellDock, ShellOptions, ShellStrings } from "@/shell-common/strings";
export {
  type ConfirmOptions,
  type HoldEntry,
  type PageHold,
  type PickItem,
  type PickOptions,
  type PickValue,
  TIP_ATTR,
} from "@/core";
export { focusStageHeading, STAGE_HEADING_ID } from "@/shell-common/stageHeading";
export type { MountOptions } from "@/shell-common/mountRuntime";
