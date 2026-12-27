/**
 * The toast stack's rules (spec 05-shell §5), framework-free for every shell: what a toast shows
 * and announces, when a non-sticky one clears (5s, paused while it is hovered or holds focus), its
 * action (a registry call as the poster's caller, then dismissed) and the shell's own notices: Undo
 * after a trash, archive, move, copy or history restore from the UI, and "Card not found", an
 * expired share link, a refused undo and the one-shot sync notices.
 */
import {
  type CardNode,
  type CommandRegistry,
  conforms,
  HISTORY_RESTORE_OUTPUT,
  type JsonValue,
  MOVE_OUTPUT,
  type Notice,
  type NoticeLevel,
  selectSyncStatus,
  type ToolCalledDetail,
  type ToolResult,
  watch,
  type WorkspaceStore,
} from "@/core";
import { createdId, toolAnnouncement } from "./announce";
import { type ShellStrings, syncDroppedText, syncRejectedText } from "./strings";

/** How long a non-sticky toast shows (spec 05-shell §5). */
export const TOAST_MS = 5000;

/** The stack's notices: newest last, as the store keeps them. */
export const selectNotices = (state: { readonly notices?: readonly Notice[] }) =>
  state.notices ?? NO_NOTICES;

const NO_NOTICES: readonly Notice[] = [];

/** `role="alert"` for an error (assertive); the stack's polite region announces the rest. */
export function toastRole(level: NoticeLevel): "alert" | undefined {
  return level === "error" ? "alert" : undefined;
}

/** Whether a toast's action cannot run now (its `canCall` refuses): the button is disabled. */
export function actionBlocked(registry: CommandRegistry, notice: Notice): boolean {
  const { action } = notice;
  return !!action && registry.checkCall(action.tool, action.args, notice.caller ?? "ui") !== true;
}

/** Runs a toast's action as the caller that posted it, then dismisses the toast. */
export function runAction(registry: CommandRegistry, notice: Notice): void {
  const { action } = notice;
  if (!action) return;
  void registry.callTool(action.tool, action.args, notice.caller ?? "ui").then(() => {
    dismiss(registry, notice.id);
  });
}

/** `ui.notify.dismiss`, caller `ui`; a notice already gone is no error. */
export function dismiss(registry: CommandRegistry, id: string): void {
  if (registry.checkCall("ui.notify.dismiss", { id }, "ui") !== true) return;
  void registry.callTool("ui.notify.dismiss", { id }, "ui");
}

/**
 * `ui.notify` from the shell (caller `ui`), in a microtask: the shell posts from store listeners,
 * where a registry call would be re-entrant. Empty `text` posts nothing.
 */
export function notify(
  registry: CommandRegistry,
  level: NoticeLevel,
  text: string,
  action?: { label: string; tool: string; args: Record<string, string> },
): void {
  if (!text) return;
  const args = { level, text, ...(action ? { action } : {}) };
  queueMicrotask(() => {
    registry.callTool("ui.notify", args, "ui").catch(() => undefined);
  });
}

/** The toasts' clear timers: `hold` pauses one while it is hovered or holds focus. */
export interface ToastTimers {
  readonly hold: (id: string, reason: "hover" | "focus", held: boolean) => void;
  readonly dispose: () => void;
}

/**
 * Clears each non-sticky notice `TOAST_MS` after it arrived (`ui.notify.dismiss`), counting only
 * the time it was not held; a notice gone from the store loses its timer.
 */
export function createToastTimers(store: WorkspaceStore, registry: CommandRegistry): ToastTimers {
  const timers = new Map<
    string,
    {
      left: number;
      started: number;
      timer: ReturnType<typeof setTimeout> | undefined;
      holds: Set<string>;
    }
  >();
  const start = (id: string) => {
    const entry = timers.get(id);
    if (!entry || entry.holds.size > 0 || entry.timer !== undefined) return;
    entry.started = Date.now();
    entry.timer = setTimeout(() => dismiss(registry, id), entry.left);
  };
  const stop = (id: string) => {
    const entry = timers.get(id);
    if (entry?.timer === undefined) return;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    entry.left = Math.max(0, entry.left - (Date.now() - entry.started));
  };
  const sync = (notices: readonly Notice[]) => {
    const live = new Set(notices.map((n) => n.id));
    for (const [id, entry] of timers) {
      if (live.has(id)) continue;
      clearTimeout(entry.timer);
      timers.delete(id);
    }
    for (const notice of notices) {
      if (notice.sticky || timers.has(notice.id)) continue;
      timers.set(notice.id, { left: TOAST_MS, started: 0, timer: undefined, holds: new Set() });
      start(notice.id);
    }
  };
  sync(selectNotices(store.getState()));
  const off = watch(store, selectNotices, sync);
  return {
    hold: (id, reason, held) => {
      const entry = timers.get(id);
      if (!entry) return;
      if (held) {
        entry.holds.add(reason);
        stop(id);
      } else {
        entry.holds.delete(reason);
        start(id);
      }
    },
    dispose: () => {
      off();
      for (const entry of timers.values()) clearTimeout(entry.timer);
      timers.clear();
    },
  };
}

/** Tools whose `ui` calls get a success notice with Undo (spec 05-shell §5, §4.7). */
const UNDOABLE_TOOLS: ReadonlySet<string> = new Set([
  "workspace.card.trash",
  "workspace.card.archive",
  "workspace.card.move",
  "workspace.card.copy",
  "workspace.card.history.restore",
]);

/**
 * The success notice with Undo for a trash, archive, move, copy or history restore the UI made
 * (spec 05-shell §5): the live
 * region's sentence ("Moved … to the trash") and `workspace.undo` of exactly that change (its
 * audit entry), so the button is disabled once another change is newer. Undefined for any other
 * call, a failed one or one that logged no entry.
 */
export function undoNotice(
  tree: CardNode,
  strings: ShellStrings,
  detail: ToolCalledDetail,
  result: ToolResult,
  args?: JsonValue,
):
  | {
      readonly text: string;
      readonly action: { label: string; tool: string; args: { entryId: string } };
    }
  | undefined {
  if (detail.caller !== "ui" || detail.isError || detail.auditId === undefined) return undefined;
  if (!UNDOABLE_TOOLS.has(detail.tool)) return undefined;
  const content = result.structuredContent;
  const shaped =
    detail.tool === "workspace.card.copy"
      ? createdId(content) !== undefined
      : detail.tool === "workspace.card.history.restore"
        ? conforms(HISTORY_RESTORE_OUTPUT, content)
        : conforms(MOVE_OUTPUT, content);
  if (!shaped) {
    return undefined;
  }
  const text = toolAnnouncement(tree, strings, detail, result, args);
  if (!text) return undefined;
  return {
    text,
    action: { label: strings.undo, tool: "workspace.undo", args: { entryId: detail.auditId } },
  };
}

/**
 * The one-shot sync notices (spec 06-persistence-sync §7) as toasts: local edits a delete elsewhere
 * overrode (a warning) and mutations the server refused (an error), each when its list changes, and
 * each list once: a workspace keeps its last one, so a switch back to it is no new notice. Returns
 * the unsubscribe.
 */
export function watchSyncNotices(
  store: WorkspaceStore,
  registry: CommandRegistry,
  strings: ShellStrings,
): () => void {
  const shown = new WeakSet();
  const once = (list: object | undefined, post: () => void) => {
    if (!list || shown.has(list)) return;
    shown.add(list);
    post();
  };
  const stops = [
    watch(
      store,
      (state) => selectSyncStatus(state).dropped,
      (list, _previous, full) =>
        once(list, () =>
          notify(registry, "warning", syncDroppedText(strings, selectSyncStatus(full)) ?? ""),
        ),
    ),
    watch(
      store,
      (state) => selectSyncStatus(state).rejected,
      (list, _previous, full) =>
        once(list, () =>
          notify(registry, "error", syncRejectedText(strings, selectSyncStatus(full)) ?? ""),
        ),
    ),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
