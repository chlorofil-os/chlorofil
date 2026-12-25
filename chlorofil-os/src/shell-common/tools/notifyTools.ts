/**
 * The notification and people provisions (decisions 110, 111; spec 07-commands §5):
 * `workspace.notify` (now, or scheduled with `deliverAt` / `key`), its batch form
 * `workspace.notify.batch` (decision 306, one request with a receipt or problem per item),
 * `workspace.notify.cancel` and `workspace.people.list`, made by the backend adapter's services. Registered by every boot, so
 * a card view's `ctx.call` and an app frame reach them (caller `card:<id>` / `iframe:<id>`,
 * scoped to the card: `cardId` defaults to it, another is `outsideScope`, a cancel only reaches
 * a pending notification about it). Without a backend or with auth `none` the people list is
 * empty and the notify tools refuse `refused` (Problem `not-implemented`). A request the backend
 * refuses is `refused` with its Problem `type` (shell-common/tools/backend.ts).
 */
import { callerKind } from "@/core/callerPolicy";
import type { CommandRegistry, ToolEnv } from "@/core/commandTypes";
import type { FromSchema, JsonObject } from "@/core/jsonSchema";
import type { CardId } from "@/core/model";
import type {
  NotificationBatchResult,
  NotificationCreate,
  NotificationReceipt,
  Person,
} from "@/core/notifications";
import { NOT_FOUND, outsideScope, type Refusal, refuse } from "@/core/refusal";
import { selectNode } from "@/core/selectors";
import { ToolError } from "@/core/toolResults";
import { CARD_ID, cardExists, DESTRUCTIVE, MUTATING, READ_ONLY } from "@/core/tools/common";
import { viaBackend } from "./backend";

/** What the tools need from the backend (core/browser/services.ts `BackendServices`). */
export interface NotifyToolHooks {
  /** Feature `notifications` is on. */
  readonly available: () => boolean;
  readonly create: (body: NotificationCreate) => Promise<NotificationReceipt>;
  /** Many in one request (decision 306): one result per item, in order. */
  readonly createMany: (
    items: readonly NotificationCreate[],
  ) => Promise<readonly NotificationBatchResult[]>;
  /** False when nothing (about `cardId`) is pending under `key`. */
  readonly cancel: (key: string, cardId?: CardId) => Promise<boolean>;
  readonly people: (cardId?: CardId) => Promise<readonly Person[]>;
}

const KIND = {
  type: "string",
  pattern: "^[a-z][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*$",
  maxLength: 64,
  description:
    "What it is about, chosen by the app (e.g. reminder, assignment); dotted lower-case words.",
} as const;

const KEY = {
  type: "string",
  pattern: "^[A-Za-z0-9._:-]{1,128}$",
  description:
    "Names a scheduled notification, unique per workspace: posting the same key again replaces the pending one.",
} as const;

const NOTIFY_INPUT = {
  type: "object",
  properties: {
    recipients: {
      type: "object",
      description:
        "Who gets it: principal ids from workspace.people.list, or workspace: true for everyone with access (and the workspace's channels).",
      properties: {
        principals: {
          type: "array",
          items: { type: "string", minLength: 1, maxLength: 200 },
          minItems: 1,
          maxItems: 500,
          uniqueItems: true,
        },
        workspace: { type: "boolean", const: true },
      },
      additionalProperties: false,
    },
    kind: KIND,
    level: { type: "string", enum: ["info", "success", "warning", "error"] },
    text: { type: "string", minLength: 1, maxLength: 500 },
    cardId: CARD_ID,
    action: {
      type: "object",
      description:
        "A button the recipient's client offers: a registry call, made there as an external caller.",
      properties: {
        label: { type: "string", minLength: 1, maxLength: 40 },
        tool: { type: "string", minLength: 1, maxLength: 60 },
        args: { type: "object" },
      },
      required: ["label", "tool"],
      additionalProperties: false,
    },
    deliverAt: {
      type: "string",
      format: "date-time",
      description:
        "Deliver at this time (RFC 3339) instead of now; the backend delivers it with no client open. A past time delivers at once.",
    },
    key: KEY,
  },
  required: ["recipients", "kind", "level", "text"],
  additionalProperties: false,
} as const;

/** The `workspace.notify` input as an item of `workspace.notify.batch` (decision 306). */
const BATCH_INPUT = {
  type: "object",
  properties: {
    items: {
      type: "array",
      description:
        "The notifications, each as workspace.notify takes it; sent in one request and handled in this order.",
      items: NOTIFY_INPUT,
      minItems: 1,
      maxItems: 500,
    },
  },
  required: ["items"],
  additionalProperties: false,
} as const;

const RECEIPT_OUTPUT = {
  type: "object",
  properties: {
    status: { type: "string", enum: ["delivered", "scheduled"] },
    id: { type: "string" },
    key: { type: "string" },
    deliverAt: { type: "string" },
    replaced: { type: "boolean" },
    recipients: { type: "integer" },
  },
  required: ["status", "recipients"],
} as const;

const BATCH_OUTPUT = {
  type: "object",
  properties: {
    results: {
      type: "array",
      items: {
        type: "object",
        properties: {
          receipt: RECEIPT_OUTPUT,
          problem: {
            type: "object",
            properties: {
              type: { type: "string" },
              title: { type: "string" },
              status: { type: "integer" },
              detail: { type: "string" },
            },
            required: ["type", "title", "status"],
          },
        },
      },
    },
    failed: { type: "integer" },
  },
  required: ["results", "failed"],
} as const;

/** `structuredContent` of `workspace.people.list`. */
export const PEOPLE_OUTPUT = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          avatarUrl: { type: "string" },
        },
        required: ["id", "name"],
      },
    },
  },
  required: ["items"],
} as const;

const UNAVAILABLE = refuse("refused", "Notifications need a backend with feature notifications", {
  problem: "urn:chlorofil:problem:not-implemented",
});

/** The card a frame's or a card view's call is scoped to (decision 111), else undefined. */
function ownCard(env: ToolEnv): CardId | undefined {
  const kind = callerKind(env.caller);
  return kind === "card" || kind === "iframe" ? env.scope : undefined;
}

/** The tool's notify arguments as the contract's `NotificationCreate`. */
function bodyOf(args: FromSchema<typeof NOTIFY_INPUT>): NotificationCreate {
  const { recipients, action, ...rest } = args;
  return {
    ...rest,
    recipients: {
      ...(recipients.principals ? { principals: [...recipients.principals] } : {}),
      ...(recipients.workspace ? { workspace: true } : {}),
    },
    ...(action
      ? {
          action: {
            label: action.label,
            tool: action.tool,
            ...(action.args ? { args: action.args } : {}),
          },
        }
      : {}),
  };
}

/** Recipients named, or the refusal (`details` names the item of a batch). */
function recipientsProblem(
  recipients: FromSchema<typeof NOTIFY_INPUT>["recipients"],
  at?: number,
): true | Refusal {
  if (recipients.principals !== undefined || recipients.workspace !== undefined) return true;
  const reason = "Name principals or the workspace as recipients";
  const details = at === undefined ? reason : `/items/${at}/recipients: ${reason}`;
  return refuse("invalidArguments", reason, { details });
}

/** A batch result for the tool: the receipt or the problem's fields. */
function resultOf(result: NotificationBatchResult): JsonObject {
  if ("receipt" in result) return { receipt: { ...result.receipt } };
  const { type, title, status, detail } = result.problem;
  return {
    problem: { type, title, status, ...(typeof detail === "string" ? { detail } : {}) },
  };
}

/**
 * Registers the tools with `hooks` (null = no backend); returns one function that unregisters them.
 */
export function registerNotifyTools(
  registry: CommandRegistry,
  hooks: NotifyToolHooks | null,
): () => void {
  const available = () => hooks?.available() ?? false;
  const offs = [
    registry.register({
      name: "workspace.notify",
      title: "Notify people",
      description:
        "Sends a notification to people of the workspace (their inbox, push and channels, per their preferences), now or at deliverAt. With key it names a scheduled one: the same key replaces it, workspace.notify.cancel cancels it. To everyone (recipients.workspace) needs confirmation.",
      inputSchema: NOTIFY_INPUT,
      outputSchema: RECEIPT_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      confirmWhen: ({ recipients }) => recipients.workspace === true,
      canCall: ({ recipients, cardId }, { state }) => {
        if (!available()) return UNAVAILABLE;
        const named = recipientsProblem(recipients);
        if (named !== true) return named;
        return cardId === undefined ? true : cardExists(state, cardId);
      },
      handler: async (args): Promise<JsonObject> => {
        if (!hooks) throw new ToolError(UNAVAILABLE);
        const receipt = await viaBackend(() => hooks.create(bodyOf(args)));
        return { ...receipt };
      },
      _meta: { "chlorofil/operationId": "createNotification" },
    }),

    registry.register({
      name: "workspace.notify.batch",
      title: "Notify people (batch)",
      description:
        "Sends or schedules many notifications in one request, each item as workspace.notify takes it; returns a receipt or a problem per item, in order. Use it for bulk reminders. Any item to everyone (recipients.workspace) needs confirmation.",
      inputSchema: BATCH_INPUT,
      outputSchema: BATCH_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant", "external"],
      confirmWhen: ({ items }) => items.some((item) => item.recipients.workspace === true),
      canCall: ({ items }, env) => {
        if (!available()) return UNAVAILABLE;
        const own = ownCard(env);
        for (const [at, item] of items.entries()) {
          const named = recipientsProblem(item.recipients, at);
          if (named !== true) return named;
          const cardId = item.cardId ?? own;
          if (cardId === undefined) continue;
          if (!selectNode(env.state.tree, cardId)) return NOT_FOUND;
          if (!env.inScope(cardId)) return outsideScope(cardId);
        }
        return true;
      },
      handler: async ({ items }, env): Promise<JsonObject> => {
        if (!hooks) throw new ToolError(UNAVAILABLE);
        const own = ownCard(env);
        const bodies = items.map((item) =>
          bodyOf(item.cardId === undefined && own !== undefined ? { ...item, cardId: own } : item),
        );
        const results = (await viaBackend(() => hooks.createMany(bodies))).map(resultOf);
        return { results, failed: results.filter((r) => "problem" in r).length };
      },
      _meta: { "chlorofil/operationId": "createNotifications" },
    }),

    registry.register({
      name: "workspace.notify.cancel",
      title: "Cancel scheduled notification",
      description:
        "Cancels the scheduled notification named key before it is delivered. Refused (not found) when nothing is pending under the key.",
      inputSchema: {
        type: "object",
        properties: { key: KEY },
        required: ["key"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant", "external"],
      canCall: () => (available() ? true : UNAVAILABLE),
      handler: async ({ key }, env) => {
        if (!hooks) throw new ToolError(UNAVAILABLE);
        const cancelled = await viaBackend(() => hooks.cancel(key, ownCard(env)));
        if (!cancelled) {
          throw new ToolError(refuse("notFound", "Nothing is scheduled under this key", { key }));
        }
        return null;
      },
      _meta: { "chlorofil/operationId": "cancelScheduledNotification" },
    }),

    registry.register({
      name: "workspace.people.list",
      title: "List people",
      description:
        "The people with access to the workspace, or to cardId (grants on it and its ancestors, groups expanded): id and name, for notifications. Empty without a backend.",
      inputSchema: {
        type: "object",
        properties: { cardId: CARD_ID },
        additionalProperties: false,
      },
      outputSchema: PEOPLE_OUTPUT,
      annotations: READ_ONLY,
      exposedTo: ["ui", "assistant", "iframe"],
      handler: async ({ cardId }, env): Promise<JsonObject> => {
        if (!hooks) return { items: [] };
        const people = await viaBackend(() => hooks.people(cardId ?? ownCard(env)));
        return {
          items: people.map((p) => ({
            id: p.id,
            name: p.name,
            ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}),
          })),
        };
      },
      _meta: { "chlorofil/operationId": "listPeople" },
    }),
  ];
  return () => {
    for (const off of offs) off();
  };
}
