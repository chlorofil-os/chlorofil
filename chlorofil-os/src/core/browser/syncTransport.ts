/**
 * The sync engine's network (core/sync/engine.ts `SyncTransport`) over the HTTP client: pull,
 * push, document creation, import (`features.import`), and the SSE stream (`EventSource`, with
 * `lastEventId` and, for bearer auth with feature `streamTicket`, a single-use `ticket`; spec
 * 06-persistence-sync §5.2), and the workspace title for a synthetic root (L4). Pull and push
 * bodies are returned unparsed (the engine parses them); the title is read from `GET
 * /workspaces/{ws}`. A pull's 410 is read by its problem type (decision 314): `workspace-gone`
 * rejects with its `ProblemError`, any other (`checkpoint-expired`) is "expired". With `hooks`:
 * each pushed mutation carries the `meta` of the tool call that last wrote its card, and the
 * stream's `activity.appended` events go to `hooks.activity`. Browser module: nothing runs at
 * import time.
 */
import { ProblemError } from "../sync/problem";
import type { SyncTransport } from "../sync/engine";
import { importTree } from "./documentTransport";
import type { CardId } from "../model";
import type { WriteMeta } from "../notifications";
import { backendLink, type HttpClient, problemOf } from "./httpClient";

/** What the activity feed adds to the transport. */
export interface TransportHooks {
  /** The `meta` a push mutation of card `id` carries. */
  readonly meta?: (id: CardId) => WriteMeta | undefined;
  /** One `activity.appended` event's data (JSON). */
  readonly activity?: (raw: string) => void;
}

const CARD_EVENTS = ["card.upserted", "card.moved", "card.deleted"] as const;
/** The 410 a pull rejects with (decision 314); any other 410 is an expired checkpoint. */
const WORKSPACE_GONE = "urn:chlorofil:problem:workspace-gone";
/** Import attempts against a document that keeps changing (412) before giving up. */
const IMPORT_TRIES = 3;

/** The transport of `client`. */
export function createSyncTransport(client: HttpClient, hooks: TransportHooks = {}): SyncTransport {
  const { wsPath } = client;
  const refused = async (res: Response) => new ProblemError(await problemOf(res));
  return {
    ...backendLink(client),
    streams: () => client.caps()?.levels.includes("L3") ?? false,
    shares: () => client.caps()?.levels.includes("L4") ?? false,
    async workspaceTitle() {
      const res = await client.request("GET", wsPath);
      if (!res.ok) return null;
      const body = (await res.json()) as { title?: unknown };
      return typeof body.title === "string" && body.title.trim() ? body.title : null;
    },
    limits: () => client.caps()?.limits ?? {},
    async pull(checkpoint, limit) {
      const query = new URLSearchParams({ limit: String(limit) });
      if (checkpoint) query.set("checkpoint", checkpoint);
      const res = await client.request("GET", `${wsPath}/sync/pull?${query.toString()}`);
      if (res.status === 404) return "missing";
      if (!res.ok) {
        const problem = await problemOf(res);
        if (res.status === 410 && problem.type !== WORKSPACE_GONE) return "expired";
        throw new ProblemError(problem);
      }
      return (await res.json()) as unknown;
    },
    async push(mutations) {
      const body = {
        mutations: mutations.map((m) => {
          const id = (m as { record?: { id?: unknown } }).record?.id;
          const meta = typeof id === "string" ? hooks.meta?.(id) : undefined;
          return meta ? { ...(m as object), meta } : m;
        }),
      };
      const res = await client.request("POST", `${wsPath}/sync/push`, { body });
      if (res.status === 404) return "missing";
      if (!res.ok) throw await refused(res);
      return (await res.json()) as unknown;
    },
    async importWorkspace(tree) {
      for (let i = 0; i < IMPORT_TRIES; i++) {
        const head = await client.request("GET", `${wsPath}/document`);
        if (head.status === 404) return false;
        if (!head.ok) throw await refused(head);
        void head.body?.cancel();
        const done = await importTree(client, tree, head.headers.get("ETag") ?? "*");
        if (done === "stale") continue;
        if ("refused" in done) throw new ProblemError(done.refused);
        return true;
      }
      throw new ProblemError({
        type: "urn:chlorofil:problem:precondition-failed",
        title: "The workspace kept changing during the import",
        status: 412,
      });
    },
    async createDocument(tree) {
      const res = await client.request("PUT", `${wsPath}/document`, {
        body: { tree },
        headers: { "If-None-Match": "*" },
      });
      if (res.status === 412) return false;
      if (!res.ok) throw await refused(res);
      return true;
    },
    async openStream(lastEventId, handlers) {
      const query = new URLSearchParams();
      if (lastEventId) query.set("lastEventId", lastEventId);
      const token = client.caps()?.features?.streamTicket ? await client.config.getToken?.() : null;
      if (token) {
        const res = await client.request("POST", `${wsPath}/sync/stream-ticket`);
        if (!res.ok) throw await refused(res);
        const body = (await res.json()) as { ticket?: unknown };
        if (typeof body.ticket === "string") query.set("ticket", body.ticket);
      }
      const source = new EventSource(`${client.base}${wsPath}/sync/stream?${query.toString()}`, {
        withCredentials: client.config.credentials === "include",
      });
      const onCard = (event: Event) => {
        const message = event as MessageEvent<string>;
        handlers.card(message.data, message.lastEventId);
      };
      for (const type of CARD_EVENTS) source.addEventListener(type, onCard);
      source.addEventListener("workspace.reset", handlers.reset);
      const { activity } = hooks;
      if (activity) {
        source.addEventListener("activity.appended", (event) => {
          activity((event as MessageEvent<string>).data);
        });
      }
      let open = true;
      source.onerror = () => {
        if (!open) return;
        open = false;
        source.close();
        handlers.error();
      };
      return () => {
        open = false;
        source.close();
      };
    },
  };
}
