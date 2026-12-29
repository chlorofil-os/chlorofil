/**
 * `HttpStorageAdapter` (spec 06-persistence-sync §1.1, §8): picks sync mode (L2) or document mode
 * on load, or, when the backend is unreachable, the mode its cache was written in. It owns the page
 * wiring both modes share: the poll interval, `visibilitychange`, `online` and the stream, all off
 * after `setLive(false)`, where saves are still pushed. Browser module: nothing runs at import
 * time.
 */
import type { CardId, SyncStatus } from "../model";
import type { Persisted } from "../sync/persisted";
import type { SyncMode } from "../sync/connection";
import { createDocumentMode } from "../sync/document";
import { createSyncEngine, hasSyncCache } from "../sync/engine";
import { createDocumentTransport } from "./documentTransport";
import { cacheOf, createHttpClient, type HttpClient, type HttpStorageConfig } from "./httpClient";
import { type BackendServices, createBackendServices } from "./services";
import { createSharing, type ShareApi } from "./shareClient";
import type { StorageAdapter } from "./storage";
import { createSyncTransport } from "./syncTransport";

export type { HttpStorageConfig } from "./httpClient";

export interface HttpStorageAdapter extends StorageAdapter {
  /** Called at once with the current status, then on every change. */
  onStatus(listener: (status: SyncStatus) => void): () => void;
  resolveConflict(id: CardId, keep: "mine" | "theirs"): void;
  readonly share: ShareApi;
  readonly services: BackendServices;
  /** The principal part of the cache and audit keys, resolved on `load`. */
  readonly principal: () => string;
}

const POLL_DEFAULT_S = 30;

/**
 * `GET /capabilities` runs on the first `load`, unless `client` (the backend directory's, for its
 * configured workspace) already has them.
 */
export function createHttpStorageAdapter(
  config: HttpStorageConfig,
  client: HttpClient = createHttpClient(config),
): HttpStorageAdapter {
  let firstLoad = true;
  const cache = cacheOf(client, "sync");
  const services = createBackendServices(client);
  const documentMode = () =>
    createDocumentMode(createDocumentTransport(client, services.takeSaveMeta), cacheOf(client, ""));
  let mode: SyncMode | null = null;
  const current = (): SyncMode => {
    mode ??= documentMode();
    return mode;
  };

  const sharing = createSharing(
    client,
    () => current().resync(),
    (id) => current().unsent?.(id) ?? false,
  );
  const hooks = { meta: services.metaFor, activity: services.receiveActivity };

  let polling: ReturnType<typeof setInterval> | undefined;
  let live = true;
  let connected = false;
  const onVisible = () => {
    if (document.visibilityState !== "visible") return;
    current().tick();
    sharing.retry();
  };
  const onOnline = () => {
    current().online();
    sharing.retry();
  };
  /** Polls at the interval the capabilities known now allow. */
  const poll = () => {
    const asked = config.pollSeconds;
    const seconds = Math.max(
      asked !== undefined && Number.isFinite(asked) ? asked : POLL_DEFAULT_S,
      client.caps()?.limits.pollMinSeconds ?? 0,
      1,
    );
    clearInterval(polling);
    polling = setInterval(onVisible, seconds * 1000);
  };
  client.onCapabilities(() => {
    if (connected) poll();
  });
  /** Turns the live connection (poll, `visibilitychange`, `online`, the stream) on or off. */
  const connect = (on: boolean) => {
    if (on === connected) return;
    connected = on;
    if (on) {
      poll();
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onOnline);
      current().start();
    } else {
      clearInterval(polling);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      current().stop();
    }
  };

  return {
    async load() {
      let capsError: unknown;
      const reused = firstLoad ? client.caps() : null;
      firstLoad = false;
      const caps =
        reused ??
        (await client.fetchCapabilities().catch((error: unknown) => {
          capsError = error;
          return null;
        }));
      await client.resolvePrincipal();
      const sync = caps ? caps.levels.includes("L2") : await hasSyncCache(cache);
      mode = sync ? createSyncEngine(createSyncTransport(client, hooks), cache) : documentMode();
      const loaded = await mode.load(capsError);
      if (loaded) sharing.seen(loaded);
      return loaded;
    },
    save(state) {
      current().save(state);
      sharing.seen(state);
      return Promise.resolve();
    },
    replace(state) {
      current().replace(state);
      sharing.seen(state);
      return Promise.resolve();
    },
    subscribe(listener) {
      const { channel } = current();
      const wrapped = (state: Persisted) => {
        sharing.seen(state);
        listener(state);
      };
      channel.listeners.add(wrapped);
      if (live) connect(true);
      return () => {
        channel.listeners.delete(wrapped);
        if (channel.listeners.size === 0) connect(false);
      };
    },
    async setLive(on) {
      live = on;
      if (!on) {
        connect(false);
        return;
      }
      await current().refresh();
      sharing.retry();
      if (live && current().channel.listeners.size > 0) connect(true);
    },
    onStatus(listener) {
      return sharing.onStatus(current().channel, listener);
    },
    resolveConflict(id, keep) {
      current().resolveConflict(id, keep);
    },
    share: sharing.share,
    services,
    principal: client.principal,
  };
}
