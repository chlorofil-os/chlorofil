/**
 * The framework-free boot every shell shares (spec 09-architecture §5): load the workspace and the
 * audit log, create the store, the audit log and the command registry with the `workspace.*` and
 * card-type tools, seed a fresh workspace, purge the trash, attach the persistence loop. The React
 * mount (mount.tsx) and `<chlorofil-workspace>` (elements/workspace.ts) both boot through it; with
 * `BootOptions.workspaces` it boots more than one workspace (workspacesBoot.ts).
 */
import { domTileBreakpoint } from "./tiles";
import {
  type CardId,
  collectHistoryOrphans,
  createAuditLog,
  setFunctionWorkspace,
  createCommandRegistry,
  createStore,
  createValue,
  reducer,
  registerCardTypeTools,
} from "@/core";
import { historySteps } from "@/core/browser/history";
import { startWakeTimer } from "@/core/browser/wake";
import { startWebMcp } from "@/core/browser/webmcp";
import { registerWebMcpTools } from "@/core/browser/webmcpTools";
import { createHttpStorageAdapter, type HttpStorageConfig } from "@/core/browser/http";
import {
  createLocalAuditStorage,
  createPersistence,
  localAuditStorage,
  localStorageAdapter,
} from "@/core/browser/storage";
import { auditKeyOf } from "@/core/sync/cacheKey";
import {
  type Boot,
  type BootOptions,
  type BootStorage,
  type HistorySteps,
  loadAudit,
  loadReady,
  notifyHooks,
  noteWrites,
  PURGE_INTERVAL_MS,
  purgeTrash,
  registerTools,
  rootTypeProblem,
} from "./bootParts";
import { registerNotifyTools } from "./tools/notifyTools";
import { registerWatchTools } from "./tools/watchTools";
import { bootWorkspaces } from "./workspacesBoot";

export {
  type Boot,
  type BootOptions,
  type BootStorage,
  type HistorySteps,
  NO_HISTORY,
  rootTypeProblem,
  whenReady,
} from "./bootParts";

const APP_STORAGE: BootStorage = { workspace: localStorageAdapter, audit: localAuditStorage };

/**
 * A backend mount's storage: the HTTP adapter and the audit log under
 * `chlorofil:audit:<ws>[:<principal>]`, the principal the adapter resolves on load (spec
 * 07-commands §7).
 */
function backendStorage(backend: HttpStorageConfig): BootStorage {
  const workspace = createHttpStorageAdapter(backend);
  const key = () => auditKeyOf(backend.workspaceId, workspace.principal());
  return { workspace, audit: createLocalAuditStorage(key) };
}

/** One workspace on `storage` (no `BootOptions.workspaces`). */
async function bootOne(
  options: BootOptions,
  storage: BootStorage,
  history: HistorySteps,
  shell: { readonly dock?: boolean },
): Promise<Boot> {
  const problem = rootTypeProblem(options);
  if (problem) throw new Error(problem);
  const { flags, tiles, confirm } = options;
  const { state, unavailable, fresh } = await loadReady(storage, options, shell, {
    seedFresh: true,
  });
  const store = createStore(reducer, state);
  const audit = createAuditLog(fresh ? [] : loadAudit(storage.audit));
  const assistantScope = createValue<CardId | null>(null);
  const { services } = storage.workspace;
  const principal = createValue("");
  services
    ?.me()
    .then((me) => principal.set(me?.id ?? ""))
    .catch(() => undefined);
  const registry = createCommandRegistry(store, {
    audit,
    assistantScope: (current) => assistantScope.get() ?? current.ui.focusId,
    dev: import.meta.env.DEV,
    principal: principal.get,
    ...(flags ? { flags } : {}),
    ...(tiles ? { tiles } : {}),
    tileBreakpoint: domTileBreakpoint,
    ...(confirm ? { autoAllow: confirm } : {}),
  });
  registerTools(registry, audit, history, undefined, () => services);
  registerCardTypeTools(registry);
  setFunctionWorkspace(options.backend?.workspaceId);
  const offNotify = registerNotifyTools(registry, services ? notifyHooks(services) : null);
  const offWatch = registerWatchTools(
    registry,
    services
      ? { available: services.notifications.available, watches: services.notifications.watches }
      : null,
  );
  const offMeta = services ? noteWrites(registry, audit, services) : () => undefined;
  const offOrphans = services
    ? collectHistoryOrphans(
        audit,
        () => store.getState().tree,
        () => services.blobs,
      )
    : () => undefined;
  const purged = await purgeTrash(registry);
  if (purged > 0 && !unavailable) {
    const { tree, ui } = store.getState();
    await storage.workspace.save({ tree, ui }).catch((error: unknown) => {
      console.warn("ChloroFilOS: purged workspace not saved.", error);
    });
  }
  const persistence = createPersistence(store, storage.workspace, {
    unavailable,
    audit: { log: audit, storage: storage.audit },
  });
  const timer = setInterval(() => void purgeTrash(registry), PURGE_INTERVAL_MS);
  const offWake = startWakeTimer(store, registry);
  const offWebMcp = startWebMcp(registry, registry.flags);
  const offWebMcpTools = options.webmcpTools
    ? registerWebMcpTools(registry, options.webmcpTools)
    : () => undefined;
  const dispose = () => {
    persistence.dispose();
    clearInterval(timer);
    offWake();
    offWebMcp();
    offWebMcpTools();
    offNotify();
    offWatch();
    offMeta();
    offOrphans();
  };
  return {
    store,
    registry,
    audit,
    storage,
    persistence,
    unavailable,
    purged,
    dispose,
    assistantScope,
  };
}

/**
 * Returns a page's boot function (spec 09-architecture §5); the card types (the React mount's
 * `registerTypesFor`, the host page or the element's `registry` for `<chlorofil-workspace>`) are
 * registered before it runs; `history` is what Back and Forward move (default the browser's). Each
 * boot loads the workspace and the audit log, and creates the store, the audit log and the command
 * registry with the `workspace.*` tools (`workspace.template.use` included) and every card type's
 * `card.<type>.*` tools (spec 02-card-types §2.1, 06-persistence-sync §1.1, 07-commands). Once per
 * page, not once per effect run: StrictMode runs effects twice in dev, an invalid stored payload
 * must warn exactly once, and the mount exposes the same registry to the console in dev builds. A
 * boot that fails (an unregistered root type, a seed that throws) is not kept: the next call boots
 * again.
 *
 * Loading (bootParts.ts `loadReady`): the root-type check, a fresh workspace's root and cleared
 * audit log, the seed (saved at once), and `shell.dock: false` (a shell without a dock, spec
 * 05-shell §1.2 "Dock"): a card another shell docked is undocked in the loaded state, its parent
 * focused, before the store exists.
 *
 * After load the boot purges the trash, saving at once when that removed anything, then attaches
 * the persistence loop (spec 06-persistence-sync §1.1), so a write made as soon as the boot
 * resolves is saved (decision 267), and purges hourly until `dispose` (spec 05-shell §4.6), which
 * also stops the loop after a last flush; with or without a shell mounted. It registers the provision tools `workspace.notify`, `.notify.cancel`
 * and `workspace.people.list` over the adapter's `services` (none: local), and hands each audited
 * call's cards to them as write meta for the backend's activity feed. With flag `external.webmcp`
 * it registers the `external` tools with WebMCP until `dispose` (core/browser/webmcp.ts). With
 * `workspaces` the multi-workspace boot runs instead (workspacesBoot.ts).
 */
export function createBoot(
  options: BootOptions = {},
  history: HistorySteps = historySteps,
  shell: { readonly dock?: boolean } = {},
): () => Promise<Boot> {
  const { backend } = options;
  const storage = options.storage ?? (backend ? backendStorage(backend) : APP_STORAGE);
  const boot = options.workspaces
    ? () => bootWorkspaces(options, history, shell)
    : () => bootOne(options, storage, history, shell);
  let booting: Promise<Boot> | undefined;
  return () => {
    if (!booting) {
      const attempt = boot();
      booting = attempt;
      attempt.catch(() => {
        if (booting === attempt) booting = undefined;
      });
    }
    return booting;
  };
}
