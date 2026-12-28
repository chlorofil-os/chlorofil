/**
 * The workspace directories and the device prefs' storage (spec 06-persistence-sync §1.4, §5.5,
 * decisions 105–108, 248, 250). Local: one tenant `local` (`<prefix>:tenant:active`), its listing
 * on `<prefix>:tenant:local:workspaces`, each workspace on `<prefix>:workspace:<id>` with its audit
 * log on `<prefix>:audit:<id>`, the last active one on `<prefix>:tenant:local:workspaces:active`.
 * Backend: the tenants of `GET /me` (decision 313), L1 `listWorkspaces` / `createWorkspace` of the
 * active tenant, a rename as `PATCH …/cards/root`, `DELETE /workspaces/{ws}` (decision 107), each
 * workspace on its own `HttpStorageAdapter`, the user stream's directory events; an L0 backend
 * keeps its configured workspace. Fixed: exactly one workspace on given storage. The device prefs
 * live on `chlorofil:device`. Browser module: nothing runs at import time.
 */
import { isApprovalKey } from "../callerPolicy";
import { isPlainObject, parseJson } from "../jsonSchema";
import {
  clampDockHeight,
  DEBUG_MODES,
  isDebugMode,
  newId,
  type ThemePreference,
  type WorkspaceId,
} from "../model";
import { auditKeyOf } from "../sync/cacheKey";
import { createRetry } from "../sync/retry";
import {
  type DevicePrefs,
  LOCAL_TENANT,
  LOCAL_USER,
  type MemberEntry,
  membershipChangeOf,
  principalOfMe,
  type TenantClient,
  type TenantEntry,
  type TenantId,
  type WorkspaceDirectory,
  type WorkspaceEntry,
  type WorkspaceStorage,
  type WorkspaceUser,
} from "../workspaces";
import { createHttpStorageAdapter } from "./http";
import {
  accepted,
  createHttpClient,
  done,
  type HttpStorageConfig,
  itemsOf,
  jsonOf,
} from "./httpClient";
import { createLocalAuditStorage, createLocalStorageAdapter } from "./storage";
import { followUserStream, STREAM_BACKOFF_MAX_MS } from "./userStream";

/** The device prefs' key (decision 106). */
export const DEVICE_KEY = "chlorofil:device";

/** The title of a workspace created without one. */
const UNTITLED = "Workspace";

const THEMES: readonly unknown[] = ["dark", "light", "system"];
const LAYOUTS: readonly unknown[] = ["cards", "classic"];
const SECTIONS: readonly unknown[] = ["pinned", "recent", "cards"];

/** The stored device prefs, each field kept only when valid; `{}` when none or unreadable. */
export function parseDevicePrefs(value: unknown): DevicePrefs {
  if (!isPlainObject(value)) return {};
  const { theme, shellLayout, panelVisible, collapsedSections, dockWidth, singleKeys } = value;
  const { panelWidth, dockHeight, debugModes, toolApprovals } = value;
  const sections = Array.isArray(collapsedSections)
    ? collapsedSections.filter((s): s is "pinned" | "recent" | "cards" => SECTIONS.includes(s))
    : undefined;
  const approvals = Array.isArray(toolApprovals)
    ? [...new Set(toolApprovals.filter(isApprovalKey))].sort()
    : undefined;
  return {
    ...(THEMES.includes(theme) ? { theme: theme as ThemePreference } : {}),
    ...(LAYOUTS.includes(shellLayout) ? { shellLayout: shellLayout as "cards" | "classic" } : {}),
    ...(typeof panelVisible === "boolean" ? { panelVisible } : {}),
    ...(sections ? { collapsedSections: sections } : {}),
    ...(typeof dockWidth === "number" && Number.isFinite(dockWidth) ? { dockWidth } : {}),
    ...(typeof dockHeight === "number" && Number.isFinite(dockHeight)
      ? { dockHeight: clampDockHeight(dockHeight) }
      : {}),
    ...(typeof panelWidth === "number" && Number.isFinite(panelWidth) ? { panelWidth } : {}),
    ...(singleKeys === false ? { singleKeys: false as const } : {}),
    ...(Array.isArray(debugModes) && debugModes.some(isDebugMode)
      ? { debugModes: DEBUG_MODES.filter((m) => debugModes.includes(m)) }
      : {}),
    ...(approvals && approvals.length > 0 ? { toolApprovals: approvals } : {}),
  };
}

/** The `localStorage` item `key` as stored; undefined when missing, empty or unreadable. */
function readItem(key: string): string | undefined {
  try {
    const item = localStorage.getItem(key);
    return item === null || item === "" ? undefined : item;
  } catch {
    return undefined;
  }
}

/** Reads `key` as JSON; undefined when missing, unreadable or invalid. */
const readJson = (key: string): unknown => parseJson(readItem(key) ?? "");

/** Writes `value` to `key`; a failed write (storage full or disabled) is a warning. */
function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`ChloroFilOS: ${key} not saved.`, error);
  }
}

/** Calls `listener` with what another tab stored under `key`: undefined when removed or not JSON. */
function onStored(key: string, listener: (value: unknown) => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea !== localStorage || event.key !== key) return;
    listener(parseJson(event.newValue ?? ""));
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/** The device prefs on this device (decision 106). */
export function loadDevicePrefs(): DevicePrefs {
  return parseDevicePrefs(readJson(DEVICE_KEY));
}

/** Saves the device prefs; the store-only `systemTheme` stays out. */
export function saveDevicePrefs(prefs: DevicePrefs): void {
  const { systemTheme: _system, ...saved } = prefs;
  writeJson(DEVICE_KEY, saved);
}

/**
 * Another tab's device prefs (the cross-tab rule of spec 06-persistence-sync §1.1: the last write
 * wins, the theme included). Returns the unsubscribe.
 */
export function subscribeDevicePrefs(listener: (prefs: DevicePrefs) => void): () => void {
  return onStored(DEVICE_KEY, (value) => listener(parseDevicePrefs(value)));
}

/** The valid entries of a stored listing of tenant `tenantId`. */
function parseEntries(value: unknown, tenantId: TenantId): WorkspaceEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown) =>
    isPlainObject(item) &&
    typeof item["id"] === "string" &&
    typeof item["title"] === "string" &&
    typeof item["createdAt"] === "string" &&
    typeof item["openedAt"] === "string"
      ? [
          {
            id: item["id"],
            tenantId,
            title: item["title"],
            createdAt: item["createdAt"],
            openedAt: item["openedAt"],
            ...(typeof item["rootType"] === "string" ? { rootType: item["rootType"] } : {}),
          },
        ]
      : [],
  );
}

/** The stored workspace with its root titled `title`; the same value when it has no tree. */
function retitledDocument(value: unknown, title: string): unknown {
  if (!isPlainObject(value) || !isPlainObject(value["tree"])) return value;
  return { ...value, tree: { ...value["tree"], title } };
}

/** The listing as stored: the entries without the tenant id their key already names. */
const storedEntries = (entries: readonly WorkspaceEntry[]) =>
  entries.map(({ tenantId: _tenant, pending: _pending, role: _role, ...entry }) => entry);

/**
 * The local directory (decisions 108, 250): one tenant `local`, every key under `prefix` (default
 * `chlorofil`, the app's; a page with workspaces of its own passes another). A stored workspace is
 * read only by its adapter's `load`; `rename` rewrites one only when this page has not loaded it
 * (the directory tool renames a loaded one through its slice).
 */
export function createLocalWorkspaceDirectory(prefix = "chlorofil"): WorkspaceDirectory {
  const tenantId = LOCAL_TENANT.id;
  const tenantKey = `${prefix}:tenant:active`;
  const listKey = `${prefix}:tenant:${tenantId}:workspaces`;
  const activeKey = `${prefix}:tenant:${tenantId}:workspaces:active`;
  const workspaceKey = (id: WorkspaceId) => `${prefix}:workspace:${id}`;
  const auditKey = (id: WorkspaceId) => `${prefix}:audit:${id}`;
  const read = () => parseEntries(readJson(listKey), tenantId);
  const write = (entries: readonly WorkspaceEntry[]) => {
    writeJson(listKey, storedEntries(entries));
    if (readJson(tenantKey) !== tenantId) writeJson(tenantKey, tenantId);
  };
  const update = (id: WorkspaceId, change: (entry: WorkspaceEntry) => WorkspaceEntry) =>
    write(read().map((entry) => (entry.id === id ? change(entry) : entry)));

  return {
    tenant: () => tenantId,
    list: (tenant = tenantId) => Promise.resolve(tenant === tenantId ? read() : []),
    create: ({ title, rootType } = {}) => {
      const now = new Date().toISOString();
      const entries = read();
      const entry: WorkspaceEntry = {
        id: newId(),
        tenantId,
        title: title ?? (entries.length === 0 ? UNTITLED : `${UNTITLED} ${entries.length + 1}`),
        createdAt: now,
        openedAt: now,
        ...(rootType === undefined ? {} : { rootType }),
      };
      write([...entries, entry]);
      return Promise.resolve(entry);
    },
    rename: (id, title) => {
      update(id, (entry) => ({ ...entry, title }));
      const stored = readJson(workspaceKey(id));
      if (stored !== undefined) writeJson(workspaceKey(id), retitledDocument(stored, title));
      return Promise.resolve();
    },
    retitled: (id, title) => {
      if (read().some((entry) => entry.id === id && entry.title !== title)) {
        update(id, (entry) => ({ ...entry, title }));
      }
    },
    remove: (id) => {
      write(read().filter((entry) => entry.id !== id));
      try {
        localStorage.removeItem(workspaceKey(id));
        localStorage.removeItem(auditKey(id));
      } catch (error) {
        console.warn("ChloroFilOS: the deleted workspace's keys were not removed.", error);
      }
      return Promise.resolve();
    },
    adapterFor: (id) => ({
      workspace: createLocalStorageAdapter(workspaceKey(id)),
      audit: createLocalAuditStorage(auditKey(id)),
    }),
    lastActive: () => readItem(activeKey),
    setLastActive: (id, at) => {
      try {
        localStorage.setItem(activeKey, id);
      } catch {
        return;
      }
      update(id, (entry) => ({ ...entry, openedAt: at }));
    },
    subscribe: (listener) => onStored(listKey, (value) => listener(parseEntries(value, tenantId))),
  };
}

/** The active tenant on this device (decision 250). */
const TENANT_KEY = "chlorofil:tenant:active";
/** The user-stream event types the backend directory follows (decisions 252, 311). */
const DIRECTORY_EVENTS = ["directory.changed", "membership.changed", "user.reset"] as const;

/** A `TenantMember` of the wire as a `MemberEntry`; null when malformed. */
function tenantMemberOf(item: unknown): MemberEntry | null {
  if (!isPlainObject(item) || typeof item["userId"] !== "string") return null;
  const { userId, name, email, role } = item;
  return {
    id: userId,
    name: typeof name === "string" && name !== "" ? name : userId,
    ...(typeof email === "string" ? { email } : {}),
    role: typeof role === "string" ? role : "member",
  };
}

/** A `Tenant` of the wire as a `TenantEntry`; null when malformed. */
function tenantOf(item: unknown): TenantEntry | null {
  if (!isPlainObject(item) || typeof item["id"] !== "string") return null;
  const role = item["role"] === "admin" ? "admin" : "member";
  const name = typeof item["name"] === "string" && item["name"] !== "" ? item["name"] : item["id"];
  return { id: item["id"], name, role };
}

/**
 * The backend directory over `config`'s backend (decisions 107, 313): the user and its tenants
 * from `GET /me` (`principalOfMe`; without a signed-in user or a tenant row tenant `local`,
 * unscoped), the active tenant kept on `chlorofil:tenant:active`, the listing from `GET
 * /workspaces?tenant=<t>` (every page), a create posting `tenantId`, each workspace's `openedAt`
 * kept on this device per tenant (`chlorofil:tenant:<t>:workspaces:opened`, the backend does not
 * know it), each on its own `HttpStorageAdapter` with the audit log under
 * `chlorofil:audit:<ws>[:<principal>]` (spec 07-commands §7). The configured workspace
 * (`config.workspaceId`) is the one a device opens first. More than one workspace needs L1: at L0
 * the directory lists the configured workspace only, refuses create and delete, and says so once
 * on the console. While the backend cannot be reached (no capabilities yet) it lists one
 * workspace: this device's last active one (of the tenant chosen last on it), else the configured
 * one, which the boot opens from its adapter's cache (the adapter retries); with neither, the
 * listing rejects. The user, the tenants and the scoping are decided by the first `/me` read
 * after the backend answered; until then the directory stays on tenant `local`. With a listener
 * it asks for the capabilities again meanwhile (1 s → 30 s, at once on `online`); when they come
 * (its own fetch or the shared adapter's), it reads `/me` for the principal listeners, follows the
 * user stream and lists again. A first `/me` that fails is asked again the same way. With
 * `features.directoryEvents` and a listener it follows the user stream: `directory.changed` and a
 * root `membership.changed` of the active tenant re-list it, a tenant `membership.changed` or a
 * `directory.changed` reads `/me` again for the principal listeners, `user.reset` does both, the
 * first connect re-lists. `tenants` holds the tenant and member operations (decisions 315,
 * 316). The first adapter of the configured workspace shares the directory's client, so a boot asks
 * for the capabilities once.
 */
export function createBackendWorkspaceDirectory(config: HttpStorageConfig): WorkspaceDirectory {
  const client = createHttpClient(config);
  let tenantId: TenantId = LOCAL_TENANT.id;
  let scoped = false;
  let chosen = false;
  let principal: { readonly me: WorkspaceUser; readonly tenants: readonly TenantEntry[] } = {
    me: LOCAL_USER,
    tenants: [LOCAL_TENANT],
  };
  const openedKey = (tenant: TenantId) => `chlorofil:tenant:${tenant}:workspaces:opened`;
  const activeKeyOf = (tenant: TenantId) => `chlorofil:tenant:${tenant}:workspaces:active`;
  const activeKey = () => activeKeyOf(tenantId);
  let level1: boolean | undefined;
  let handedOver = false;
  const opened = (tenant: TenantId = tenantId): Record<string, string> => {
    const value = readJson(openedKey(tenant));
    return isPlainObject(value)
      ? Object.fromEntries(
          Object.entries(value).filter(
            (pair): pair is [string, string] => typeof pair[1] === "string",
          ),
        )
      : {};
  };
  const entryOf = (
    item: unknown,
    times: Record<string, string>,
    tenant: TenantId,
  ): WorkspaceEntry | null => {
    if (!isPlainObject(item) || typeof item["id"] !== "string" || item["id"] === "") return null;
    const createdAt = typeof item["createdAt"] === "string" ? item["createdAt"] : "";
    return {
      id: item["id"],
      tenantId: typeof item["tenantId"] === "string" && scoped ? item["tenantId"] : tenant,
      title: typeof item["title"] === "string" ? item["title"] : UNTITLED,
      createdAt,
      openedAt: times[item["id"]] ?? createdAt,
      ...(typeof item["rootType"] === "string" ? { rootType: item["rootType"] } : {}),
      ...(item["role"] === "viewer" || item["role"] === "editor" || item["role"] === "owner"
        ? { role: item["role"] }
        : {}),
    };
  };
  const entryListeners = new Set<(entries: readonly WorkspaceEntry[]) => void>();
  const principalListeners = new Set<
    (principal: { readonly me: WorkspaceUser; readonly tenants: readonly TenantEntry[] }) => void
  >();
  const listened = () => entryListeners.size > 0 || principalListeners.size > 0;
  let missing: "capabilities" | "me" | null = null;
  const askAgain = () => {
    retry.stop();
    if (!missing || !listened()) return;
    if (missing === "me") rereadPrincipal();
    else void client.fetchCapabilities().catch(waitToAsk);
  };
  const retry = createRetry(askAgain, STREAM_BACKOFF_MAX_MS);
  const waitToAsk = () => {
    if (missing && listened()) retry.schedule();
  };
  const stopAsking = () => {
    retry.stop();
    if (typeof window !== "undefined") window.removeEventListener("online", askAgain);
  };
  /**
   * `what` (the capabilities, then the first `/me` answer) could not be read: listeners wait for
   * it (the retry and `online`).
   */
  const waitFor = (what: "capabilities" | "me") => {
    missing = what;
    if (!listened() || typeof window === "undefined") return;
    window.addEventListener("online", askAgain);
    waitToAsk();
  };
  /** What was missing has come (or never will). */
  const arrived = () => {
    missing = null;
    retry.reset();
    stopAsking();
  };
  const capsNow = async () => {
    const caps = client.caps() ?? (await client.fetchCapabilities().catch(() => null));
    if (!caps) waitFor("capabilities");
    return caps;
  };
  const signedIn = () => client.caps()?.auth.some((scheme) => scheme.type !== "none") ?? false;
  const hasL1 = async (): Promise<boolean> => {
    if (level1 !== undefined) return level1;
    const caps = await capsNow();
    if (!caps) return true;
    level1 = caps.levels.includes("L1");
    if (!level1) {
      console.info(
        "ChloroFilOS: the backend offers L0 only; multi-workspace needs L1, so the configured workspace is the only one.",
      );
    }
    return level1;
  };
  const tenantPath = (id: TenantId) => `/tenants/${encodeURIComponent(id)}`;

  /**
   * `GET /me` read into `principal`; the first answer (capabilities without sign-in, or a user)
   * decides whether the listing is scoped and picks the active tenant (decision 313), stored as
   * the one chosen last for an offline start (decision 321), later ones only refresh it. Without
   * the backend, or with `/me` failing, nothing is decided yet and it is asked again (`waitFor`),
   * unless the answer is that nobody is signed in (401) or there is no `/me` (404, 501).
   */
  const readPrincipal = async () => {
    const caps = await capsNow();
    if (!caps) return principal;
    if (!signedIn()) {
      chosen = true;
      return principal;
    }
    const res = await client.request("GET", "/me").catch(() => null);
    if (!res?.ok) {
      void res?.body?.cancel();
      if (chosen) return principal;
      if (res && [401, 404, 501].includes(res.status)) arrived();
      else waitFor("me");
      return principal;
    }
    const read = principalOfMe(await res.json().catch(() => null));
    if (missing === "me") arrived();
    if (!read) return principal;
    const first = !chosen;
    chosen = true;
    if (read.tenants.length === 0) {
      principal = { me: read.me, tenants: [LOCAL_TENANT] };
      if (first) scoped = false;
      return principal;
    }
    principal = read;
    if (first) {
      scoped = true;
      const stored = readJson(TENANT_KEY);
      tenantId = read.tenants.find((t) => t.id === stored)?.id ?? read.tenants[0]?.id ?? tenantId;
      writeJson(TENANT_KEY, tenantId);
    }
    return principal;
  };

  /**
   * The one workspace listed without the backend's listing: at L0 the configured one; while the
   * backend cannot be reached this device's last active one (of the tenant chosen last on it,
   * else of the current one), else the configured one. Undefined when there is none.
   */
  const soleId = (): WorkspaceId | undefined => {
    const configured = config.workspaceId || undefined;
    if (client.caps() !== null) return configured;
    const stored = readJson(TENANT_KEY);
    const chosenLast = typeof stored === "string" ? readItem(activeKeyOf(stored)) : undefined;
    return chosenLast ?? readItem(activeKey()) ?? configured;
  };

  const list = async (tenant: TenantId = tenantId): Promise<readonly WorkspaceEntry[]> => {
    if (!scoped && tenant !== tenantId) return [];
    const times = opened(tenant);
    if (!(await hasL1()) || client.caps() === null) {
      if (tenant !== tenantId) return [];
      const id = soleId();
      if (id === undefined) {
        throw new Error(
          client.caps() === null
            ? "ChloroFilOS: the backend cannot be reached, and this device has opened none of its workspaces yet"
            : "ChloroFilOS: an L0 backend needs the configured workspaceId",
        );
      }
      return [{ id, tenantId, title: UNTITLED, createdAt: "", openedAt: times[id] ?? "" }];
    }
    const items = await itemsOf(client, "/workspaces", scoped ? { tenant } : {});
    return items.flatMap((item) => entryOf(item, times, tenant) ?? []);
  };

  let closeStream: (() => void) | null = null;
  const relist = () => {
    const tenant = tenantId;
    list()
      .then((entries) => {
        if (tenant !== tenantId) return;
        for (const listener of [...entryListeners]) listener(entries);
      })
      .catch((error: unknown) => {
        console.warn("ChloroFilOS: the workspace list was not read again.", error);
      });
  };
  /**
   * Reads `/me` for the principal listeners; the first answer also sets the tenant to follow and
   * list. A read that failed before any answer tells nobody: it is tried again.
   */
  const rereadPrincipal = () => {
    const first = !chosen;
    void readPrincipal().then((read) => {
      if (missing === "me") return;
      for (const listener of [...principalListeners]) listener(read);
      if (!first || !chosen) return;
      follow();
      if (entryListeners.size > 0) relist();
    });
  };
  const onEvent = ({ type, data }: { readonly type: string; readonly data: unknown }) => {
    if (type === "user.reset") {
      relist();
      rereadPrincipal();
      return;
    }
    if (type === "directory.changed") {
      if (isPlainObject(data) && data["tenantId"] === tenantId) relist();
      rereadPrincipal();
      return;
    }
    const change = membershipChangeOf(data);
    if (!change) return;
    if (change.scope === "tenant") rereadPrincipal();
    else if (change.tenantId === tenantId || !scoped) relist();
  };
  const follow = () => {
    if (closeStream || !signedIn() || client.caps()?.features?.directoryEvents !== true) return;
    closeStream = followUserStream(client, DIRECTORY_EVENTS, onEvent, relist);
  };
  const unfollow = () => {
    if (listened()) return;
    closeStream?.();
    closeStream = null;
    stopAsking();
  };
  client.onCapabilities(() => {
    if (missing !== "capabilities") return;
    arrived();
    if (!listened()) return;
    void readPrincipal().then((read) => {
      for (const listener of [...principalListeners]) listener(read);
      follow();
      if (entryListeners.size > 0) relist();
    });
  });

  const tenants: TenantClient = {
    get: async (id) => {
      const tenant = tenantOf(await jsonOf(await client.request("GET", tenantPath(id))));
      if (!tenant) throw new Error("The backend's tenant is invalid");
      return tenant;
    },
    creates: () => scoped && client.caps()?.features?.tenantCreate === true,
    create: async (name) => {
      const tenant = tenantOf(
        await jsonOf(await client.request("POST", "/tenants", { body: { name } })),
      );
      if (!tenant) throw new Error("The backend's new tenant is invalid");
      return tenant;
    },
    managesMembers: () => scoped && (client.caps()?.levels.includes("L4") ?? false),
    members: async (id) => {
      const items = await itemsOf(client, `${tenantPath(id)}/members`);
      return items.flatMap((item) => tenantMemberOf(item) ?? []);
    },
    addMember: async (id, who, role) => {
      const body = {
        principal: who.kind === "user" ? { kind: "user", id: who.id } : who,
        role,
      };
      const member = tenantMemberOf(
        await jsonOf(await client.request("POST", `${tenantPath(id)}/members`, { body })),
      );
      if (!member) throw new Error("The backend's new member is invalid");
      return member;
    },
    setMemberRole: async (id, userId, role) => {
      const res = await client.request(
        "PATCH",
        `${tenantPath(id)}/members/${encodeURIComponent(userId)}`,
        { body: { role }, headers: { "Content-Type": "application/merge-patch+json" } },
      );
      const member = tenantMemberOf(await jsonOf(res));
      if (!member) throw new Error("The backend's member is invalid");
      return member;
    },
    removeMember: async (id, userId) => {
      await done(
        await client.request("DELETE", `${tenantPath(id)}/members/${encodeURIComponent(userId)}`),
      );
    },
  };

  return {
    principal: readPrincipal,
    tenant: () => tenantId,
    activateTenant: (id) => {
      tenantId = id;
      writeJson(TENANT_KEY, id);
    },
    list,
    create: async ({ title, rootType, tenantId: tenant = tenantId } = {}) => {
      if (!(await hasL1())) throw new Error("Creating a workspace needs an L1 backend");
      const id = newId();
      const res = await client.request("POST", "/workspaces", {
        body: {
          id,
          title: title ?? UNTITLED,
          ...(rootType === undefined ? {} : { rootType }),
          ...(scoped ? { tenantId: tenant } : {}),
        },
      });
      const item = await jsonOf(res);
      const now = new Date().toISOString();
      const entry = entryOf(item, { [id]: now }, tenant);
      if (!entry) throw new Error("The backend's new workspace is invalid");
      writeJson(openedKey(tenant), { ...opened(tenant), [id]: now });
      return entry;
    },
    rename: async (id, title) => {
      const path = `/workspaces/${encodeURIComponent(id)}/cards/root`;
      const got = await accepted(await client.request("GET", path));
      const etag = got.headers.get("ETag");
      if (etag === null) throw new Error("The backend sent the workspace's root without an ETag");
      const res = await client.request("PATCH", path, {
        body: { title },
        headers: { "If-Match": etag, "Content-Type": "application/merge-patch+json" },
      });
      await accepted(res);
    },
    remove: async (id) => {
      if (!(await hasL1())) throw new Error("Deleting a workspace needs an L1 backend");
      const res = await client.request("DELETE", `/workspaces/${encodeURIComponent(id)}`);
      if (res.status !== 404 && res.status !== 410) await accepted(res);
      const { [id]: _gone, ...times } = opened();
      writeJson(openedKey(tenantId), times);
    },
    adapterFor: (id): WorkspaceStorage => {
      const shared = id === config.workspaceId && !handedOver;
      if (shared) handedOver = true;
      const workspace = shared
        ? createHttpStorageAdapter(config, client)
        : createHttpStorageAdapter({ ...config, workspaceId: id });
      return {
        workspace,
        audit: createLocalAuditStorage(() => auditKeyOf(id, workspace.principal())),
      };
    },
    lastActive: () => readItem(activeKey()) ?? (config.workspaceId || undefined),
    setLastActive: (id, at) => {
      try {
        localStorage.setItem(activeKey(), id);
      } catch {
        return;
      }
      writeJson(openedKey(tenantId), { ...opened(), [id]: at });
    },
    subscribe: (listener) => {
      entryListeners.add(listener);
      follow();
      if (missing) waitFor(missing);
      return () => {
        entryListeners.delete(listener);
        unfollow();
      };
    },
    subscribePrincipal: (listener) => {
      principalListeners.add(listener);
      follow();
      if (missing) waitFor(missing);
      return () => {
        principalListeners.delete(listener);
        unfollow();
      };
    },
    tenants,
    manages: () => level1 !== false,
  };
}

/**
 * A directory of exactly one workspace on `storage` (spec 09-architecture §5.1, decision 250), as
 * an L0 backend's: tenant `local`, no create or delete, a rename kept in memory (the root's title
 * travels with the workspace's own save).
 */
export function createFixedWorkspaceDirectory(
  storage: WorkspaceStorage,
  options: { readonly id?: WorkspaceId; readonly title?: string } = {},
): WorkspaceDirectory {
  const id = options.id ?? "workspace";
  let entry: WorkspaceEntry = {
    id,
    tenantId: LOCAL_TENANT.id,
    title: options.title ?? UNTITLED,
    createdAt: "",
    openedAt: "",
  };
  return {
    tenant: () => LOCAL_TENANT.id,
    list: (tenant = LOCAL_TENANT.id) => Promise.resolve(tenant === LOCAL_TENANT.id ? [entry] : []),
    create: () => Promise.reject(new Error("This directory holds one workspace only")),
    rename: (_id, title) => {
      entry = { ...entry, title };
      return Promise.resolve();
    },
    retitled: (_id, title) => {
      entry = { ...entry, title };
    },
    remove: () => Promise.reject(new Error("This directory holds one workspace only")),
    adapterFor: () => storage,
    lastActive: () => id,
    setLastActive: (_id, at) => {
      entry = { ...entry, openedAt: at };
    },
    manages: () => false,
  };
}
