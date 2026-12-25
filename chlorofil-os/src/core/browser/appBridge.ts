/**
 * The `ctx.app` channel of iframe app cards (spec 02-card-types §5.2–§5.4, §5.6): what an app's
 * frame may do in the registry, always as caller `iframe:<id>`, and the shell option
 * `sandboxOrigin` (spec 02-card-types §5.3). The shell builds one factory per workspace
 * (`createAppBridges`) and hands it to the context builder; the host view (appHost.ts) uses the
 * bridge. Browser module: it reads `location`.
 */
import type { AppInbox } from "../assistant/appInbox";
import { PROVISION_TOOLS, withOwnCard } from "../callerPolicy";
import type { CommandRegistry, ConfirmRequest } from "../commandTypes";
import { ToolError } from "../toolResults";
import { isPlainObject, type JsonObject, type JsonValue } from "../jsonSchema";
import type { AppToolDecl } from "../iframeCardType";
import type { CardId, WorkspaceState } from "../model";
import { messageOf, refuse } from "../refusal";
import { getCardType } from "../registry";
import {
  selectDisplayNumber,
  selectInBin,
  selectNode,
  selectParent,
  selectPath,
} from "../selectors";
import type { AppBridge, AppHostWords } from "../view";
import type { WorkspaceStore } from "../workspace";

const UNTRUSTED = { readOnlyHint: false, destructiveHint: true, idempotentHint: false } as const;

/** Shell config of the app host (spec 02-card-types §5.3). */
export interface AppHostOptions {
  /** Origin of the sandbox proxy, e.g. `https://sandbox.example.com`; unset = opaque frames. */
  readonly sandboxOrigin?: string | undefined;
}

/**
 * The assistant card that takes what the app card `app` forwards (spec 02-card-types §5.2 "when the
 * panel is open"): the assistant card docked in either slot (spec 05-shell §1.4), when its scope,
 * its parent's subtree (spec 08-assistant §3), holds `app`; else undefined.
 */
export function forwardTarget(state: WorkspaceState, app: CardId): CardId | undefined {
  const { tree } = state;
  const node = [state.ui.dockedCardId, state.ui.bottomDockedCardId]
    .map((docked) => (docked === undefined ? undefined : selectNode(tree, docked)))
    .find((card) => card && getCardType(card.type)?.assistant === true);
  if (!node || !!selectInBin(tree, node.id)) return undefined;
  const scope = selectParent(tree, node.id);
  return scope && selectPath(tree, app).some((n) => n.id === scope.id) ? node.id : undefined;
}

/**
 * `origin` normalised, or undefined (with a warning) when it is not an http(s) origin or is the
 * shell's own: a proxy frame has `allow-same-origin`, which must never share the shell's origin.
 */
function proxyOrigin(origin: string | undefined): string | undefined {
  if (!origin) return undefined;
  let parsed: URL | undefined;
  try {
    parsed = new URL(origin);
  } catch {
    parsed = undefined;
  }
  if (parsed && /^https?:$/.test(parsed.protocol) && parsed.origin !== location.origin) {
    return parsed.origin;
  }
  console.warn(`ChloroFilOS: sandboxOrigin ${origin} is unusable; app frames use opaque origins.`);
  return undefined;
}

/**
 * The `ctx.app` factory for one workspace (spec 02-card-types §5.4): every call is made as caller
 * `iframe:<id>`. `tools/list` shows only the card's own type's tools and the provision allow-list
 * (decisions 111, 306: `workspace.notify`, `.notify.batch`, `.notify.cancel`,
 * `workspace.people.list`); `tools/call`
 * fills `cardId` (a provision tool's only where it takes one; a different one is refused by the
 * registry's scope check); `ui/open-link` asks the registry's
 * confirmation dialog; `chlorofil/notify` posts a toast about the card (caller `ui`, no action);
 * `ui/message` and `ui/update-model-context` content goes to `inbox` for the docked assistant card
 * (`forwardTarget`), and the card's model context leaves it at unmount. Everything a bridge
 * registered or subscribed ends with the mount's signal.
 * `words`, the shell's wording for the host (`appHostWords`), rides on every bridge.
 */
export function createAppBridges(
  registry: CommandRegistry,
  store: WorkspaceStore,
  options: AppHostOptions & { readonly words: AppHostWords; readonly inbox?: AppInbox | undefined },
): (id: CardId, signal: AbortSignal) => AppBridge {
  const sandboxOrigin = proxyOrigin(options.sandboxOrigin);
  const { words, inbox } = options;
  return (id, signal) => {
    const caller = `iframe:${id}` as const;
    const node = () => selectNode(store.getState().tree, id);
    const prefix = () => `card.${node()?.type ?? ""}.`;
    const ended = new Error("The card's view is unmounted");
    const own = (off: () => void) => {
      signal.addEventListener("abort", off, { once: true });
      return off;
    };
    if (inbox) own(() => inbox.forget(id));
    return {
      ...(sandboxOrigin ? { sandboxOrigin } : {}),
      words,
      appTools: registry.flags["iframe.appTools"],
      listTools: () =>
        signal.aborted
          ? []
          : registry
              .listTools(caller)
              .filter((t) => t.name.startsWith(prefix()) || PROVISION_TOOLS.has(t.name)),
      callTool: (name, args) => {
        if (signal.aborted) return Promise.reject(ended);
        if (!PROVISION_TOOLS.has(name)) {
          return registry.callTool(name, { cardId: id, ...args }, caller);
        }
        const tool = registry.listTools(caller).find((t) => t.name === name);
        return registry.callTool(name, withOwnCard(tool, args, id) as JsonObject, caller);
      },
      readResource: (uri) => {
        if (signal.aborted) throw ended;
        return registry.readResource(uri, caller);
      },
      confirmLink: (url) => {
        const card = node();
        if (signal.aborted || !card) return Promise.resolve(false);
        const number = selectDisplayNumber(store.getState().tree, id);
        const request: ConfirmRequest = {
          tool: "ui/open-link",
          title: words.openLink,
          caller,
          card: { id, number, title: card.title },
          args: { url },
        };
        return registry.confirm(request);
      },
      notify: (level, text) => {
        if (signal.aborted) return false;
        try {
          const result = registry.callToolSync("ui.notify", { level, text, cardId: id }, "ui");
          return result.isError !== true;
        } catch {
          return false;
        }
      },
      forward: (method, content) => {
        const assistant = signal.aborted ? undefined : forwardTarget(store.getState(), id);
        if (!inbox || assistant === undefined) return false;
        inbox.post(assistant, { app: id, method, content });
        return true;
      },
      onToolCall: (listener) =>
        own(
          registry.onToolCalled(({ detail, args, result }) => {
            const start = prefix();
            if (detail.caller === caller || !detail.tool.startsWith(start)) return;
            if (!isPlainObject(args) || args["cardId"] !== id) return;
            const { cardId: _card, ...rest } = args;
            listener({ name: detail.tool.slice(start.length), args: rest, result });
          }),
        ),
      onToolPending: (listener) =>
        own(
          registry.onToolPending(({ caller: by, tool, args, outcome }) => {
            const start = prefix();
            if (by === caller || !tool.startsWith(start)) return;
            if (!isPlainObject(args) || args["cardId"] !== id) return;
            const { cardId: _card, ...rest } = args;
            listener({
              name: tool.slice(start.length),
              args: rest,
              cancelled: outcome.then(({ ran, result }) =>
                ran ? null : (result.content[0]?.text ?? ""),
              ),
            });
          }),
        ),
      exposeTools: (tools, run, untrusted = false) => {
        const offs = Object.entries(tools).flatMap(([name, decl]) => {
          const shown = untrusted
            ? { ...decl, description: untrustedText(decl.description, id) }
            : decl;
          try {
            return [
              registry.register(proxyTool(prefix() + name, shown, id, (args) => run(name, args))),
            ];
          } catch (error) {
            console.warn(`ChloroFilOS: app tool ${name} dropped: ${messageOf(error)}`);
            return [];
          }
        });
        return own(() => {
          for (const off of offs.splice(0)) off();
        });
      },
    };
  };
}

/** The longest description the registry takes (spec 07-commands §2). */
const MAX_DESCRIPTION = 500;

/**
 * An app's own tool description as untrusted data of its card (spec 08-assistant §6): the JSON
 * `{ untrusted, source, content }`, the content cut until it fits the registry's 500 characters.
 */
export function untrustedText(text: string, id: CardId): string {
  let content = text;
  for (;;) {
    const wrapped = JSON.stringify({ untrusted: true, source: `card:${id}`, content });
    if (wrapped.length <= MAX_DESCRIPTION || content === "") return wrapped;
    content = content.slice(0, Math.max(0, content.length - (wrapped.length - MAX_DESCRIPTION)));
  }
}

/**
 * A declared app tool as a registry tool (spec 02-card-types §5.4, §5.6): untrusted annotations
 * (every assistant call confirms), only on its own card, the call proxied to the frame; an app
 * error result is the refusal `actionFailed`.
 */
function proxyTool(
  name: string,
  decl: AppToolDecl,
  id: CardId,
  run: (args: JsonObject) => Promise<JsonValue>,
) {
  const schema = decl.inputSchema;
  return {
    name,
    title: decl.title,
    description: decl.description,
    inputSchema: {
      ...schema,
      properties: { ...schema.properties, cardId: { type: "string" } },
      required: ["cardId", ...(schema.required ?? [])],
    },
    annotations: UNTRUSTED,
    exposedTo: ["ui", "assistant", "external"],
    canCall: (args: JsonObject) =>
      args["cardId"] === id ? true : refuse("outsideScope", "Not this app's card", { cardId: id }),
    handler: async (args: JsonObject) => {
      const { cardId: _card, ...rest } = args;
      const result = await run(rest);
      const text = isPlainObject(result) ? JSON.stringify(result["content"] ?? "") : "";
      if (isPlainObject(result) && result["isError"] === true) {
        throw new ToolError(refuse("actionFailed", `The app failed: ${text}`, { name }));
      }
      return isPlainObject(result) && result["structuredContent"] !== undefined
        ? result["structuredContent"]
        : result;
    },
  } as const;
}
