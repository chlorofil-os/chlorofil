/**
 * Model provider interface of the assistant (spec 08-assistant §5): a provider only proposes tool
 * calls; tools always run in the client, through the command registry. Implementations live in
 * core/browser/providers/ (`http.ts` for the contract endpoint, `stub.ts` in dev builds); an app
 * may pass its own. Types only.
 */
import type { CommandRegistry, ToolAnnotations } from "../commandTypes";
import type { AppInbox } from "./appInbox";
import type { BlobInfo } from "../blobs";
import type { JsonObject, JsonValue, ObjectSchema } from "../jsonSchema";
import type { CardId } from "../model";
import type { Value } from "../store";
import type { WorkspaceStore } from "../workspace";

/** A call the model proposed; `name` is the model-side name (spec 07-commands §3). */
export interface ProposedCall {
  readonly id: string;
  readonly name: string;
  readonly args: JsonValue;
}

/**
 * One part of a user message (spec 08-assistant §1.1, decision 286): typed text, a card of the
 * scope pinned as context, or an attached file held as a blob.
 */
export type UserPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "card"; readonly cardId: CardId }
  | { readonly type: "file"; readonly blob: BlobInfo; readonly name: string };

/** A user message's content: text alone, or parts (`userText` in parts.ts gives their text). */
export type UserContent = string | readonly UserPart[];

/**
 * The conversation as the provider sees it. `tool` content is the JSON of the tool result,
 * wrapped as untrusted data (spec 08-assistant §6).
 */
export type AssistantMessage =
  | { readonly role: "user"; readonly content: UserContent }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: readonly ProposedCall[];
    }
  | { readonly role: "tool"; readonly toolCallId: string; readonly content: string };

/**
 * A tool offered to the model: the registry descriptor with its name mapped (spec 07-commands §3).
 */
export interface ModelTool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: ObjectSchema;
  readonly annotations: ToolAnnotations;
}

export type AssistantEvent =
  | { readonly type: "text-delta"; readonly text: string }
  | {
      readonly type: "tool-call";
      readonly id: string;
      readonly name: string;
      readonly args: JsonValue;
    }
  | {
      readonly type: "end";
      readonly reason: "stop" | "tool-calls" | "length" | "error";
      readonly message?: string;
    };

/**
 * One model turn's input. `system` is the client's instruction text (the untrusted-data rule,
 * spec 08-assistant §6); a backend provider may hold its own instead. `context` is the per-turn
 * context (spec 08-assistant §3), untrusted data.
 */
export interface TurnRequest {
  readonly system: string;
  readonly messages: readonly AssistantMessage[];
  readonly tools: readonly ModelTool[];
  readonly context: JsonObject;
  readonly signal: AbortSignal;
}

export interface ModelProvider {
  readonly id: string;
  readonly label: string;
  /** Ends with one `end` event; an aborted `signal` may end the stream early or throw. */
  turn(request: TurnRequest): AsyncIterable<AssistantEvent>;
}

/**
 * The contract endpoint (spec 06-persistence-sync §8, 08-assistant §5):
 * `POST {baseUrl}/workspaces/{workspaceId}/assistant/turns`
 * with the backend's auth.
 */
export interface AssistantEndpoint {
  readonly baseUrl: string;
  readonly workspaceId: string;
  readonly credentials?: "include";
  readonly getToken?: () => Promise<string | null>;
}

/**
 * The mount option `assistant` (spec 09-architecture §5, 08-assistant §5). `false`: no assistant
 * (no menu item, no tool). `provider`: the app's own provider. `endpoint`: the HTTP provider on an
 * endpoint that serves `createAssistantTurn`; `requireFeature` first asks `GET /capabilities` for
 * `features.assistant` (what the mount does for its `backend`). `maxToolResultChars`: how much of
 * each tool result's JSON the model sees before it is cut (default 2,000, `MAX_RESULT_CHARS`).
 */
export type AssistantOptions =
  | false
  | ({ readonly provider: ModelProvider } & AssistantLimits)
  | ({ readonly endpoint: AssistantEndpoint; readonly requireFeature?: boolean } & AssistantLimits);

/** The tunable limits of the turn loop (spec 08-assistant §5). */
export interface AssistantLimits {
  readonly maxToolResultChars?: number;
}

/**
 * What a shell picks its provider from: the mount option and, in dev builds only, the provider set
 * from the console (`window.__chlorofil.assistant.useStub`), which wins while set.
 */
export interface AssistantSource {
  readonly options: AssistantOptions | undefined;
  readonly override?: Value<ModelProvider | null> | undefined;
}

/**
 * An assistant card's channel to the shell (spec 08-assistant §1), on the full `ctx` of a type with
 * `assistant`: the instances its turn loop runs on, where the provider comes from, the registry's
 * assistant scope root while a turn runs (spec 08-assistant §3; null = none running), and the
 * shell's way to decline the assistant's open confirmation (Stop), and the inbox of what app cards
 * forwarded.
 */
export interface AssistantBridge {
  readonly registry: CommandRegistry;
  readonly store: WorkspaceStore;
  readonly source: AssistantSource;
  readonly scope: Value<CardId | null>;
  readonly cancelConfirm: Value<() => void>;
  /**
   * What app cards forwarded to assistant cards (spec 02-card-types §5.2); the app bridges' inbox.
   */
  readonly apps?: AppInbox;
}
