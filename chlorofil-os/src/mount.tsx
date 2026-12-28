/**
 * Public mount of the React shell (spec 09-architecture §5): `mountChlorofil(element, options)`
 * boots a workspace, renders the shell into `element` and returns a `ChlorofilMount` handle. App
 * card types register before it is called. It also exports what an app needs beside the mount
 * (decision 147): the storage and workspace-directory factories, the built-in type definitions an
 * app with `builtInTypes: false` registers itself, and the option, prompt and hold types.
 */
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "./shell-common/mountRuntime";
import { registerTypesFor } from "./builtins/register";
import { Shell } from "./shell/Shell";
import { WorkspaceProvider } from "./state/WorkspaceProvider";

export {
  type AuditStorage,
  createLocalAuditStorage,
  createLocalStorageAdapter,
} from "./core/browser/storage";
export {
  createBackendWorkspaceDirectory,
  createFixedWorkspaceDirectory,
  createLocalWorkspaceDirectory,
} from "./core/browser/workspaces";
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
} from "./builtins";
export type { ShellChrome, ShellDock, ShellOptions, ShellStrings } from "./shell-common/strings";
export {
  type ConfirmOptions,
  type HoldEntry,
  type PageHold,
  type PickItem,
  type PickOptions,
  type PickValue,
  TIP_ATTR,
} from "./core";

export { focusStageHeading, STAGE_HEADING_ID } from "./shell-common/stageHeading";

export type { ChlorofilMount, MountOptions } from "./shell-common/mountRuntime";

/**
 * Mounts the React shell into `element` on the shared mount runtime (shell-common/mountRuntime.ts:
 * types, root check, boot, page holds, the mount's custom properties, the handle and the dev
 * globals) and renders the app in StrictMode.
 */
export function mountChlorofil(element: HTMLElement, options: MountOptions = {}): ChlorofilMount {
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => root.unmount(),
  });
  const root: Root = createRoot(element);
  root.render(
    <StrictMode>
      <WorkspaceProvider boot={boot} options={options} assistant={assistant} holds={holds}>
        {(shell) => <Shell shell={shell} chrome={options.chrome} />}
      </WorkspaceProvider>
    </StrictMode>,
  );
  return handle;
}
