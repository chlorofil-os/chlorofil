/**
 * Notice tools (spec 05-shell §5, 07-commands §5): `ui.notify` posts a notice to the store's queue,
 * which every shell shows as a toast; `ui.notify.dismiss` removes one. Notices are `ui`-only state:
 * never persisted, exported or logged (spec 07-commands §7). Registered with the other `ui.*`
 * tools, headless too. A notification a backend delivered is posted by the shell with `source:
 * "server"`; its action runs as caller `external`, so every mutating action is confirmed.
 */
import type { CommandRegistry } from "@/core/commandTypes";
import type { Notice } from "@/core/model";
import { refuse } from "@/core/refusal";
import { CARD_ID, commit, MUTATING } from "@/core/tools/common";

/** `structuredContent` of `ui.notify`: the new notice's id. */
export const NOTIFY_OUTPUT = {
  type: "object",
  properties: { id: { type: "string" } },
  required: ["id"],
} as const;

const NOTICE_INPUT = {
  type: "object",
  properties: {
    level: { type: "string", enum: ["info", "success", "warning", "error"] },
    text: { type: "string", minLength: 1, maxLength: 500 },
    action: {
      type: "object",
      description: "A button on the notice: the registry call made, as this caller, when pressed.",
      properties: {
        label: { type: "string", minLength: 1, maxLength: 40 },
        tool: { type: "string", minLength: 1, maxLength: 60 },
        args: { type: "object" },
      },
      required: ["label", "tool"],
      additionalProperties: false,
    },
    sticky: { type: "boolean", description: "Stays until dismissed; default: clears after 5s." },
    cardId: CARD_ID,
    source: {
      type: "string",
      enum: ["local", "server"],
      description:
        "server: a notification a backend delivered (the shell only); its action runs as an external caller.",
    },
  },
  required: ["level", "text"],
  additionalProperties: false,
} as const;

/** Registers the tools; returns their unregister functions. */
export function registerNoticeTools(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "ui.notify",
      title: "Show a notice",
      description:
        "Shows a short notice to the user as a toast (info, success, warning or error), optionally about a card and with one action button. Non-sticky notices clear after 5 seconds; at most 3 are kept.",
      inputSchema: NOTICE_INPUT,
      outputSchema: NOTIFY_OUTPUT,
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ source }, { caller }) =>
        source === "server" && caller !== "ui"
          ? refuse("refused", "Only the shell posts server notices", { caller })
          : true,
      handler: ({ level, text, action, sticky, cardId, source = "local" }, env) => {
        const caller = source === "server" ? (action ? "external" : "ui") : env.caller;
        const notice: Notice = {
          id: env.newId(),
          level,
          text,
          source,
          at: env.now().toISOString(),
          ...(action
            ? { action: { label: action.label, tool: action.tool, args: action.args ?? {} } }
            : {}),
          ...(sticky ? { sticky } : {}),
          ...(cardId === undefined ? {} : { cardId }),
          ...(caller === "ui" ? {} : { caller }),
        };
        commit(env, { type: "notify", notice }, "The notice was not shown");
        return { id: notice.id };
      },
      _meta: { "chlorofil/action": "notify", "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.notify.dismiss",
      title: "Dismiss a notice",
      description: "Removes a notice the user sees, by its id.",
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", minLength: 1, maxLength: 128 } },
        required: ["id"],
        additionalProperties: false,
      },
      annotations: MUTATING,
      exposedTo: ["ui", "assistant"],
      sync: true,
      canCall: ({ id }, { state }) =>
        state.notices?.some((n) => n.id === id)
          ? true
          : refuse("notFound", "No such notice", { id }),
      handler: ({ id }, env) => {
        commit(env, { type: "dismissNotice", id }, "The notice was not dismissed");
        return null;
      },
      _meta: { "chlorofil/action": "dismissNotice", "chlorofil/clientOnly": true },
    }),
  ];
}

/**
 * `ui.inbox.open` and `ui.notifications.open`: the notification inbox and the
 * Notifications settings (channels, preferences, push); registered by a shell while the backend
 * offers notifications.
 */
export function registerInboxTools(
  registry: CommandRegistry,
  { openInbox, openSettings }: { openInbox: () => void; openSettings: () => void },
): () => void {
  const offs = [
    sheetTool(
      registry,
      "ui.inbox.open",
      "Notifications",
      "Opens the notification inbox.",
      openInbox,
    ),
    sheetTool(
      registry,
      "ui.notifications.open",
      "Notification settings",
      "Opens the notification channels, preferences and push settings.",
      openSettings,
    ),
  ];
  return () => {
    for (const off of offs) off();
  };
}

/** A read-only `ui` tool that opens a shell sheet. */
function sheetTool(
  registry: CommandRegistry,
  name: string,
  title: string,
  description: string,
  open: () => void,
): () => void {
  return registry.register({
    name,
    title,
    description,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
    exposedTo: ["ui"],
    sync: true,
    handler: () => {
      open();
      return null;
    },
    _meta: { "chlorofil/clientOnly": true },
  });
}
