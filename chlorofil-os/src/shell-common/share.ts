/**
 * The Share dialog's rules (spec 06-persistence-sync §9.3, L4) as every shell draws them: the roles
 * offered, their labels, a principal's name and the `workspace.share.grant` arguments naming it, a
 * refusal in the app's words, and the arguments and result of Create link. Framework-free.
 */
import { type JsonObject, refusalOfResult, type Role, type ToolResult } from "@/core";
import type { LinkToken, Principal } from "@/core/browser/shareClient";
import { fill, resultText, type ShellStrings } from "./strings";

/** The roles a grant may have, and those a link may. */
export const SHARE_ROLES: readonly Role[] = ["viewer", "editor", "owner"];
export const LINK_ROLES: readonly LinkToken["role"][] = ["viewer", "editor"];

const LAST_OWNER = "urn:chlorofil:problem:last-owner";

export function roleLabel(strings: ShellStrings, role: Role): string {
  return role === "owner"
    ? strings.roleOwner
    : role === "editor"
      ? strings.roleEditor
      : strings.roleViewer;
}

/**
 * A refused share tool call in the app's words: `last-owner` by its Problem type, else its text.
 */
export function shareRefusedText(strings: ShellStrings, result: ToolResult): string {
  if (refusalOfResult(result)?.params["problem"] === LAST_OWNER) return strings.shareLastOwner;
  return fill(strings.shareFailed, { reason: resultText(strings, result) ?? "" });
}

/** How a principal reads: its display name, else email, id or kind. */
export const principalName = (p: Principal): string => p.displayName ?? p.email ?? p.id ?? p.kind;

/** The `workspace.share.grant` arguments naming `p`; null for a group (not editable here). */
export const principalArgs = (p: Principal): JsonObject | null =>
  p.kind === "email" && p.email
    ? { email: p.email }
    : p.kind === "user" && p.id
      ? { userId: p.id }
      : null;

/** `workspace.share.createLink`'s arguments: the role, and the date field's end of day, if set. */
export function createLinkArgs(role: LinkToken["role"], expiry: string): JsonObject {
  const expiresAt = expiry ? new Date(`${expiry}T23:59:59`).toISOString() : undefined;
  return { role, ...(expiresAt ? { expiresAt } : {}) };
}

/** The `#/s/<token>` URL a successful `workspace.share.createLink` returned, or undefined. */
export function createdLinkUrl(result: ToolResult | null): string | undefined {
  const content = result?.structuredContent;
  const url =
    content && typeof content === "object" && "url" in content ? content["url"] : undefined;
  return typeof url === "string" && url ? url : undefined;
}
