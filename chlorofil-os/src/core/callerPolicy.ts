/**
 * Caller access policy (spec 07-commands §4): which tools a caller sees, which calls need
 * confirmation, the card arguments a scope check covers, and each caller's scope root. Pure
 * functions of the caller, the tool's descriptor and the state.
 */
import type { AutoAllowPolicy, Caller, CallerKind, ToolDescriptor } from "./commandTypes";
import { isPlainObject } from "./jsonSchema";
import type { CardId, WorkspaceState } from "./model";
import { selectPath } from "./selectors";

const APPROVAL_KEY_PATTERN = /^(external|assistant|iframe|card):.+$/;

/** Whether `value` is a valid `<CallerKind>:<tool>` approval key for a non-`ui` caller. */
export function isApprovalKey(value: unknown): value is string {
  return typeof value === "string" && APPROVAL_KEY_PATTERN.test(value);
}

/**
 * Key identifying a caller kind and tool for pre-approvals (spec 07-commands §4.1, decision 265).
 */
export function approvalKey(caller: Caller, tool: string): string {
  return `${callerKind(caller)}:${tool}`;
}

const NON_UI_CALLERS = new Set<string>(["external", "assistant", "iframe", "card"]);

/** Whether `rule` is a well-formed non-`ui` host auto-allow entry. */
function isAutoAllowRule(
  rule: unknown,
): rule is { readonly caller: CallerKind; readonly tools: readonly string[] | "*" } {
  if (!isPlainObject(rule)) return false;
  const caller = rule["caller"];
  const tools = rule["tools"];
  if (typeof caller !== "string" || !NON_UI_CALLERS.has(caller)) return false;
  return tools === "*" || (Array.isArray(tools) && tools.every((t) => typeof t === "string"));
}

/** Whether `value` has a valid `AutoAllowPolicy` shape (decision 265). */
export function isAutoAllowPolicy(value: unknown): value is AutoAllowPolicy {
  if (!isPlainObject(value)) return false;
  const allow = value["allow"];
  return allow === undefined || (Array.isArray(allow) && allow.every(isAutoAllowRule));
}

/** Whether the host's `autoAllow` policy permits `caller` to run `tool` without prompting. */
export function policyAllows(
  policy: AutoAllowPolicy | undefined,
  caller: Caller,
  tool: string,
): boolean {
  if (!policy || !Array.isArray(policy.allow)) return false;
  const kind = callerKind(caller);
  if (kind === "ui") return false;
  return policy.allow.some(
    (rule) =>
      isAutoAllowRule(rule) &&
      rule.caller === kind &&
      (rule.tools === "*" || rule.tools.includes(tool)),
  );
}

/** Sorted `<CallerKind>:<tool>` (or `<CallerKind>:*`) entries declared by `policy`. */
export function policyKeys(policy: AutoAllowPolicy | undefined): string[] {
  if (!policy || !Array.isArray(policy.allow)) return [];
  const keys = new Set<string>();
  for (const rule of policy.allow) {
    if (!isAutoAllowRule(rule) || rule.caller === "ui") continue;
    if (rule.tools === "*") keys.add(`${rule.caller}:*`);
    else for (const tool of rule.tools) keys.add(`${rule.caller}:${tool}`);
  }
  return [...keys].sort();
}

/** Arguments that name a card; the scope check applies to each (and to every id of `cardIds`). */
const CARD_ARGS = ["cardId", "cardIds", "parentId", "newParentId"] as const;

/**
 * The provision tools a card type reaches (decisions 111, 306): a view's `ctx.call` (caller
 * `card:<id>`) and an app frame through the `appHost` bridge (caller `iframe:<id>`), scoped to
 * the card.
 */
export const PROVISION_TOOLS: ReadonlySet<string> = new Set([
  "workspace.notify",
  "workspace.notify.batch",
  "workspace.notify.cancel",
  "workspace.people.list",
]);

/**
 * A provision call's arguments from a card (decision 111): `cardId` set to the card itself when
 * the tool takes one and the call names none.
 */
export function withOwnCard(
  tool: ToolDescriptor | undefined,
  args: Readonly<Record<string, unknown>>,
  id: CardId,
): Readonly<Record<string, unknown>> {
  const takesCard = !!tool && Object.hasOwn(tool.inputSchema.properties, "cardId");
  return takesCard && args["cardId"] === undefined ? { ...args, cardId: id } : args;
}

export function callerKind(caller: Caller): CallerKind {
  if (caller === "ui" || caller === "assistant" || caller === "external") return caller;
  return caller.startsWith("card:") ? "card" : "iframe";
}

/**
 * An app frame sees its card type's tools exposed to `iframe` and the provision allow-list; a
 * card view's `ctx.call` only the allow-list (spec 07-commands §4, decision 111); the others what
 * `exposedTo` names.
 */
export function visibleTo(tool: ToolDescriptor, caller: Caller): boolean {
  const kind = callerKind(caller);
  if (kind === "card") return PROVISION_TOOLS.has(tool.name);
  if (kind === "iframe") {
    return (
      PROVISION_TOOLS.has(tool.name) ||
      (tool.exposedTo.includes("iframe") && tool.name.startsWith("card."))
    );
  }
  return tool.exposedTo.includes(kind);
}

/**
 * Decided by caller and annotations, not per tool (spec 07-commands §4 decision); the UI's own
 * dialogs run before the call. A tool's `confirmWhen` adds calls every other caller confirms
 * (`needed`).
 */
export function needsConfirmation(tool: ToolDescriptor, caller: Caller, needed = false): boolean {
  switch (callerKind(caller)) {
    case "ui":
      return false;
    case "assistant":
    case "iframe":
    case "card":
      return needed || tool.annotations.destructiveHint;
    case "external":
      return needed || !tool.annotations.readOnlyHint;
  }
}

/**
 * The card ids `args` names, in argument order: `cardId`, each of `cardIds`, `parentId`,
 * `newParentId`.
 */
export function cardArgs(args: unknown): CardId[] {
  if (!isPlainObject(args)) return [];
  return CARD_ARGS.flatMap((key) => {
    const value: unknown = args[key];
    if (typeof value === "string") return [value];
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  });
}

/** Whether `id` lies in `caller`'s scope: its own card for a frame or a view, else the subtree. */
export function inScope(state: WorkspaceState, id: CardId, caller: Caller, scope: CardId): boolean {
  const kind = callerKind(caller);
  return kind === "iframe" || kind === "card"
    ? id === scope
    : selectPath(state.tree, id).some((n) => n.id === scope);
}

/**
 * The caller's scope root: `assistantScope` of the state for the assistant, its own card for an
 * app frame or a card view, none for the UI and external callers.
 */
export function scopeOf(
  caller: Caller,
  state: WorkspaceState,
  assistantScope: (state: WorkspaceState) => CardId,
): CardId | undefined {
  const kind = callerKind(caller);
  if (kind === "assistant") return assistantScope(state);
  if (kind === "iframe" || kind === "card") return caller.slice(caller.indexOf(":") + 1);
  return undefined;
}
