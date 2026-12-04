/**
 * What a native shell package exports for a host besides its mount (decision 282; spec
 * 09-architecture §7), the names `@chlorofil-os/react` exports: the localStorage factories for
 * `storage` under an app's own keys, the workspace directories for `workspaces.directory`, the
 * built-in type definitions an app with `builtInTypes: false` registers itself, the type ids of
 * the built-ins core does not name, the mount and shell option types, and what a view needs for
 * the shell prompts, page holds and tooltips (decision 195). Every native mount module
 * (`shells/<framework>/mount.ts`) re-exports this module.
 */
export {
  type AuditStorage,
  createLocalAuditStorage,
  createLocalStorageAdapter,
} from "@/core/browser/storage";
export {
  createBackendWorkspaceDirectory,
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
export type { MountOptions } from "@/shell-common/mountRuntime";
