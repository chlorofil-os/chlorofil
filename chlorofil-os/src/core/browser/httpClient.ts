/**
 * The HTTP side of `HttpStorageAdapter` (spec 06-persistence-sync §5.1, §8), shared by document
 * mode and the sync transport: requests with bearer token and CSRF echo, Problem parsing, `GET
 * /capabilities` (and who hears that they changed), type schema publishing (retried with backoff),
 * the sign-in link of the auth scheme in use (decision 272), and the principal the adapter's cache
 * is kept under (the cache itself in IndexedDB, core/browser/cacheDb.ts, decision 268). Platform
 * `fetch` only. Browser module: nothing runs at import time.
 */
import type { components } from "../contract/openapi";
import { isPlainObject, stringProp } from "../jsonSchema";
import { listCardTypes } from "../registry";
import type { CacheStore } from "../sync/cache";
import {
  cacheKeyOf,
  cachePrefix,
  principalKeyOf,
  principalOf,
  staleAuditKeys,
  staleCacheKeys,
  staleLocalKeys,
} from "../sync/cacheKey";
import type { BackendLink } from "../sync/connection";
import { type Problem, ProblemError, retried } from "../sync/problem";
import { createRetry } from "../sync/retry";
import { actionInputSchema } from "../tools/cards";
import { cacheScopes, createIdbCacheStore, deleteCacheScopes } from "./cacheDb";

type Capabilities = components["schemas"]["Capabilities"];
type AuthScheme = components["schemas"]["AuthScheme"];
type SchemaInfo = components["schemas"]["SchemaInfo"];
type CardActionSchema = components["schemas"]["CardActionSchema"];

/**
 * What the shell passes (spec 06-persistence-sync §8): cookie auth sets `credentials`, bearer auth
 * `getToken`.
 */
export interface HttpStorageConfig {
  /** Deployment base URL, e.g. `https://example.com/api/chlorofil` (no trailing slash needed). */
  readonly baseUrl: string;
  /** Workspace id (a UUID). */
  readonly workspaceId: string;
  readonly credentials?: "include";
  readonly getToken?: () => Promise<string | null>;
  /**
   * Seconds between polls (document mode) or pulls without a stream (L2) while the page is
   * visible; default 30 (also for a non-finite value), never below the backend's
   * `limits.pollMinSeconds` nor 1.
   */
  readonly pollSeconds?: number;
}

export interface HttpClient {
  readonly config: HttpStorageConfig;
  /** Base URL without a trailing slash. */
  readonly base: string;
  /** `/workspaces/<ws>`. */
  readonly wsPath: string;
  /** Null until `fetchCapabilities` succeeded. */
  readonly caps: () => Capabilities | null;
  /** Rejects with a ProblemError, or fetch's TypeError when the network fails. */
  readonly fetchCapabilities: () => Promise<Capabilities>;
  /** Counts the fetches that changed the capabilities (0 = none known yet). */
  readonly capsVersion: () => number;
  /**
   * Called after each fetch that changed the capabilities, e.g. the first one to succeed after a
   * load with the backend unreachable (spec 06-persistence-sync §8); returns the unsubscribe.
   */
  readonly onCapabilities: (listener: () => void) => () => void;
  /**
   * One request; rejects with a TypeError when the network fails (fetch's own), or on abort. A
   * `Blob` body goes as its bytes (`Content-Type` its type, default `application/octet-stream`),
   * any other as JSON.
   */
  readonly request: (
    method: "GET" | "PUT" | "POST" | "PATCH" | "DELETE",
    path: string,
    options?: { body?: unknown; headers?: Record<string, string>; signal?: AbortSignal },
  ) => Promise<Response>;
  /** `loginUrlOf` the capabilities' auth schemes, for a 401 (spec 06-persistence-sync §8). */
  readonly loginUrl: () => string | undefined;
  /**
   * With `features.schemasWrite` at L1: the registered types' metadata (`acceptsChildren`, the
   * placement fields) and actions (spec 06-persistence-sync §5.2). Once per capabilities fetch;
   * later calls do nothing. A publish that fails on the network, a 5xx, 429 or 412 is retried with
   * backoff (1 s → 60 s, ±20% jitter) until it succeeds or the capabilities are fetched again; any
   * other refusal is final (warned).
   */
  readonly publishSchemas: () => Promise<void>;
  /**
   * Binds the cache to the signed-in principal (spec 06-persistence-sync §1.1), after
   * `fetchCapabilities`: the `GET /me` id, else the bearer token's hash, else none; when that is
   * unknown (no capabilities, `/me` unreachable or failing) the principal recorded last (in
   * `localStorage`, the only entry under the workspace's cache prefix there). Deletes the other
   * principals' caches and audit logs of the workspace. Before it the cache is the no-principal
   * one.
   */
  readonly resolvePrincipal: () => Promise<void>;
  /** The principal part of the keys (core/sync/cacheKey.ts); "" before `resolvePrincipal`. */
  readonly principal: () => string;
  /** The scope of a mode's cache now: `suffix` "" = document mode's, "sync" = the engine's. */
  readonly cacheKey: (suffix: "" | "sync") => string;
}

/**
 * Where to sign in after a 401 (spec 06-persistence-sync §5.1, decision 272): the `loginUrl` of
 * the scheme the client uses (`bearer` with `getToken`, `cookie` with `credentials: "include"`),
 * else of the first scheme that has one.
 */
function loginUrlOf(
  auth: readonly AuthScheme[],
  config: Pick<HttpStorageConfig, "credentials" | "getToken">,
): string | undefined {
  const used = config.getToken ? "bearer" : config.credentials === "include" ? "cookie" : null;
  const own = auth.find((scheme) => scheme.type === used && scheme.loginUrl);
  return (own ?? auth.find((scheme) => scheme.loginUrl))?.loginUrl;
}

/** The Problem of a failed response; a body that is not one becomes `{ type: about:blank }`. */
export async function problemOf(res: Response): Promise<Problem> {
  const body: unknown = await res.json().catch(() => null);
  if (isPlainObject(body) && typeof body["type"] === "string") {
    const title = typeof body["title"] === "string" ? body["title"] : res.statusText;
    return { ...body, type: body["type"], title, status: res.status };
  }
  return { type: "about:blank", title: res.statusText || `HTTP ${res.status}`, status: res.status };
}

/** `res` itself, or its Problem thrown when the backend refused. */
export async function accepted(res: Response): Promise<Response> {
  if (!res.ok) throw new ProblemError(await problemOf(res));
  return res;
}

/** The JSON body of an accepted answer. */
export async function jsonOf<T = unknown>(res: Response): Promise<T> {
  return (await (await accepted(res)).json()) as T;
}

/** An accepted answer whose body nobody reads. */
export async function done(res: Response): Promise<void> {
  void (await accepted(res)).body?.cancel();
}

/**
 * The `items` of `GET path` with `params`, over every page (at most `maxPages`); an answer without
 * items ends the list.
 */
export async function itemsOf(
  client: HttpClient,
  path: string,
  params: Record<string, string> = {},
  maxPages = Infinity,
): Promise<unknown[]> {
  const items: unknown[] = [];
  const query = new URLSearchParams(params);
  for (let page = 0; page < maxPages; page += 1) {
    const search = query.toString();
    const body = await jsonOf(await client.request("GET", search ? `${path}?${search}` : path));
    if (!isPlainObject(body) || !Array.isArray(body["items"])) break;
    items.push(...(body["items"] as unknown[]));
    const next = stringProp(body, "next");
    if (!next) break;
    query.set("cursor", next);
  }
  return items;
}

/**
 * The registered card types as `PUT …/schemas` publishes them (spec 06-persistence-sync §5.2),
 * their `privatePaths` included (§9.4).
 */
function schemaTypes(): SchemaInfo["types"] {
  const types: SchemaInfo["types"] = {};
  for (const def of listCardTypes()) {
    const actions = Object.entries(def.actions ?? {}).map(
      ([name, action]): [string, CardActionSchema] => [
        name,
        {
          title: action.title,
          description: action.description,
          inputSchema: { ...actionInputSchema(action) },
          ...(action.outputSchema ? { outputSchema: { ...action.outputSchema } } : {}),
          annotations: { ...action.annotations },
        },
      ],
    );
    types[def.type] = {
      acceptsChildren:
        def.acceptsChildren === false || def.acceptsChildren === "any"
          ? def.acceptsChildren
          : [...def.acceptsChildren],
      ...(def.allowedParents ? { allowedParents: [...def.allowedParents] } : {}),
      ...(def.maxChildren ? { maxChildren: def.maxChildren } : {}),
      ...(def.maxPerParent ? { maxPerParent: def.maxPerParent } : {}),
      ...(def.singleton ? { singleton: true } : {}),
      ...(def.privatePaths?.length
        ? { privatePaths: def.privatePaths.map((p) => ({ path: p.path, level: p.level })) }
        : {}),
      ...(actions.length > 0 ? { actions: Object.fromEntries(actions) } : {}),
    };
  }
  return types;
}

const PUBLISH_BACKOFF_MAX_MS = 60_000;

/**
 * Whether a failed publish is tried again: the network, 5xx, 429, or 412 (the schemas changed
 * meanwhile).
 */
function publishRetried(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return (
    error instanceof ProblemError && (retried(error.problem.status) || error.problem.status === 412)
  );
}

/**
 * The client for `config`; cache scopes `chlorofil:cache:<djb2 of baseUrl>:<ws>[:<principal>]`
 * (core/sync/cacheKey.ts, spec 06-persistence-sync §1.1).
 */
export function createHttpClient(config: HttpStorageConfig): HttpClient {
  const base = config.baseUrl.replace(/\/+$/, "");
  const wsPath = `/workspaces/${encodeURIComponent(config.workspaceId)}`;
  const prefix = cachePrefix(base, config.workspaceId);
  let principal = "";
  let caps: Capabilities | null = null;
  let capsVersion = 0;
  const capsListeners = new Set<() => void>();
  let published: Capabilities | null = null;
  const publishRetry = createRetry(() => {
    if (published) void publish(published);
  }, PUBLISH_BACKOFF_MAX_MS);

  /**
   * Echoes the CSRF cookie named by a cookie-auth backend on unsafe methods (spec
   * 06-persistence-sync §5.1).
   */
  const csrfHeader = (): [string, string] | null => {
    const csrf = caps?.auth.find((scheme) => scheme.type === "cookie")?.csrf;
    if (!csrf?.cookie) return null;
    const prefix = `${csrf.cookie}=`;
    const cookie = document.cookie.split("; ").find((c) => c.startsWith(prefix));
    return cookie ? [csrf.header, decodeURIComponent(cookie.slice(prefix.length))] : null;
  };

  const request: HttpClient["request"] = async (
    method,
    path,
    { body, headers = {}, signal } = {},
  ) => {
    const all = new Headers(headers);
    const raw = body instanceof Blob;
    if (body !== undefined && !all.has("Content-Type")) {
      all.set("Content-Type", raw ? body.type || "application/octet-stream" : "application/json");
    }
    const token = path === "/capabilities" ? null : await config.getToken?.();
    if (token) all.set("Authorization", `Bearer ${token}`);
    const csrf = method === "GET" ? null : csrfHeader();
    if (csrf) all.set(csrf[0], csrf[1]);
    return fetch(`${base}${path}`, {
      method,
      headers: all,
      cache: "no-store",
      credentials: config.credentials ?? "same-origin",
      ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
  };

  /** The principal from the backend; null when it cannot say (offline, `/me` failing). */
  const onlinePrincipal = async (): Promise<string | null> => {
    if (!caps) return null;
    if (!caps.auth.some((scheme) => scheme.type !== "none")) return "";
    const token = (await config.getToken?.()) ?? null;
    const res = await request("GET", "/me").catch(() => null);
    if (!res) return null;
    if (res.status === 404 || res.status === 501) {
      void res.body?.cancel();
      return principalOf(null, token);
    }
    if (!res.ok) {
      void res.body?.cancel();
      return null;
    }
    const me: unknown = await res.json().catch(() => null);
    const id = isPlainObject(me) && typeof me["id"] === "string" ? me["id"] : null;
    return id ? principalOf(id, null) : principalOf(null, token);
  };

  /** One publish of `target`'s types; a retried failure schedules the next try with backoff. */
  const publish = async (target: Capabilities): Promise<void> => {
    try {
      const current = await accepted(await request("GET", `${wsPath}/schemas`));
      const tag = current.headers.get("ETag");
      void current.body?.cancel();
      const res = await request("PUT", `${wsPath}/schemas`, {
        body: { types: schemaTypes() },
        headers: tag ? { "If-Match": tag } : {},
      });
      await done(res);
    } catch (error) {
      if (published !== target) return;
      if (!publishRetried(error))
        console.warn("ChloroFilOS: card type schemas not published.", error);
      else publishRetry.schedule();
    }
  };

  return {
    config,
    base,
    wsPath,
    caps: () => caps,
    async fetchCapabilities() {
      const body = await jsonOf<Capabilities>(await request("GET", "/capabilities"));
      if (!Array.isArray(body.levels) || !body.levels.includes("L0")) {
        throw new ProblemError({
          type: "about:blank",
          title: "The backend has no level L0",
          status: 501,
        });
      }
      const next = { ...body, auth: Array.isArray(body.auth) ? body.auth : [] };
      const changed = caps === null || JSON.stringify(caps) !== JSON.stringify(next);
      caps = next;
      if (changed) {
        capsVersion += 1;
        for (const listener of [...capsListeners]) listener();
      }
      return caps;
    },
    capsVersion: () => capsVersion,
    onCapabilities(listener) {
      capsListeners.add(listener);
      return () => capsListeners.delete(listener);
    },
    request,
    loginUrl: () => loginUrlOf(caps?.auth ?? [], config),
    async publishSchemas() {
      if (!caps || published === caps) return;
      published = caps;
      publishRetry.stop();
      publishRetry.reset();
      if (!caps.levels.includes("L1") || !caps.features?.schemasWrite) return;
      await publish(caps);
    },
    async resolvePrincipal() {
      const online = await onlinePrincipal();
      try {
        const recorded = localStorage.getItem(principalKeyOf(prefix));
        principal = online ?? recorded ?? "";
        if (online !== null) localStorage.setItem(principalKeyOf(prefix), online);
        const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
        const present = keys.filter((k): k is string => k !== null);
        const stale = [
          ...staleLocalKeys(present, prefix),
          ...staleAuditKeys(present, config.workspaceId, principal),
        ];
        for (const k of stale) localStorage.removeItem(k);
      } catch {
        principal = online ?? "";
      }
      await cacheScopes(prefix)
        .then((scopes) => deleteCacheScopes(staleCacheKeys(scopes, prefix, principal)))
        .catch(() => undefined);
    },
    principal: () => principal,
    cacheKey: (suffix) => cacheKeyOf(prefix, principal, suffix),
  };
}

/** What both transports of `client` share: capabilities, schema publishing and sign-in. */
export function backendLink(client: HttpClient): BackendLink {
  return {
    ready: () => client.caps() !== null,
    async connect() {
      await client.fetchCapabilities();
    },
    publishSchemas: () => void client.publishSchemas(),
    loginUrl: client.loginUrl,
    imports: () => client.caps()?.features?.import === true,
  };
}

/**
 * A mode's cache of `client` in IndexedDB (spec 06-persistence-sync §1.1, decision 268): `""` =
 * document mode's (scope `chlorofil:cache:<hash>:<ws>[:<principal>]`), `"sync"` = the engine's
 * (`…:sync`).
 */
export function cacheOf(client: HttpClient, suffix: "" | "sync"): CacheStore {
  return createIdbCacheStore(() => client.cacheKey(suffix));
}
