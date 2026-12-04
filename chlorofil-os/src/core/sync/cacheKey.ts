/**
 * The `HttpStorageAdapter` cache keys (spec 06-persistence-sync §1.1) and a backend workspace's
 * audit log key (spec 07-commands §7): one set per base URL, workspace and principal, so a user
 * never boots from another user's cache or undoes their calls in the same browser profile. The
 * caches are IndexedDB scopes (decision 268); `localStorage` holds only the principal record under
 * the prefix. Pure.
 */

/** A short stable hash of `text` (djb2, base 36). */
export function hashOf(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33) ^ text.charCodeAt(i);
  return (hash >>> 0).toString(36);
}

/** `chlorofil:cache:<djb2 of baseUrl>:<ws>`: every cache entry of the workspace starts with it. */
export const cachePrefix = (base: string, workspaceId: string) =>
  `chlorofil:cache:${hashOf(base)}:${workspaceId}`;

/** The entry recording the last principal of the prefix, for an offline boot. */
export const principalKeyOf = (prefix: string) => `${prefix}:principal`;

/**
 * The principal part: `u<hash of the /me id>` when the backend serves `GET /me`, else
 * `t<hash of the bearer token>`, else "" (cookie or no auth: the browser profile is the user).
 */
export function principalOf(meId: string | null, token: string | null): string {
  if (meId) return `u${hashOf(meId)}`;
  if (token) return `t${hashOf(token)}`;
  return "";
}

/** The key of entry `suffix` ("" = the document cache, "sync" = the engine's) of `principal`. */
export function cacheKeyOf(prefix: string, principal: string, suffix: string): string {
  const owned = principal ? `${prefix}:${principal}` : prefix;
  return suffix ? `${owned}:${suffix}` : owned;
}

/** The keys among `keys` under `prefix` (itself or `<prefix>:…`) that are not in `keep`. */
function staleUnder(keys: Iterable<string>, prefix: string, keep: ReadonlySet<string>): string[] {
  const stale: string[] = [];
  for (const key of keys) {
    if ((key === prefix || key.startsWith(`${prefix}:`)) && !keep.has(key)) stale.push(key);
  }
  return stale;
}

/**
 * The keys among `keys` under `prefix` other than its principal record: in `localStorage` nothing
 * else belongs there (decision 268).
 */
export function staleLocalKeys(keys: Iterable<string>, prefix: string): string[] {
  return staleUnder(keys, prefix, new Set([principalKeyOf(prefix)]));
}

/** The keys among `keys` that are the prefix's cache entries (scopes) of another principal. */
export function staleCacheKeys(
  keys: Iterable<string>,
  prefix: string,
  principal: string,
): string[] {
  return staleUnder(
    keys,
    prefix,
    new Set([
      cacheKeyOf(prefix, principal, ""),
      cacheKeyOf(prefix, principal, "sync"),
      principalKeyOf(prefix),
    ]),
  );
}

/** A backend workspace's audit log key: `chlorofil:audit:<ws>[:<principal>]`. */
export const auditKeyOf = (workspaceId: string, principal: string) =>
  cacheKeyOf(`chlorofil:audit:${workspaceId}`, principal, "");

/** The keys among `keys` that are the workspace's audit logs of another principal. */
export function staleAuditKeys(
  keys: Iterable<string>,
  workspaceId: string,
  principal: string,
): string[] {
  const prefix = `chlorofil:audit:${workspaceId}`;
  return staleUnder(keys, prefix, new Set([auditKeyOf(workspaceId, principal)]));
}
