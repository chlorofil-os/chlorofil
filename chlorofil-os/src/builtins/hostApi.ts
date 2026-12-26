/**
 * What a native shell package exports for a host besides its mount (decision 282; spec
 * 09-architecture §7), the names `@chlorofil-os/react` exports: the localStorage factories for a
 * fixed directory's storage under an app's own keys, the workspace directories for `directory`, the
 * built-in type definitions an app with `builtInTypes: false` registers itself (`dockType` too,
 * which the dock needs; decision 285), the type ids of the built-ins core does not name, the mount
 * and shell option types, what a view needs for the shell prompts, page holds and tooltips
 * (decision 195), and the stage heading's id with `focusStageHeading` for app code that moves
 * focus the way the shell does (decision 285). Every native mount module
 * (`shells/<framework>/mount.ts`) re-exports this module.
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
