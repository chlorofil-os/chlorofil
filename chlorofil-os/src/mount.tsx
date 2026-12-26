/**
 * Public mount of the React shell (spec 09-architecture §5): `mountChlorofil(element, options)`
 * boots a workspace and renders the shell into `element`; it returns a `ChlorofilMount` handle
 * (decision 175). App card types register before it is called. Options absent = the default
 * ChloroFilOS. Also exports the localStorage factories for a fixed directory's storage under an
 * app's own keys (`createLocalStorageAdapter`, `createLocalAuditStorage`), the workspace
 * directories for `directory` (`createLocalWorkspaceDirectory`, `createBackendWorkspaceDirectory`,
 * `createFixedWorkspaceDirectory`), the
 * built-in type definitions an app with `builtInTypes: false` registers itself (`containerType`,
 * `noteType`, `trashType`, `linkType`, …, src/builtins), the type ids of the built-ins core does
 * not name (`NOTE_TYPE`, `QUERY_TYPE`, `FILE_TYPE`, `ASSISTANT_TYPE`, `A2UI_TYPE`; `a2uiType`
 * registers itself with flag `assistant.a2ui`), the shell option types (`ShellStrings`,
 * `ShellOptions`, `ShellChrome`) and what a view needs for the shell prompts, page holds and
 * tooltips (`ConfirmOptions`, `PickOptions`, `PickItem`, `PickValue`, `PageHold`, `HoldEntry`,
 * `TIP_ATTR`; decision 195), all public through `@chlorofil-os/react` (plan decision 147).
 */
import { StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import App from "./App";
import {
  type ChlorofilMount,
  createMountRuntime,
  type MountOptions,
} from "./shell-common/mountRuntime";
import { registerTypesFor } from "./builtins/register";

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
  const { layout, chrome, strings, sandboxOrigin, onError, locale, tiles, dock } = options;
  const { handle, boot, assistant, holds } = createMountRuntime(element, options, {
    registerTypes: registerTypesFor,
    unrender: () => root.unmount(),
  });
  const root: Root = createRoot(element);
  root.render(
    <StrictMode>
      <App
        boot={boot}
        {...(layout ? { layout } : {})}
        {...(chrome ? { chrome } : {})}
        {...(dock ? { dock } : {})}
        {...(strings ? { strings } : {})}
        {...(tiles ? { tiles } : {})}
        {...(locale ? { locale } : {})}
        {...(sandboxOrigin ? { sandboxOrigin } : {})}
        {...(onError ? { onError } : {})}
        assistant={assistant}
        holds={holds}
      />
    </StrictMode>,
  );
  return handle;
}
