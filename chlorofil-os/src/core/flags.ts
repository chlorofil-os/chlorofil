/**
 * Feature flags (spec 08-assistant §4): each off by default, set by the shell
 * configuration through `BootOptions.flags` → `RegistryOptions.flags` (the registry's `flags`);
 * tools read them on their `ToolEnv`. Also the gates the flags open: `htmlAppProblem` and
 * `inlineAppDomains` for `assistant.htmlApps`, and `parseFlags` for the dev `?flags=` parameter.
 * Pure data and functions, no framework.
 */
import { callerKind } from "./callerPolicy";
import type { ToolEnv } from "./commandTypes";
import { isPlainObject } from "./jsonSchema";
import { type Refusal, refuse } from "./refusal";
import { getCardType } from "./registry";

export interface Flags {
  /** Tools exposed to `external` are registered with WebMCP (spec 07-commands §9). */
  readonly "external.webmcp": boolean;
  /**
   * An app's own tools (`appCapabilities.tools`) as `card.<type>.<tool>` while mounted (spec
   * 02-card-types §5.4).
   */
  readonly "iframe.appTools": boolean;
  /** The declarative `a2ui` card type is registered (spec 08-assistant §4). */
  readonly "assistant.a2ui": boolean;
  /**
   * The assistant and external agents may give an iframe card inline `html` (spec 02-card-types
   * §5.1).
   */
  readonly "assistant.htmlApps": boolean;
}

export const DEFAULT_FLAGS: Flags = {
  "external.webmcp": false,
  "iframe.appTools": false,
  "assistant.a2ui": false,
  "assistant.htmlApps": false,
};

export type FlagName = keyof Flags;

export const FLAG_NAMES = Object.keys(DEFAULT_FLAGS) as readonly FlagName[];

/**
 * The flags a comma-separated list of names turns on (the dev `?flags=` parameter); unknown names
 * are left out.
 */
export function parseFlags(list: string): Partial<Flags> {
  const names = list.split(",").map((name) => name.trim());
  return Object.fromEntries(
    FLAG_NAMES.filter((name) => names.includes(name)).map((name) => [name, true]),
  );
}

/**
 * The origins an inline-HTML app's data would let it reach (spec 08-assistant §4): its
 * `connectDomains` and `resourceDomains`, when `data` holds `html`; empty otherwise. A
 * `workspace.card.create` holding any confirms for every caller but `ui` (decision 179).
 */
export function inlineAppDomains(data: unknown): readonly string[] {
  if (!isPlainObject(data) || typeof data["html"] !== "string") return [];
  const list = (key: string) => {
    const value = data[key];
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  };
  return [...list("connectDomains"), ...list("resourceDomains")];
}

/** A card, or what would become one: its type, data and (for a tree) children. */
export interface HtmlCandidate {
  readonly type?: string | undefined;
  readonly data?: unknown;
  readonly children?: readonly HtmlCandidate[];
}

/** Whether `card` or any card below it is of an `iframe` type with inline `html` in its data. */
function holdsHtml(card: HtmlCandidate): boolean {
  const def = card.type === undefined ? undefined : getCardType(card.type);
  if (def?.iframe && isPlainObject(card.data) && card.data["html"] !== undefined) return true;
  return (card.children ?? []).some(holdsHtml);
}

/**
 * Inline `html` for an iframe card type (the `app` type's source, spec 02-card-types §5.1) from the
 * assistant or an external agent: refused `notExposed` unless flag `assistant.htmlApps` is on (spec
 * 08-assistant §4). `card` is the card to create, an action's type with its arguments as `data`, or
 * an imported tree.
 */
export function htmlAppProblem(env: ToolEnv, tool: string, card: HtmlCandidate): true | Refusal {
  const kind = callerKind(env.caller);
  if (env.flags["assistant.htmlApps"] || (kind !== "assistant" && kind !== "external")) return true;
  if (!holdsHtml(card)) return true;
  const reason = `Inline HTML apps are not available to ${env.caller} (flag assistant.htmlApps)`;
  return refuse("notExposed", reason, { tool, caller: env.caller });
}
