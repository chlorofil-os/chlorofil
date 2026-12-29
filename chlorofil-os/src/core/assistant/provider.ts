/**
 * Model provider interface of the assistant (spec 08-assistant §5): a provider only proposes tool
 * calls; tools always run in the client, through the command registry. Types only.
 */
import type { CommandRegistry, ToolAnnotations } from "../commandTypes";
import type { UserContent } from "./parts";
export type { UserContent, UserPart } from "./parts";
import type { AppInbox } from "./appInbox";
import type { JsonObject, JsonValue, ObjectSchema } from "../jsonSchema";
import type { CardId } from "../model";
import type { Value } from "../store";
import type { WorkspaceStore } from "../workspace";

/** A call the model proposed; `name` is the model-side name. */
export interface ProposedCall {
  readonly id: string;
  readonly name: string;
  readonly args: JsonValue;
}

/**
 * The conversation as the provider sees it. `tool` content is the JSON of the tool result, wrapped
 * as untrusted data.
 */
export type AssistantMessage =
  | { readonly role: "user"; readonly content: UserContent }
  | {
      readonly role: "assistant";
      readonly content: string;
      readonly toolCalls?: readonly ProposedCall[];
    }
  | { readonly role: "tool"; readonly toolCallId: string; readonly content: string };

/** A tool offered to the model: the registry descriptor with its name mapped. */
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
 * One model turn's input. `system` is the client's instruction text (the untrusted-data rule); a
 * backend provider may hold its own instead. `context` is the per-turn context, untrusted data.
 */
export interface TurnRequest {
  readonly system: string;
  readonly cardTitles?: ReadonlyMap<CardId, string>;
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
 * The contract endpoint: `POST {baseUrl}/workspaces/{workspaceId}/assistant/turns` with the
 * backend's auth.
 */
export interface AssistantEndpoint {
  readonly baseUrl: string;
  readonly workspaceId: string;
  readonly credentials?: "include";
  readonly getToken?: () => Promise<string | null>;
}

/**
 * The mount option `assistant` (spec 08-assistant §5). `false`: no assistant. `provider`: the app's
 * own. `endpoint`: the HTTP provider; `requireFeature` first asks `GET /capabilities` for
 * `features.assistant` (what the mount does for its `backend`). `maxToolResultChars`: how much of
 * each tool result's JSON the model sees (default `MAX_RESULT_CHARS`).
 */
export type AssistantOptions =
  | false
  | ({ readonly provider: ModelProvider } & AssistantLimits)
  | ({ readonly endpoint: AssistantEndpoint; readonly requireFeature?: boolean } & AssistantLimits);

/** The tunable limits of the turn loop. */
export interface AssistantLimits {
  readonly maxToolResultChars?: number;
  readonly maxCardParts?: number;
  readonly maxFileParts?: number;
  readonly dictation?: boolean;
}

/**
 * What a shell picks its provider from: the mount option and, in dev builds only, the provider set
 * from the console, which wins while set.
 */
export interface AssistantSource {
  readonly options: AssistantOptions | undefined;
  readonly override?: Value<ModelProvider | null> | undefined;
}

/**
 * An assistant card's channel to the shell, on the full `ctx` of a type with `assistant`. `scope`
 * is the registry's assistant scope root while a turn runs (null = none running); `cancelConfirm`
 * declines the assistant's open confirmation (Stop).
 */
export interface AssistantBridge {
  readonly attachments?: () =>
    | { mimes: readonly string[]; maxFiles: number; maxBytes: number }
    | undefined;
  readonly releaseFiles?: (ids: readonly string[]) => void;
  readonly registry: CommandRegistry;
  readonly store: WorkspaceStore;
  readonly source: AssistantSource;
  readonly scope: Value<CardId | null>;
  readonly cancelConfirm: Value<() => void>;
  /** What app cards forwarded to assistant cards. */
  readonly apps?: AppInbox;
}
