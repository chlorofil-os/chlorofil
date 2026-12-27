/**
 * `HttpStorageAdapter` (spec 06-persistence-sync §1.1, §8): a `StorageAdapter` for any backend that
 * implements contract/openapi.yaml. On `load` it asks for the capabilities and delegates to one
 * mode: sync with L2 (core/sync/engine.ts over core/browser/syncTransport.ts), else document
 * (core/sync/document.ts over core/browser/documentTransport.ts), each with its device cache in
 * IndexedDB (core/browser/cacheDb.ts, decision 268), read before the mode starts. When the backend
 * is unreachable at load, the mode follows the cache (a sync-mode cache resumes sync mode). It owns
 * the page wiring both modes share (an import is the mode's `replace`: `POST …/import` when the
 * backend advertises `features.import`, spec 06-persistence-sync §8): the poll interval
 * `max(pollSeconds ?? 30s, limits.pollMinSeconds)` (set again when the capabilities arrive or
 * change while it runs), `visibilitychange`, `online` and the stream:
 * all off while the workspace is not the active one of a multi-workspace page (`setLive(false)`,
 * decision 105), where saves are still pushed; `setLive(true)` pulls once, then reconnects. At L4
 * it wires the share side (core/browser/shareClient.ts `createSharing`): the `share` API, and the
 * caller's roles in the status, asked for each loaded, delivered or saved state and when the
 * capabilities arrive late, and retried on the poll tick and `online`. Its `services`
 * (core/browser/services.ts) are identity, the people directory, the activity feed and
 * notifications; the sync transport carries their write meta (document mode: a save's one tool
 * call) and activity events. Browser module: nothing runs at import time.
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
  /** The listener is called at once with the current status, then on every change. */
  onStatus(listener: (status: SyncStatus) => void): () => void;
  resolveConflict(id: CardId, keep: "mine" | "theirs"): void;
  readonly share: ShareApi;
  readonly services: BackendServices;
  /**
   * The principal part of the cache and audit keys (spec 06-persistence-sync §1.1), resolved on
   * `load`.
   */
  readonly principal: () => string;
}

const POLL_DEFAULT_S = 30;

/**
 * Creates the adapter; `GET /capabilities` runs on the first `load`. `client`: one already made
 * for `config` (the backend directory's for its configured workspace, decision 250), whose
 * capabilities, when it has them, the first `load` uses instead of asking again.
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
  /** The live connection (poll, `visibilitychange`, `online`, the stream) on or off. */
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
