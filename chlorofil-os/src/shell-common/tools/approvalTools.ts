/**
 * Tool approval tools (spec 07-commands §5.3, decision 265): lists pre-approved `<CallerKind>:<tool>`
 * entries from the host policy, session set and device prefs (`ui.toolApprovals.list`), and grants
 * or revokes session and persistent device pre-approvals (`ui.toolApprovals.set`), and lists the
 * tool permission matrix (`ui.toolPermissions.list`, spec 07-commands §4.3, decision 273).
 */
import { type CommandRegistry, isApprovalKey, type JsonValue } from "@/core";
import { refuse } from "@/core/refusal";
import { IDEMPOTENT, NO_ARGS, READ_ONLY } from "@/core/tools/common";

/** A matrix cell as `ui.toolPermissions.list` returns it. */
const PERMISSION_CELL = {
  type: "object",
  properties: {
    state: {
      enum: [
        "hidden",
        "runs",
        "asks",
        "asksSometimes",
        "asksEveryTime",
        "policy",
        "session",
        "always",
      ],
    },
    key: { type: "string" },
  },
  required: ["state"],
  additionalProperties: false,
} as const;

/**
 * Registers `ui.toolApprovals.list`, `ui.toolApprovals.set` and `ui.toolPermissions.list`; returns
 * their unregister functions.
 */
export function registerApprovalTools(registry: CommandRegistry): (() => void)[] {
  return [
    registry.register({
      name: "ui.toolApprovals.list",
      title: "List tool approvals",
      description:
        "Lists pre-approved tool keys (<callerKind>:<tool>) by source: host policy, this session and always on this device.",
      inputSchema: NO_ARGS,
      outputSchema: {
        type: "object",
        properties: {
          policy: { type: "array", items: { type: "string" } },
          session: { type: "array", items: { type: "string" } },
          always: { type: "array", items: { type: "string" } },
        },
        required: ["policy", "session", "always"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui"],
      sync: true,
      handler: (_args, env) => ({
        policy: [...registry.policyApprovals()],
        session: [...registry.sessionApprovals()],
        always: [...(env.state.ui.toolApprovals ?? [])].sort(),
      }),
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.toolApprovals.set",
      title: "Set tool approval",
      description:
        "Grants or revokes a pre-approval for a <callerKind>:<tool> key in the current session or persistent device prefs.",
      inputSchema: {
        type: "object",
        properties: {
          key: { type: "string", minLength: 1 },
          scope: { enum: ["session", "always"] },
          allowed: { type: "boolean" },
        },
        required: ["key", "scope", "allowed"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      sync: true,
      canCall: ({ key }) =>
        isApprovalKey(key)
          ? true
          : refuse(
              "invalidArguments",
              "Approval key must be <callerKind>:<tool> for a non-ui caller",
              {
                details: key,
              },
            ),
      handler: ({ key, scope, allowed }, env) => {
        if (scope === "session") {
          registry.setSessionApproval(key, allowed);
        } else {
          env.dispatch({ type: "setToolApproval", key, allowed });
        }
        return { key, scope, allowed };
      },
      _meta: { "chlorofil/clientOnly": true },
    }),

    registry.register({
      name: "ui.toolPermissions.list",
      title: "List tool permissions",
      description:
        "Lists every tool a non-ui caller sees, grouped by what it works on, with what a call from external, assistant, iframe and card does: hidden, runs, asks, asksSometimes, asksEveryTime, or runs on a policy, session or always pre-approval.",
      inputSchema: NO_ARGS,
      outputSchema: {
        type: "object",
        properties: {
          rows: {
            type: "array",
            items: {
              type: "object",
              properties: {
                title: { type: "string" },
                tool: { type: "string" },
                group: { type: "string" },
                kind: { enum: ["read", "write", "destructive"] },
                cells: {
                  type: "object",
                  properties: {
                    external: PERMISSION_CELL,
                    assistant: PERMISSION_CELL,
                    iframe: PERMISSION_CELL,
                    card: PERMISSION_CELL,
                  },
                  required: ["external", "assistant", "iframe", "card"],
                  additionalProperties: false,
                },
              },
              required: ["title", "tool", "group", "kind", "cells"],
              additionalProperties: false,
            },
          },
        },
        required: ["rows"],
        additionalProperties: false,
      },
      annotations: READ_ONLY,
      exposedTo: ["ui"],
      sync: true,
      handler: () => ({ rows: registry.toolPermissions() as unknown as JsonValue[] }),
      _meta: { "chlorofil/clientOnly": true },
    }),
  ];
}
