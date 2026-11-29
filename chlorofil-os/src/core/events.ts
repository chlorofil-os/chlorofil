/**
 * Shell DOM events (spec 09-architecture §6): names and detail types only. Outbound (shell → host)
 * events are dispatched on the workspace root element (`[data-chlorofil-workspace]`) by
 * core/browser/outbound.ts; inbound (card → shell) events are handled there by
 * core/browser/inbound.ts.
 */
import type { Caller } from "./commandTypes";
import type { CardId, SyncStatus, ThemeMode } from "./model";

export const FOCUS_CHANGE_EVENT = "chlorofil-focus-change";
export const SAVE_ERROR_EVENT = "chlorofil-save-error";
export const SYNC_STATUS_EVENT = "chlorofil-sync-status";
export const THEME_CHANGE_EVENT = "chlorofil-theme-change";
export const TOOL_CALLED_EVENT = "chlorofil-tool-called";
export const WORKSPACE_CHANGE_EVENT = "chlorofil-workspace-change";

export interface FocusChangeDetail {
  readonly id: CardId;
  /** Root..id. */
  readonly path: readonly CardId[];
}

export interface ThemeChangeDetail {
  readonly mode: ThemeMode;
}

export interface SaveErrorDetail {
  readonly message: string;
}

/** One finished registry call (spec 07-commands §2); the arguments are not included. */
export interface ToolCalledDetail {
  readonly caller: Caller;
  readonly tool: string;
  readonly isError: boolean;
  /** The audit entry it wrote (spec 07-commands §7), if any. */
  readonly auditId?: string;
}

/** Another workspace became the active one (decision 108). */
export interface WorkspaceChangeDetail {
  readonly workspaceId: string;
  /** Its name: the root's title. */
  readonly title: string;
}

export interface WorkspaceEventMap {
  [FOCUS_CHANGE_EVENT]: FocusChangeDetail;
  [THEME_CHANGE_EVENT]: ThemeChangeDetail;
  [SAVE_ERROR_EVENT]: SaveErrorDetail;
  [SYNC_STATUS_EVENT]: SyncStatus;
  [TOOL_CALLED_EVENT]: ToolCalledDetail;
  [WORKSPACE_CHANGE_EVENT]: WorkspaceChangeDetail;
}

export const NAVIGATE_EVENT = "chlorofil-navigate";
export const ZOOM_OUT_EVENT = "chlorofil-zoom-out";
export const SET_DATA_EVENT = "chlorofil-set-data";
export const ADD_CHILD_EVENT = "chlorofil-add-child";

export interface NavigateDetail {
  readonly id: CardId;
}

/** New data for the owning card; ignored unless the event comes from its full view. */
export interface SetDataDetail {
  readonly data: unknown;
}

/** A child of the owning card; ignored unless the event comes from its full view. */
export interface AddChildDetail {
  readonly type?: string;
  readonly data?: unknown;
}

/**
 * Card → shell events, dispatched by a view on any element inside its container with
 * `{ bubbles: true, composed: true }`. The owning card comes from the event path, never from
 * `detail`.
 */
export interface InboundEventMap {
  [NAVIGATE_EVENT]: NavigateDetail;
  [ZOOM_OUT_EVENT]: Record<string, never>;
  [SET_DATA_EVENT]: SetDataDetail;
  [ADD_CHILD_EVENT]: AddChildDetail;
}
