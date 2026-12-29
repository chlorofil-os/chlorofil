/**
 * What the sync engine's unit tests share: wire records and a scriptable `SyncTransport`, whose
 * `pull` and `push` a test replaces while the engine runs.
 */
import { createdStamps, ROOT_ID, UNSTAMPED } from "@/core/model";
import type { ServerRecord, WireCard } from "@/core/sync/diff";
import type { StreamHandlers, SyncTransport } from "@/core/sync/engine";
import type { Persisted } from "@/core/sync/persisted";

/** A live wire record of card `id` under root, with `fields` on top. */
export function wire(id: string, fields: Partial<WireCard> = {}): WireCard {
  return {
    id,
    parentId: ROOT_ID,
    orderKey: "V",
    type: "container",
    title: id,
    autoTitle: false,
    data: {},
    capabilities: {},
    ...createdStamps(UNSTAMPED),
    ...fields,
  };
}

/** `wire(id, fields)` as the server keeps it, at `rev`. */
export const record = (id: string, rev: string, fields: Partial<WireCard> = {}): ServerRecord => ({
  ...wire(id, fields),
  rev,
});

export const ROOT = record(ROOT_ID, "r0", { parentId: null, title: "Workspace" });

/** A pull answer: `changes` up to `checkpoint`. */
export const page = (changes: readonly unknown[], checkpoint: string, hasMore = false) => ({
  changes,
  checkpoint,
  hasMore,
});

/** One pushed mutation as the transport gets it. */
export interface Sent {
  readonly mutationId: string;
  readonly baseRev: string | null;
  readonly record: { readonly id: string; readonly deleted?: true; readonly title?: string };
}

/** A push answer applying every mutation of `batch`, at rev `rev(mutation)`. */
export const applied = (
  batch: readonly Sent[],
  rev = (m: Sent) => `${m.record.id}-${m.mutationId}`,
) => ({
  applied: batch.map((m) => ({ mutationId: m.mutationId, rev: rev(m) })),
  conflicts: [],
  rejected: [],
});

/** The scriptable transport: replace the fields of `net`; `sent` holds every pushed batch. */
export function rig(levels: { ready?: boolean; streams?: boolean; shares?: boolean } = {}) {
  const net = {
    ready: levels.ready ?? true,
    streams: levels.streams ?? false,
    shares: levels.shares ?? false,
    connect: (): Promise<void> => Promise.reject(new TypeError("offline")),
    pull: ((): Promise<unknown> => Promise.resolve(page([], "c"))) as (
      checkpoint: string | null,
    ) => Promise<unknown>,
    push: (batch: readonly Sent[]): Promise<unknown> => Promise.resolve(applied(batch)),
    stream: null as StreamHandlers | null,
    sent: [] as (readonly Sent[])[],
    pulls: [] as (string | null)[],
  };
  const transport: SyncTransport = {
    ready: () => net.ready,
    connect: () => net.connect(),
    publishSchemas: () => undefined,
    loginUrl: () => undefined,
    imports: () => false,
    streams: () => net.ready && net.streams,
    shares: () => net.ready && net.shares,
    workspaceTitle: () => Promise.resolve(null),
    limits: () => ({}),
    pull: (checkpoint) => {
      net.pulls.push(checkpoint);
      return net.pull(checkpoint);
    },
    push: (mutations) => {
      const batch = mutations as readonly Sent[];
      net.sent.push(batch);
      return net.push(batch);
    },
    importWorkspace: () => Promise.resolve(true),
    createDocument: () => Promise.resolve(true),
    openStream: (_from, handlers) => {
      net.stream = handlers;
      return Promise.resolve(() => {
        net.stream = null;
      });
    },
  };
  return { net, transport };
}

/** `state` with card `id`'s fields changed by `change`, at any depth. */
export function edited(state: Persisted | null, id: string, title: string): Persisted {
  if (!state) throw new Error("nothing loaded");
  const walk = (node: Persisted["tree"]): Persisted["tree"] => ({
    ...node,
    ...(node.id === id ? { title } : {}),
    children: node.children.map(walk),
  });
  return { ...state, tree: walk(state.tree) };
}

/** Lets the engine's promises and the cache mirror's writes settle. */
export async function settled(): Promise<void> {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 10));
}
