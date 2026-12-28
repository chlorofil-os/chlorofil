/**
 * The polite live region (spec 05-shell §6.1) for every shell, worded by shell-common/announce.ts. The
 * same text again gets a trailing NBSP toggled, so a repeated message is read again.
 */
import { onDeleteHookFailed, type ToolCall, watch, type WorkspacesHandle } from "@/core";
import {
  assistantAnnouncement,
  openedAnnouncement,
  purgedAnnouncement,
  redoAnnouncement,
  toolAnnouncement,
  undoAnnouncement,
} from "./announce";
import { type Controller, createController, type ShellContext, type Stop } from "./controller";
import { fill } from "./strings";
import { announceSyncStatus } from "./syncStatus";
import { notify, undoNotice } from "./toasts";
import { announceSwitches } from "./workspaces";

export interface AnnounceSnapshot {
  /** The live region's text. */
  readonly text: string;
}

interface AnnounceOptions {
  /** How many cards the boot purged from the trash (spec 05-shell §4.6). */
  readonly purged: number;
  /** A call the card actions handled (shell-common/cardActionsController.ts `toolCalled`). */
  readonly toolCalled?: (call: ToolCall) => boolean;
  /** More than one workspace: each switch is announced (decision 108). */
  readonly workspaces?: WorkspacesHandle | null | undefined;
}

export interface AnnounceController extends Controller<AnnounceSnapshot> {
  /** Puts `text` in the live region; empty text announces nothing. */
  readonly announce: (text: string) => void;
}

const SILENT: AnnounceSnapshot = { text: "" };

const STEP_ANNOUNCEMENTS: Readonly<Partial<Record<string, typeof undoAnnouncement>>> = {
  "workspace.undo": undoAnnouncement,
  "workspace.redo": redoAnnouncement,
};

export function createAnnounceController(
  shell: ShellContext,
  options: AnnounceOptions,
): AnnounceController {
  const { store, registry, config } = shell;
  const { strings } = config;

  const { controller, state } = createController<AnnounceSnapshot>(SILENT, () => {
    const stops: Stop[] = [
      registry.onToolCalled(routeCall),
      onDeleteHookFailed(({ card }) =>
        announce(fill(strings.onDeleteFailed, { title: card.title })),
      ),
      watch(
        store,
        (workspace) => workspace.ui.focusId,
        (focusId, _previous, workspace) =>
          announce(openedAnnouncement(workspace.tree, strings, focusId)),
      ),
      announceSyncStatus(store, strings, announce),
    ];
    if (options.workspaces) stops.push(announceSwitches(options.workspaces, strings, announce));
    announce(purgedAnnouncement(strings, options.purged));
    return stops;
  });

  function announce(text: string): void {
    if (!text) return;
    state.update((current) => ({ text: current.text === text ? `${text}\u00a0` : text }));
  }

  function routeCall(call: ToolCall): void {
    if (options.toolCalled?.(call)) return;
    const { detail, result } = call;
    const step = STEP_ANNOUNCEMENTS[detail.tool];
    if (step) {
      const { text, refused } = step(strings, detail.isError, result);
      if (refused) notify(registry, "warning", text);
      else announce(text);
      return;
    }
    const tree = store.getState().tree;
    if (detail.caller === "assistant") {
      const tool = registry.listTools("assistant").find((t) => t.name === detail.tool);
      announce(assistantAnnouncement(tree, strings, tool, call));
      return;
    }
    const undoable = undoNotice(tree, strings, detail, result, call.args);
    if (undoable) {
      notify(registry, "success", undoable.text, undoable.action);
      return;
    }
    announce(toolAnnouncement(tree, strings, detail, result, call.args));
  }

  return { ...controller, announce };
}
