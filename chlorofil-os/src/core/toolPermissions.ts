/**
 * The tool permission matrix (spec 07-commands §4.3): for every tool and every non-`ui` caller
 * kind, whether the caller sees the tool and what a call does, derived from the same rules the
 * registry applies. Pure; the registry supplies its tools and approval sets.
 */
import { approvalKey, needsConfirmation, policyAllows, visibleTo } from "./callerPolicy";
import type { AutoAllowPolicy, Caller, ToolDescriptor } from "./commandTypes";

/** The caller kinds the matrix covers: every one but `ui`, which never confirms. */
export const AGENT_CALLERS = ["external", "assistant", "iframe", "card"] as const;

export type AgentCaller = (typeof AGENT_CALLERS)[number];

/** A caller per kind for the visibility and confirmation rules, which read only the kind. */
const SAMPLE_CALLER: Readonly<Record<AgentCaller, Caller>> = {
  external: "external",
  assistant: "assistant",
  iframe: "iframe:permissions",
  card: "card:permissions",
};

/**
 * One cell. `hidden`: not offered. `runs`: no dialog. `asks`: the dialog, and its answer may be
 * remembered. `asksSometimes`: runs unless the arguments trigger `confirmWhen`, then the dialog
 * without remembering. `asksEveryTime`: the dialog on every call (destructive). `policy`,
 * `session`, `always`: would ask, but that pre-approval runs it.
 */
export type ToolPermissionState =
  | "hidden"
  | "runs"
  | "asks"
  | "asksSometimes"
  | "asksEveryTime"
  | "policy"
  | "session"
  | "always";

/** `key` (`<CallerKind>:<tool>`) is set where `ui.toolApprovals.set` applies. */
export interface ToolPermissionCell {
  readonly state: ToolPermissionState;
  readonly key?: string;
}

export interface ToolPermissionRow {
  readonly title: string;
  readonly tool: string;
  /** What the tool works on (`toolGroup`). */
  readonly group: string;
  readonly kind: "read" | "write" | "destructive";
  readonly cells: Readonly<Record<AgentCaller, ToolPermissionCell>>;
}

export interface PermissionTool {
  readonly descriptor: ToolDescriptor;
  readonly confirmWhen: boolean;
}

/** The three pre-approval sources of spec 07-commands §4.1. */
export interface PermissionApprovals {
  readonly policy: AutoAllowPolicy | undefined;
  readonly session: ReadonlySet<string>;
  readonly always: readonly string[];
}

/** The cell of `tool` for `kind`, in the lookup order of spec 07-commands §4.1. */
function cellOf(
  tool: PermissionTool,
  kind: AgentCaller,
  approvals: PermissionApprovals,
): ToolPermissionCell {
  const caller = SAMPLE_CALLER[kind];
  const { descriptor } = tool;
  if (!visibleTo(descriptor, caller)) return { state: "hidden" };
  const asks = needsConfirmation(descriptor, caller);
  if (!asks && !tool.confirmWhen) return { state: "runs" };
  if (policyAllows(approvals.policy, caller, descriptor.name)) return { state: "policy" };
  if (descriptor.annotations.destructiveHint) return { state: "asksEveryTime" };
  if (!asks) return { state: "asksSometimes" };
  const key = approvalKey(caller, descriptor.name);
  if (approvals.session.has(key)) return { state: "session", key };
  if (approvals.always.includes(key)) return { state: "always", key };
  return { state: "asks", key };
}

/**
 * Group ids in display order. A card type's own actions group as `type:<type>`, placed at `types`;
 * a tool no prefix matches falls into `other`.
 */
export const TOOL_GROUPS = [
  "find",
  "items",
  "types",
  "trash",
  "history",
  "templates",
  "notices",
  "people",
  "navigation",
  "transfer",
  "workspaces",
  "other",
] as const;

/** First match wins, so the specific `workspace.card.*` prefixes come before `workspace.card.`. */
const GROUP_PREFIXES: readonly (readonly [string, string])[] = [
  ["workspace.search", "find"],
  ["workspace.watch", "find"],
  ["workspace.card.get", "find"],
  ["workspace.card.list", "find"],
  ["workspace.card.query", "find"],
  ["workspace.card.trash", "trash"],
  ["workspace.card.delete", "trash"],
  ["workspace.card.restore", "trash"],
  ["workspace.card.archive", "trash"],
  ["workspace.trash.", "trash"],
  ["card.trash.", "trash"],
  ["workspace.card.history", "history"],
  ["workspace.history.", "history"],
  ["workspace.undo", "history"],
  ["workspace.redo", "history"],
  ["workspace.card.", "items"],
  ["workspace.share.", "items"],
  ["workspace.template.", "templates"],
  ["workspace.notify", "notices"],
  ["ui.notify", "notices"],
  ["workspace.people.", "people"],
  ["workspace.nav.", "navigation"],
  ["ui.", "navigation"],
  ["workspace.export", "transfer"],
  ["workspace.import", "transfer"],
  ["workspace.directory.", "workspaces"],
];

/** A `TOOL_GROUPS` id, or `type:<type>` for a card type's own actions. */
export function toolGroup(tool: string): string {
  for (const [prefix, group] of GROUP_PREFIXES) if (tool.startsWith(prefix)) return group;
  const own = /^card\.([^.]+)\./.exec(tool);
  return own?.[1] ? `type:${own[1]}` : "other";
}

/** Every `type:` group shares the `types` place. */
export function toolGroupRank(group: string): number {
  const at = (TOOL_GROUPS as readonly string[]).indexOf(
    group.startsWith("type:") ? "types" : group,
  );
  return at === -1 ? TOOL_GROUPS.length - 1 : at;
}

function kindOf(descriptor: ToolDescriptor): ToolPermissionRow["kind"] {
  if (descriptor.annotations.readOnlyHint) return "read";
  return descriptor.annotations.destructiveHint ? "destructive" : "write";
}

/**
 * Rows for every tool at least one non-`ui` caller sees, sorted by group, then title, then tool
 * name.
 */
export function toolPermissionRows(
  tools: Iterable<PermissionTool>,
  approvals: PermissionApprovals,
): ToolPermissionRow[] {
  const rows: ToolPermissionRow[] = [];
  for (const tool of tools) {
    const cells = Object.fromEntries(
      AGENT_CALLERS.map((kind) => [kind, cellOf(tool, kind, approvals)]),
    ) as Record<AgentCaller, ToolPermissionCell>;
    if (AGENT_CALLERS.every((kind) => cells[kind].state === "hidden")) continue;
    rows.push({
      title: tool.descriptor.title,
      tool: tool.descriptor.name,
      group: toolGroup(tool.descriptor.name),
      kind: kindOf(tool.descriptor),
      cells,
    });
  }
  return rows.sort(
    (a, b) =>
      toolGroupRank(a.group) - toolGroupRank(b.group) ||
      a.group.localeCompare(b.group) ||
      a.title.localeCompare(b.title) ||
      a.tool.localeCompare(b.tool),
  );
}
