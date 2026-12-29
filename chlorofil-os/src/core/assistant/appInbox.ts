/**
 * What iframe app cards forward to the assistant (spec 02-card-types §5.2, 08-assistant §3): held
 * per page for the assistant card it went to, until that card's next turn puts it into the model
 * context as untrusted data. A message is read by one user turn; a model context replaces the app's
 * previous one and is read by every turn until the app's view unmounts. Nothing here starts a turn:
 * only the user sends. Pure.
 */
import type { JsonValue } from "../jsonSchema";
import type { CardId } from "../model";

/** Of one forwarded content's JSON. */
export const MAX_APP_INPUT_CHARS = 2000;

/** Per assistant card; older ones are dropped. */
export const MAX_APP_MESSAGES = 5;

export type AppInputMethod = "ui/message" | "ui/update-model-context";

/** One forwarded content and the app card it came from. */
export interface AppInput {
  readonly app: CardId;
  readonly method: AppInputMethod;
  readonly content: JsonValue;
}

export interface AppInbox {
  /** Holds `input` for `assistant`, its content cut to size. */
  post(assistant: CardId, input: AppInput): void;
  /** Drops the model contexts of `app` (its view unmounted). */
  forget(app: CardId): void;
  /** The least recently updated first. */
  contexts(assistant: CardId): readonly AppInput[];
  /** The messages queued for `assistant`; `takeMessages` also empties the queue. */
  pending?(assistant: CardId): readonly AppInput[];
  takeMessages(assistant: CardId): readonly AppInput[];
}

/** `content`, or its JSON cut to `MAX_APP_INPUT_CHARS` characters as a string. */
function cut(content: JsonValue): JsonValue {
  const json = JSON.stringify(content);
  return json.length > MAX_APP_INPUT_CHARS
    ? `${json.slice(0, MAX_APP_INPUT_CHARS)}… (cut)`
    : content;
}

export function createAppInbox(): AppInbox {
  const messages = new Map<CardId, AppInput[]>();
  const contexts = new Map<CardId, Map<CardId, AppInput>>();
  return {
    post(assistant, input) {
      const held = { ...input, content: cut(input.content) };
      if (input.method === "ui/message") {
        messages.set(
          assistant,
          [...(messages.get(assistant) ?? []), held].slice(-MAX_APP_MESSAGES),
        );
        return;
      }
      const byApp = contexts.get(assistant) ?? new Map<CardId, AppInput>();
      byApp.delete(input.app);
      byApp.set(input.app, held);
      contexts.set(assistant, byApp);
    },
    forget(app) {
      for (const byApp of contexts.values()) byApp.delete(app);
    },
    contexts: (assistant) => [...(contexts.get(assistant)?.values() ?? [])],
    pending: (assistant) => messages.get(assistant) ?? [],
    takeMessages(assistant) {
      const queued = messages.get(assistant) ?? [];
      messages.delete(assistant);
      return queued;
    },
  };
}
