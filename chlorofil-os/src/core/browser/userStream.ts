/** Server-sent events over the HTTP client. Browser module: nothing runs at import time. */
import type { UserStreamEvent } from "../contract/events";
import { parseJson, stringProp } from "../jsonSchema";
import { createRetry } from "../sync/retry";
import { type HttpClient, jsonOf } from "./httpClient";

/** The longest wait before the user stream, or what it needs, is asked for again. */
export const STREAM_BACKOFF_MAX_MS = 30_000;

/**
 * What `new EventSource` takes to follow `path` after `lastEventId`: `ticketed` (bearer auth, which
 * an `EventSource` cannot send) asks for a single-use ticket first.
 */
export async function eventSourceArgs(
  client: HttpClient,
  path: string,
  lastEventId: string | null,
  ticketed: boolean,
): Promise<[string, EventSourceInit]> {
  const query = new URLSearchParams();
  if (lastEventId) query.set("lastEventId", lastEventId);
  if (ticketed) {
    const body = await jsonOf(await client.request("POST", `${path}-ticket`));
    const ticket = stringProp(body, "ticket");
    if (ticket !== undefined) query.set("ticket", ticket);
  }
  const withCredentials = client.config.credentials === "include";
  return [`${client.base}${path}?${query.toString()}`, { withCredentials }];
}

/**
 * Follows `GET /me/stream` (spec 06-persistence-sync §9.6): the events of `types` go to `onEvent`;
 * `onSynced` runs after a connect that did not resume. Reconnects with backoff after an error,
 * resuming after the last event id. Returns the close.
 */
export function followUserStream(
  client: HttpClient,
  types: readonly UserStreamEvent["type"][],
  onEvent: (event: UserStreamEvent) => void,
  onSynced: () => void,
): () => void {
  let closed = false;
  let source: EventSource | null = null;
  let lastEventId: string | null = null;
  const again = () => {
    if (!closed) retry.schedule();
  };
  const retry = createRetry(() => void open().catch(again), STREAM_BACKOFF_MAX_MS);
  const listener = (event: Event) => {
    const message = event as MessageEvent<string>;
    if (message.lastEventId) lastEventId = message.lastEventId;
    const parsed = parseJson(message.data);
    if (stringProp(parsed, "type") !== undefined) onEvent(parsed as UserStreamEvent);
  };
  const open = async () => {
    const resume = lastEventId;
    const ticketed = !!(await client.config.getToken?.());
    const args = await eventSourceArgs(client, "/me/stream", resume, ticketed);
    if (closed) return;
    const stream = new EventSource(...args);
    source = stream;
    stream.onopen = () => {
      retry.reset();
      if (!resume) onSynced();
    };
    for (const type of types) stream.addEventListener(type, listener);
    stream.onerror = () => {
      if (source !== stream) return;
      stream.close();
      source = null;
      again();
    };
  };
  void open().catch(again);
  return () => {
    closed = true;
    retry.stop();
    source?.close();
    source = null;
  };
}
