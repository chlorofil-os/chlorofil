/**
 * The activity card's data source (spec 05-shell §5.2, decision 187): one `ActivitySource`
 * interface, so the card reads this device's audit log (`localActivity`, through
 * `workspace.history.list`) and a backend's activity feed (`serverActivity`, behind
 * `features.activity`) the same way; `activityFeed` is the `ctx.activity` a shell hands the card,
 * following whichever applies now. Undo is always local: an entry offers it only while
 * `workspace.undo` with its `auditId` would run, so a server entry only when it is this device's
 * own. Framework-free.
 */
import {
  type ActivityEntry,
  type ActivityFeed,
  type ActivitySource,
  type Caller,
  callerKind,
  type CommandRegistry,
  conforms,
  type Refusal,
  refuse,
  selectNode,
  type ToolResult,
  watch,
  type WorkspaceStore,
} from "@/core";
import type { BackendServices } from "@/core/browser/services";
import { resultOutcome } from "@/core/refusal";
import type { ServerActivityEntry } from "@/core/notifications";

export type { ActivityEntry, ActivitySource, ActorKind } from "@/core";

/** The actor of a local caller. */
export function actorOf(caller: Caller): ActivityEntry["actor"] {
  const kind = callerKind(caller);
  return kind === "ui"
    ? { kind: "user" }
    : kind === "iframe" || kind === "card"
      ? { kind: "app" }
      : { kind };
}

const HISTORY_OUTPUT = {
  type: "object",
  properties: {
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          at: { type: "string" },
          caller: { type: "string" },
          tool: { type: "string" },
          title: { type: "string" },
          undoable: { type: "boolean" },
          cards: {
            type: "array",
            items: {
              type: "object",
              properties: { id: { type: "string" }, title: { type: "string" } },
              required: ["id", "title"],
            },
          },
        },
        required: ["id", "at", "caller", "tool", "title", "undoable", "cards"],
      },
    },
  },
  required: ["entries"],
} as const;

/** The entries of a `workspace.history.list` result; none for an error. */
export function historyEntries(result: ToolResult): ActivityEntry[] {
  const content = result.structuredContent;
  if (result.isError || !conforms(HISTORY_OUTPUT, content)) return [];
  return content.entries.map((e) => ({
    id: e.id,
    at: e.at,
    actor: actorOf(e.caller as Caller),
    tool: e.tool,
    summary: e.title,
    cards: e.cards,
    auditId: e.id,
    undoable: e.undoable,
  }));
}

/**
 * This device's audit log as an activity source: `workspace.history.list` (caller `ui`), refreshed
 * after every call that recorded an audit entry (not after its own reads).
 */
export function localActivity(registry: CommandRegistry): ActivitySource {
  return {
    list: (limit) =>
      Promise.resolve(
        historyEntries(
          registry.callToolSync("workspace.history.list", { limit: Math.min(50, limit) }, "ui"),
        ),
      ),
    subscribe: (listener) =>
      registry.onToolCalled(({ detail }) => {
        if (detail.auditId !== undefined) listener();
      }),
  };
}

/**
 * Undo of `entry` (`workspace.undo` with its `auditId`), caller `ui`; refused when it is not this
 * device's newest undoable change. Undefined for an entry without an audit id (a remote change).
 */
export function undoEntry(
  registry: CommandRegistry,
  entry: ActivityEntry,
): Promise<ToolResult> | undefined {
  if (entry.auditId === undefined) return undefined;
  return registry.callTool("workspace.undo", { entryId: entry.auditId }, "ui");
}

/** A tool's title as the registry lists it to any caller; undefined for a tool not registered. */
function toolTitle(registry: CommandRegistry, name: string): string | undefined {
  for (const caller of ["ui", "assistant", "external"] as const) {
    const tool = registry.listTools(caller).find((t) => t.name === name);
    if (tool) return tool.title;
  }
  return undefined;
}

/**
 * The backend's activity feed (`GET …/activity`) as an activity source: each entry
 * with its actor (the signed-in user's own entries as "You"), the tool's title where this client
 * knows the tool (else the server's summary) and the cards as they are titled now (`gone` for a
 * card no longer here). Undo only on this device's newest undoable audit entry. Refreshed on each
 * `activity.appended` and after every audited call of this device.
 */
export function serverActivity(
  services: BackendServices,
  registry: CommandRegistry,
  store: WorkspaceStore,
  gone: string,
): ActivitySource {
  const entryOf = (
    entry: ServerActivityEntry,
    me: string | undefined,
    undoable: ReadonlySet<string>,
    mine: ReadonlySet<string>,
  ): ActivityEntry => {
    const { tree } = store.getState();
    const self = entry.actor.kind === "user" && entry.actor.id === me;
    const own = entry.auditId !== undefined && mine.has(entry.auditId);
    return {
      id: entry.id,
      at: entry.at,
      actor: {
        kind: entry.actor.kind,
        ...(entry.actor.id === undefined ? {} : { id: entry.actor.id }),
        ...(self || entry.actor.name === undefined || entry.actor.kind !== "user"
          ? {}
          : { name: entry.actor.name }),
      },
      ...(entry.tool === undefined ? {} : { tool: entry.tool }),
      summary: (entry.tool && toolTitle(registry, entry.tool)) ?? entry.summary,
      cards: entry.cardIds.map((id) => ({ id, title: selectNode(tree, id)?.title ?? gone })),
      ...(own && entry.auditId !== undefined ? { auditId: entry.auditId } : {}),
      undoable: own && entry.auditId !== undefined && undoable.has(entry.auditId),
    };
  };
  return {
    async list(limit) {
      const [entries, me] = await Promise.all([
        services.activity(limit).catch(() => []),
        services.me(),
      ]);
      const local = historyEntries(
        registry.callToolSync("workspace.history.list", { limit: 50 }, "ui"),
      );
      const mine = new Set(local.map((e) => e.id));
      const undoable = new Set(local.filter((e) => e.undoable).map((e) => e.id));
      return entries.map((e) => entryOf(e, me?.id, undoable, mine));
    },
    subscribe(listener) {
      const offs = [
        services.onActivity(() => listener()),
        registry.onToolCalled(({ detail }) => {
          if (detail.auditId !== undefined) listener();
        }),
      ];
      return () => {
        for (const off of offs) off();
      };
    },
  };
}

/** The newest changes a list asks a feed for: what the activity card shows. */
export const ACTIVITY_LIMIT = 50;

/** How long a feed waits after the last tree change before its listeners re-read. */
const TREE_SETTLE_MS = 150;

const NO_AUDIT_ID: Refusal = refuse("nothingToUndo", "This change has no undo on this device");

/**
 * The shell's `ctx.activity` (decision 187): the backend's feed while `services()` offers
 * `features.activity` (checked on every read, so capabilities that arrive later switch to it),
 * else this device's audit log. Listeners hear every audited call of this device, each
 * `activity.appended` and each capability change, and a tree change (a remote change, a call
 * whose audit entry lands after its result) `TREE_SETTLE_MS` after the last one. `gone` names a
 * card the backend's feed lists that is no longer here.
 */
export function activityFeed(
  registry: CommandRegistry,
  store: WorkspaceStore,
  services: () => BackendServices | null | undefined,
  gone: string,
): ActivityFeed {
  const local = localActivity(registry);
  const servers = new WeakMap<BackendServices, ActivitySource>();
  const source = (): ActivitySource => {
    const current = services();
    if (!current?.activityAvailable()) return local;
    let server = servers.get(current);
    if (!server) {
      server = serverActivity(current, registry, store, gone);
      servers.set(current, server);
    }
    return server;
  };
  return {
    list: (limit) => source().list(limit),
    subscribe(listener) {
      const current = services();
      let settle: ReturnType<typeof setTimeout> | undefined;
      const offs = [
        watch(
          store,
          (state) => state.tree,
          () => {
            clearTimeout(settle);
            settle = setTimeout(listener, TREE_SETTLE_MS);
          },
        ),
        () => clearTimeout(settle),
        registry.onToolCalled(({ detail }) => {
          if (detail.auditId !== undefined) listener();
        }),
        ...(current
          ? [current.onActivity(() => listener()), current.onCapabilities(listener)]
          : []),
      ];
      return () => {
        for (const off of offs) off();
      };
    },
    undo: async (entry) => {
      const result = undoEntry(registry, entry);
      return result ? resultOutcome(await result) : NO_AUDIT_ID;
    },
  };
}
