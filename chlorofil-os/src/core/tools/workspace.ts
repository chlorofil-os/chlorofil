/**
 * Shell tools `workspace.*` (spec 07-commands §5), registered at boot. Export and import need the
 * shell, which registers them (`registerTransferTools`, shell-common/tools/transfer.ts).
 */
import type { AuditLog } from "../audit";
import type { CommandRegistry } from "../commandTypes";
import { type CardToolHooks, registerCardTools } from "./cardTools";
import { registerHistoryTools, type ServerHistory } from "./historyTools";
import { type HistoryHooks, registerNavTools } from "./navTools";
import { registerQueryTool } from "./queryTool";
import { registerSearchTool } from "./searchTool";
import { registerTemplateTools } from "./templateTools";
import { registerTrashTools } from "./trashTools";
import { registerWakeTool } from "./wakeTool";

export interface WorkspaceToolHooks extends CardToolHooks {
  readonly audit: AuditLog;
  readonly history: HistoryHooks;
  /** The backend's card history while the mount has one. */
  readonly serverHistory?: () => ServerHistory | undefined;
}

/** Returns one function that unregisters them all. */
export function registerWorkspaceTools(
  registry: CommandRegistry,
  { audit, copyLink, history, serverHistory, blobs }: WorkspaceToolHooks,
): () => void {
  const offs = [
    ...registerCardTools(registry, {
      copyLink,
      undoHistory: audit.getEntries,
      ...(blobs ? { blobs } : {}),
    }),
    ...registerTemplateTools(registry),
    ...registerTrashTools(registry, blobs, audit.getEntries),
    ...registerNavTools(registry, history),
    ...registerSearchTool(registry),
    ...registerQueryTool(registry),
    ...registerWakeTool(registry),
    ...registerHistoryTools(registry, audit, serverHistory),
  ];
  return () => {
    for (const off of offs) off();
  };
}
