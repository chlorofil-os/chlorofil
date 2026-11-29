/**
 * The workspace directories and the device prefs' storage (spec 06-persistence-sync §1.1, §5.2,
 * decisions 105–108). Local: the listing on `<prefix>:workspaces`, each workspace on
 * `<prefix>:workspace:<id>` with its audit log on `<prefix>:audit:<id>`, the last active one on
 * `<prefix>:workspaces:active`. Backend: L1 `listWorkspaces` / `createWorkspace`, a rename as
 * `PATCH …/cards/root`, `DELETE /workspaces/{ws}` (decision 107), each workspace on its own
 * `HttpStorageAdapter`; an L0 backend keeps its configured workspace. The device prefs live on
 * `chlorofil:device`. Browser module: nothing runs at import time.
 */
import { isApprovalKey } from "../callerPolicy";
import { isPlainObject } from "../jsonSchema";
import {
  clampDockHeight,
  DEBUG_MODES,
  isDebugMode,
  newId,
  type ThemePreference,
  type WorkspaceId,
} from "../model";
import { auditKeyOf } from "../sync/cacheKey";
import type {
  DevicePrefs,
  WorkspaceDirectory,
  WorkspaceEntry,
  WorkspaceStorage,
} from "../workspaces";
import { createHttpStorageAdapter } from "./http";
import { createHttpClient, type HttpStorageConfig } from "./httpClient";
import { createLocalAuditStorage, createLocalStorageAdapter } from "./storage";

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

/** Reads `key` as JSON; undefined when missing, unreadable or invalid. */
function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

/** Writes `value` to `key`; a failed write (storage full or disabled) is a warning. */
function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn(`ChloroFilOS: ${key} not saved.`, error);
  }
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
  const onStorage = (event: StorageEvent) => {
    if (event.storageArea !== localStorage || event.key !== DEVICE_KEY) return;
    try {
      listener(parseDevicePrefs(event.newValue === null ? {} : JSON.parse(event.newValue)));
    } catch {
      listener({});
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

/** The valid entries of a stored listing. */
function parseEntries(value: unknown): WorkspaceEntry[] {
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
            title: item["title"],
            createdAt: item["createdAt"],
            openedAt: item["openedAt"],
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

/**
 * The local directory (decision 108): every key under `prefix` (default `chlorofil`, the app's;
 * a page with workspaces of its own passes another). A stored workspace is read only by its
 * adapter's `load`; `rename` rewrites one only when this page has not loaded it (the directory
 * tool renames a loaded one through its slice).
 */
export function createLocalWorkspaceDirectory(prefix = "chlorofil"): WorkspaceDirectory {
  const listKey = `${prefix}:workspaces`;
  const activeKey = `${prefix}:workspaces:active`;
  const workspaceKey = (id: WorkspaceId) => `${prefix}:workspace:${id}`;
  const auditKey = (id: WorkspaceId) => `${prefix}:audit:${id}`;
  const read = () => parseEntries(readJson(listKey));
  const write = (entries: readonly WorkspaceEntry[]) => writeJson(listKey, entries);
  const update = (id: WorkspaceId, change: (entry: WorkspaceEntry) => WorkspaceEntry) =>
    write(read().map((entry) => (entry.id === id ? change(entry) : entry)));

  return {
    list: () => Promise.resolve(read()),
    create: ({ title } = {}) => {
      const now = new Date().toISOString();
      const entries = read();
      const entry: WorkspaceEntry = {
        id: newId(),
        title: title ?? (entries.length === 0 ? UNTITLED : `${UNTITLED} ${entries.length + 1}`),
        createdAt: now,
        openedAt: now,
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
    lastActive: () => {
      try {
        return localStorage.getItem(activeKey) ?? undefined;
      } catch {
        return undefined;
      }
    },
    setLastActive: (id, at) => {
      try {
        localStorage.setItem(activeKey, id);
      } catch {
        return;
      }
      update(id, (entry) => ({ ...entry, openedAt: at }));
    },
    subscribe: (listener) => {
      const onStorage = (event: StorageEvent) => {
        if (event.storageArea !== localStorage || event.key !== listKey) return;
        try {
          listener(parseEntries(event.newValue === null ? [] : JSON.parse(event.newValue)));
        } catch {
          listener([]);
        }
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
  };
}

/** A failed backend request as an error with the operation and status. */
const failed = (what: string, res: Response) =>
  new Error(`The backend refused to ${what} the workspace (HTTP ${String(res.status)})`);

/**
 * The backend directory over `config`'s backend (decision 107): the listing from `GET
 * /workspaces` (every page), each workspace's `openedAt` kept on this device
 * (`chlorofil:workspaces:opened`, the backend does not know it), each on its own
 * `HttpStorageAdapter` with the audit log under `chlorofil:audit:<ws>[:<principal>]` (spec
 * 07-commands §7). Multi-workspace with a backend needs L1: at L0 the directory lists the
 * configured workspace only, refuses create and delete, and says so once on the console.
 */
export function createBackendWorkspaceDirectory(config: HttpStorageConfig): WorkspaceDirectory {
  const client = createHttpClient(config);
  const openedKey = "chlorofil:workspaces:opened";
  const activeKey = "chlorofil:workspaces:active";
  let level1: boolean | undefined;
  const opened = (): Record<string, string> => {
    const value = readJson(openedKey);
    return isPlainObject(value)
      ? Object.fromEntries(
          Object.entries(value).filter(
            (pair): pair is [string, string] => typeof pair[1] === "string",
          ),
        )
      : {};
  };
  const entryOf = (item: unknown, times: Record<string, string>): WorkspaceEntry | null => {
    if (!isPlainObject(item) || typeof item["id"] !== "string") return null;
    const createdAt = typeof item["createdAt"] === "string" ? item["createdAt"] : "";
    return {
      id: item["id"],
      title: typeof item["title"] === "string" ? item["title"] : UNTITLED,
      createdAt,
      openedAt: times[item["id"]] ?? createdAt,
    };
  };
  const hasL1 = async (): Promise<boolean> => {
    if (level1 !== undefined) return level1;
    const caps = client.caps() ?? (await client.fetchCapabilities().catch(() => null));
    if (!caps) return true;
    level1 = caps.levels.includes("L1");
    if (!level1) {
      console.info(
        "ChloroFilOS: the backend offers L0 only; multi-workspace needs L1, so the configured workspace is the only one.",
      );
    }
    return level1;
  };

  return {
    list: async () => {
      const times = opened();
      if (!(await hasL1())) {
        return [
          {
            id: config.workspaceId,
            title: UNTITLED,
            createdAt: "",
            openedAt: times[config.workspaceId] ?? "",
          },
        ];
      }
      const entries: WorkspaceEntry[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor === null ? "" : `?cursor=${encodeURIComponent(cursor)}`;
        const res = await client.request("GET", `/workspaces${query}`);
        if (!res.ok) throw failed("list", res);
        const body: unknown = await res.json();
        if (!isPlainObject(body) || !Array.isArray(body["items"])) break;
        for (const item of body["items"]) {
          const entry = entryOf(item, times);
          if (entry) entries.push(entry);
        }
        cursor = typeof body["next"] === "string" ? body["next"] : null;
      } while (cursor !== null);
      return entries;
    },
    create: async ({ title } = {}) => {
      if (!(await hasL1())) throw new Error("Creating a workspace needs an L1 backend");
      const id = newId();
      const res = await client.request("POST", "/workspaces", {
        body: { id, title: title ?? UNTITLED },
      });
      if (!res.ok) throw failed("create", res);
      const now = new Date().toISOString();
      const entry = entryOf(await res.json(), { [id]: now });
      if (!entry) throw new Error("The backend's new workspace is invalid");
      return entry;
    },
    rename: async (id, title) => {
      const path = `/workspaces/${encodeURIComponent(id)}/cards/root`;
      const got = await client.request("GET", path);
      const etag = got.headers.get("ETag");
      if (!got.ok || etag === null) throw failed("rename", got);
      const res = await client.request("PATCH", path, {
        body: { title },
        headers: { "If-Match": etag, "Content-Type": "application/merge-patch+json" },
      });
      if (!res.ok) throw failed("rename", res);
    },
    remove: async (id) => {
      if (!(await hasL1())) throw new Error("Deleting a workspace needs an L1 backend");
      const res = await client.request("DELETE", `/workspaces/${encodeURIComponent(id)}`);
      if (!res.ok && res.status !== 404) throw failed("delete", res);
      const { [id]: _gone, ...times } = opened();
      writeJson(openedKey, times);
    },
    adapterFor: (id): WorkspaceStorage => {
      const workspace = createHttpStorageAdapter({ ...config, workspaceId: id });
      return {
        workspace,
        audit: createLocalAuditStorage(() => auditKeyOf(id, workspace.principal())),
      };
    },
    lastActive: () => {
      try {
        return localStorage.getItem(activeKey) ?? undefined;
      } catch {
        return undefined;
      }
    },
    setLastActive: (id, at) => {
      try {
        localStorage.setItem(activeKey, id);
      } catch {
        return;
      }
      writeJson(openedKey, { ...opened(), [id]: at });
    },
    manages: () => level1 !== false,
  };
}
