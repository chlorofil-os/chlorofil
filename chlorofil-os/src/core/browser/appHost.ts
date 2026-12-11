/**
 * MCP Apps host side of the iframe app card (spec 02-card-types §5): the full view that runs an app
 * in a sandboxed frame and speaks JSON-RPC 2.0 with it over `postMessage`, and the summary-only
 * thumbnail; their channel to the registry is `ctx.app` (appBridge.ts). Loaded on the first mount
 * of an app card (core/iframeCardType.ts, the `app` type's lazy views). Messages are accepted only
 * from the view's own frame (`event.source`; in proxy mode also `event.origin`), so ids in params
 * never select the card. Vanilla DOM, styled with the theme tokens (spec 05-shell §8), so it runs
 * under any shell. Protocol names and payload shapes from the MCP Apps specification 2026-01-26
 * (spec 02-card-types §5).
 */
import type { ToolDescriptor } from "../commandTypes";
import { ToolNotFoundError } from "../toolResults";
import {
  appToolDecls,
  type AppSource,
  type AppToolDecl,
  KEY_NOTIFICATION,
} from "../iframeCardType";
import {
  isJsonValue,
  isPlainObject,
  type JsonObject,
  type JsonValue,
  stringProp,
} from "../jsonSchema";
import { messageOf } from "../refusal";
import type { CardView, FullContext, ThumbnailContext } from "../view";

export const PROTOCOL_VERSION = "2026-01-26";
/** The static proxy page every sandbox origin serves (public/sandbox-proxy.html). */
export const PROXY_PATH = "/sandbox-proxy.html";

const HANDSHAKE_MS = 5000;
const APP_TOOL_MS = 30_000;
/** How long the container's size must hold before `host-context-changed` reports it. */
const RESIZE_SETTLE_MS = 150;

/* -------------------------------------------------------------------------- */
/* Document, CSP and host context                                             */
/* -------------------------------------------------------------------------- */

/**
 * The inline document with its CSP (spec 02-card-types §5.3) as the very first thing in it, so no
 * markup of the app's can come before the policy; a later `<!doctype>` of the app's is ignored by
 * the parser.
 */
export function withCsp(html: string, source: AppSource): string {
  const res = source.resourceDomains.join(" ");
  const or = (list: string) => list || "'none'";
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' ${res}`,
    `style-src 'unsafe-inline' ${res}`,
    `img-src data: ${res}`,
    `font-src ${or(res)}`,
    `media-src ${or(res)}`,
    `connect-src ${or(source.connectDomains.join(" "))}`,
    "frame-src 'none'",
    "base-uri 'none'",
  ]
    .map((d) => d.trim())
    .join("; ");
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${csp}">${html}`;
}

/**
 * MCP Apps standard variables from the spec 05-shell §8 tokens, as complete values: the frame
 * does not inherit the shell's custom properties.
 */
const COLOR_VARIABLES: readonly (readonly [string, string])[] = [
  ["--color-background-primary", "--card"],
  ["--color-background-secondary", "--muted"],
  ["--color-background-tertiary", "--background"],
  ["--color-background-inverse", "--foreground"],
  ["--color-background-danger", "--destructive"],
  ["--color-text-primary", "--card-foreground"],
  ["--color-text-secondary", "--muted-foreground"],
  ["--color-text-inverse", "--background"],
  ["--color-text-danger", "--destructive"],
  ["--color-text-success", "--chlorofil-success"],
  ["--color-text-warning", "--chlorofil-warning"],
  ["--color-text-info", "--chlorofil-info"],
  ["--color-border-primary", "--border"],
  ["--color-border-secondary", "--input"],
  ["--color-ring-primary", "--ring"],
];

/** The token values under `el`, as MCP Apps style variables. */
export function styleVariables(el: Element): Record<string, string> {
  const style = getComputedStyle(el);
  const read = (token: string) => style.getPropertyValue(token).trim();
  const fallback = read("--muted-foreground");
  const radius = read("--radius") || "0.75rem";
  return {
    ...Object.fromEntries(
      COLOR_VARIABLES.map(([name, token]) => [name, `hsl(${read(token) || fallback})`]),
    ),
    "--border-radius-sm": `calc(${radius} - 4px)`,
    "--border-radius-md": `calc(${radius} - 2px)`,
    "--border-radius-lg": radius,
    "--border-radius-xl": `calc(${radius} + 4px)`,
    "--font-sans": style.fontFamily,
  };
}

/* -------------------------------------------------------------------------- */
/* Views                                                                      */
/* -------------------------------------------------------------------------- */

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.style.cssText = style;
  node.textContent = text ?? "";
  return node;
}

const TONES: Readonly<Record<string, string>> = {
  success: "var(--chlorofil-success, var(--muted-foreground))",
  warning: "var(--chlorofil-warning, var(--muted-foreground))",
  info: "var(--chlorofil-info, var(--muted-foreground))",
  danger: "var(--destructive)",
};

/**
 * Summary only (spec 02-card-types §5.5): status, up to 3 metrics and the text, from `ctx.summary`;
 * never the app's live content, so no frame (spec 05-shell §10).
 */
export const appThumbnail: CardView<ThumbnailContext> = {
  mount(container, ctx) {
    const root = el(
      "div",
      "display:flex;flex-direction:column;gap:8px;font-size:14px;color:hsl(var(--card-foreground))",
    );
    root.setAttribute("data-app-summary", "");
    const render = ({ summary }: ThumbnailContext) => {
      const { status, metrics = [], text } = summary;
      const tone = TONES[status?.tone ?? ""] ?? "var(--muted-foreground)";
      root.replaceChildren(
        ...(status ? [el("p", `margin:0;font-weight:500;color:hsl(${tone})`, status.label)] : []),
        ...metrics
          .slice(0, 3)
          .map((m) =>
            el("p", "margin:0", `${m.label}: ${String(m.value)}${m.unit ? ` ${m.unit}` : ""}`),
          ),
        ...(text ? [el("p", "margin:0;color:hsl(var(--muted-foreground))", text)] : []),
      );
    };
    render(ctx);
    container.append(root);
    return { update: render, unmount: () => root.remove() };
  },
};

type Pending = (message: Readonly<Record<string, unknown>>) => void;

/**
 * The part of a `ui/message` / `ui/update-model-context` the assistant gets (spec 02-card-types
 * §5.2): `content` and `structuredContent`, whichever are JSON; a claimed `role` is left out.
 * Undefined when neither is.
 */
function forwardedContent(params: Readonly<Record<string, unknown>>): JsonObject | undefined {
  const picked = Object.fromEntries(
    ["content", "structuredContent"].flatMap((key) => {
      const value = params[key];
      return value !== undefined && isJsonValue(value) ? [[key, value]] : [];
    }),
  );
  return Object.keys(picked).length > 0 ? picked : undefined;
}

/** Whether a relayed key is one the host takes from a frame (spec 02-card-types §5.5). */
function relayable(p: Readonly<Record<string, unknown>>): boolean {
  const key = typeof p["key"] === "string" ? p["key"].toLowerCase() : "";
  const mod = p["ctrlKey"] === true || p["metaKey"] === true;
  return key === "escape" || (mod && (key === "k" || key === "z" || p["code"] === "Backslash"));
}

const BUTTON =
  "padding:4px 10px;border-radius:calc(var(--radius) - 4px);border:1px solid hsl(var(--border));background:hsl(var(--secondary));color:hsl(var(--secondary-foreground));font:inherit;cursor:pointer";

/**
 * The app's full view (spec 02-card-types §5): one frame per mount, the document from
 * `sourceOf(ctx.data)` (a new source reloads it). Opaque mode (no `ctx.app.sandboxOrigin`):
 * `sandbox="allow-scripts"`, inline documents as `srcdoc` with their CSP. Proxy mode: the proxy
 * page on the sandbox origin (`allow-scripts allow-same-origin`), which gets the document after
 * `sandbox-proxy-ready`. The handshake must arrive within 5s, else "App not responding" with
 * Reload. `hostContext` carries `readOnly` (`ctx.readOnly`, spec 06-persistence-sync §9.3).
 * `ui/message` and `ui/update-model-context` go to the docked assistant card through
 * `ctx.app.forward` (`{}`), else are dropped (`{ isError: true }`). Theme, read-only and locale
 * changes and container resizes (once the size settles) reach the app as `host-context-changed`;
 * calls of the card's tools by other callers as `tool-input` and `tool-result` (one that waits for
 * the confirmation dialog first as `tool-input-partial`, then `tool-cancelled` with the reason when
 * it does not run), those before the app's `ui/notifications/initialized` queued until it arrives;
 * `tools` (a third-party type's declarations) are registered while mounted and run in the app; so
 * are, with flag `iframe.appTools` (`ctx.app.appTools`), the tools an app declares itself
 * (`appCapabilities.tools` in `ui/initialize`): listed with `tools/list` once it is initialized and
 * again on its `notifications/tools/list_changed`, their descriptions untrusted. Relayed keys are
 * dispatched on the frame as unclaimed keydowns, which the shell's key controller handles. A 2px
 * ring marks the frame while it has focus: set when the window blurs with the frame as
 * `document.activeElement` (neither `:focus` on the frame element nor a focus event on it reports
 * focus moving into a frame's document), cleared on the next `focusin` or window `focus`. Wording
 * from `ctx.app.words` (none without a bridge, which runs no app). Unmount posts
 * `ui/resource-teardown` without waiting: the shell detaches the container right after (spec
 * 03-views §1 rule 4), which ends the frame's document.
 */
export function appFullView<D>(
  sourceOf: (data: D) => AppSource | undefined,
  tools: Readonly<Record<string, AppToolDecl>> = {},
): CardView<FullContext<D>> {
  return {
    mount(container, ctx) {
      let current = ctx;
      const life = new AbortController();
      const { signal } = life;
      ctx.signal.addEventListener("abort", () => life.abort(), { once: true });
      const bridge = ctx.app;
      const origin = bridge?.sandboxOrigin;
      const box = el(
        "div",
        "position:relative;display:flex;flex-direction:column;flex:1;min-height:320px;border-radius:var(--radius);outline-offset:2px",
      );
      const banner = el(
        "div",
        "display:none;align-items:center;gap:8px;padding:8px 0;font-size:14px;color:hsl(var(--destructive))",
      );
      banner.setAttribute("role", "alert");
      const reload = el("button", BUTTON, bridge?.words.reload);
      reload.type = "button";
      banner.append(el("span", "", bridge?.words.notResponding), reload);
      container.append(banner, box);

      let frame: HTMLIFrameElement | undefined;
      let source: AppSource | undefined;
      let ready = false;
      let initialized = false;
      let declaresTools = false;
      let offAppTools: (() => void) | undefined;
      let queued: JsonObject[] = [];
      let timer = 0;
      let settle = 0;
      let sentSize = "";
      let seq = 0;
      const pending = new Map<string, Pending>();

      const post = (message: JsonObject) => {
        frame?.contentWindow?.postMessage({ jsonrpc: "2.0", ...message }, origin ?? "*");
      };
      const notify = (method: string, params: JsonObject = {}) => post({ method, params });
      const request = (method: string, params: JsonObject) =>
        new Promise<JsonValue>((resolve, reject) => {
          const id = `host-${++seq}`;
          const done = setTimeout(() => {
            pending.delete(id);
            reject(new Error(`${method} timed out`));
          }, APP_TOOL_MS);
          pending.set(id, (reply) => {
            clearTimeout(done);
            const error = reply["error"];
            if (error !== undefined) reject(new Error(stringProp(error, "message") ?? method));
            else resolve((reply["result"] ?? null) as JsonValue);
          });
          post({ id, method, params });
        });

      const dimensions = (): JsonObject => {
        const rect = container.getBoundingClientRect();
        const size = { width: Math.round(rect.width), height: Math.round(rect.height) };
        sentSize = JSON.stringify(size);
        return size;
      };
      const hostContext = (): JsonObject => ({
        theme: current.theme.mode,
        styles: { variables: styleVariables(container) },
        displayMode: "inline",
        availableDisplayModes: ["inline"],
        containerDimensions: dimensions(),
        locale: navigator.language,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        platform: "web",
        readOnly: current.readOnly,
      });
      const contextChanged = (params: JsonObject) => {
        if (ready) notify("ui/notifications/host-context-changed", params);
      };
      const showRing = (on: boolean) => {
        box.style.outline = on ? "2px solid hsl(var(--ring))" : "";
      };

      const dropAppTools = () => {
        offAppTools?.();
        offAppTools = undefined;
      };
      const listAppTools = () => {
        if (!bridge?.appTools || !declaresTools || !initialized) return;
        const at = frame;
        request("tools/list", {}).then(
          (result) => {
            if (frame !== at || signal.aborted) return;
            dropAppTools();
            offAppTools = bridge.exposeTools(
              appToolDecls(result),
              (name, args) => request("tools/call", { name, arguments: args }),
              true,
            );
          },
          (error: unknown) => console.warn("ChloroFilOS: the app's tools/list failed.", error),
        );
      };

      const load = () => {
        frame?.remove();
        dropAppTools();
        ready = false;
        initialized = false;
        declaresTools = false;
        queued = [];
        showRing(false);
        banner.style.display = "none";
        clearTimeout(timer);
        source = sourceOf(current.data);
        if (!source || !bridge) {
          frame = undefined;
          box.replaceChildren(
            el("p", "margin:auto;color:hsl(var(--muted-foreground))", bridge?.words.noApp),
          );
          return;
        }
        const next = document.createElement("iframe");
        next.title = current.meta.title;
        next.setAttribute("data-chlorofil-app", "");
        next.referrerPolicy = "no-referrer";
        next.style.cssText = "flex:1;width:100%;border:0;border-radius:inherit;display:block";
        if (origin) {
          next.setAttribute("sandbox", "allow-scripts allow-same-origin");
          next.src = origin + PROXY_PATH;
        } else {
          next.setAttribute("sandbox", "allow-scripts");
          if (source.html !== undefined) next.srcdoc = withCsp(source.html, source);
          else if (source.src) next.src = source.src;
        }
        box.replaceChildren(next);
        frame = next;
        timer = window.setTimeout(() => {
          if (!ready) banner.style.display = "flex";
        }, HANDSHAKE_MS);
      };

      const answer = async (method: string, params: Readonly<Record<string, unknown>>) => {
        switch (method) {
          case "ui/initialize": {
            const capabilities = params["appCapabilities"];
            declaresTools = isPlainObject(capabilities) && isPlainObject(capabilities["tools"]);
            ready = true;
            clearTimeout(timer);
            banner.style.display = "none";
            return {
              protocolVersion: PROTOCOL_VERSION,
              hostInfo: { name: "ChloroFilOS", version: "0.4.1" },
              hostCapabilities: { openLinks: {}, serverTools: {}, serverResources: {} },
              hostContext: hostContext(),
            };
          }
          case "tools/list":
            return { tools: (bridge?.listTools() ?? []).map(listed) };
          case "tools/call": {
            const args = params["arguments"] ?? {};
            if (!bridge || !isPlainObject(args)) throw new Error("Invalid params");
            const result = await bridge.callTool(
              stringProp(params, "name") ?? "",
              args as JsonObject,
            );
            return result as unknown as JsonObject;
          }
          case "resources/read":
            if (!bridge) throw new Error("No host");
            return bridge.readResource(stringProp(params, "uri") ?? "") as unknown as JsonObject;
          case "ui/open-link": {
            const url = stringProp(params, "url") ?? "";
            const ok = /^https?:\/\//i.test(url) && (await bridge?.confirmLink(url)) === true;
            if (ok) window.open(url, "_blank", "noopener,noreferrer");
            return ok ? {} : { isError: true };
          }
          case "chlorofil/notify": {
            const level = stringProp(params, "level") ?? "info";
            const text = (stringProp(params, "text") ?? "").slice(0, 500);
            const levels = ["info", "success", "warning", "error"] as const;
            const known = levels.find((l) => l === level);
            return known && text && bridge?.notify(known, text) ? {} : { isError: true };
          }
          case "ui/request-display-mode":
            return { mode: "inline" };
          case "ui/message":
          case "ui/update-model-context": {
            const content = forwardedContent(params);
            return content && bridge?.forward(method, content) ? {} : { isError: true };
          }
          case "ping":
            return {};
          default:
            throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
        }
      };

      const onNotification = (method: string, params: Readonly<Record<string, unknown>>) => {
        if (method === KEY_NOTIFICATION && frame && relayable(params)) {
          const pick = (k: string) => params[k] === true;
          const key = stringProp(params, "key") ?? "";
          const code = stringProp(params, "code") ?? "";
          frame.dispatchEvent(
            new KeyboardEvent("keydown", {
              key,
              code,
              ctrlKey: pick("ctrlKey"),
              metaKey: pick("metaKey"),
              altKey: pick("altKey"),
              shiftKey: pick("shiftKey"),
              bubbles: true,
              cancelable: true,
              composed: true,
            }),
          );
        } else if (method === "ui/notifications/initialized" && ready && !initialized) {
          initialized = true;
          for (const message of queued.splice(0)) post(message);
          listAppTools();
        } else if (method === "notifications/tools/list_changed") {
          listAppTools();
        } else if (method === "ui/notifications/sandbox-proxy-ready" && source) {
          notify("ui/notifications/sandbox-resource-ready", {
            sandbox: "allow-scripts",
            ...(source.html !== undefined
              ? { html: withCsp(source.html, source) }
              : { src: source.src ?? "" }),
          });
        }
      };

      window.addEventListener("blur", () => showRing(!!frame && document.activeElement === frame), {
        signal,
      });
      window.addEventListener("focus", () => showRing(false), { signal });
      document.addEventListener("focusin", () => showRing(false), { signal });
      window.addEventListener(
        "languagechange",
        () => contextChanged({ locale: navigator.language }),
        { signal },
      );
      const resizes = new ResizeObserver(() => {
        clearTimeout(settle);
        settle = window.setTimeout(() => {
          const before = sentSize;
          const containerDimensions = dimensions();
          if (ready && sentSize !== before) contextChanged({ containerDimensions });
        }, RESIZE_SETTLE_MS);
      });
      resizes.observe(container);
      signal.addEventListener("abort", () => {
        resizes.disconnect();
        clearTimeout(settle);
      });

      window.addEventListener(
        "message",
        (event) => {
          if (!frame?.contentWindow || event.source !== frame.contentWindow) return;
          if (origin && event.origin !== origin) return;
          const message: unknown = event.data;
          if (!isPlainObject(message) || message["jsonrpc"] !== "2.0") return;
          const method = stringProp(message, "method");
          const id = message["id"];
          const params = isPlainObject(message["params"]) ? message["params"] : {};
          if (method === undefined) {
            if (typeof id === "string") pending.get(id)?.(message);
            if (typeof id === "string") pending.delete(id);
            return;
          }
          if (id === undefined) {
            onNotification(method, params);
            return;
          }
          answer(method, params).then(
            (result) => post({ id: id as JsonValue, result }),
            (error: unknown) => {
              const notFound = error instanceof ToolNotFoundError;
              const code = notFound ? -32602 : ((error as { code?: number }).code ?? -32603);
              post({ id: id as JsonValue, error: { code, message: messageOf(error) } });
            },
          );
        },
        { signal },
      );
      reload.addEventListener("click", load, { signal });

      const send = (messages: readonly JsonObject[]) => {
        if (initialized) for (const message of messages) post(message);
        else if (source) queued.push(...messages);
      };
      const offCalls = bridge?.onToolCall(({ args, result }) => {
        const messages: JsonObject[] = [
          { method: "ui/notifications/tool-input", params: { arguments: args } },
          { method: "ui/notifications/tool-result", params: result as unknown as JsonObject },
        ];
        send(messages);
      });
      const offPending = bridge?.onToolPending(({ args, cancelled }) => {
        send([{ method: "ui/notifications/tool-input-partial", params: { arguments: args } }]);
        void cancelled.then((reason) => {
          if (reason === null || signal.aborted) return;
          send([{ method: "ui/notifications/tool-cancelled", params: { reason } }]);
        });
      });
      const offTools =
        bridge && Object.keys(tools).length > 0
          ? bridge.exposeTools(tools, (name, args) =>
              request("tools/call", { name, arguments: args }),
            )
          : undefined;
      signal.addEventListener("abort", () => {
        offCalls?.();
        offPending?.();
        offTools?.();
        dropAppTools();
      });
      load();

      return {
        update(next) {
          const before = current;
          current = next;
          if (JSON.stringify(sourceOf(next.data)) !== JSON.stringify(source)) load();
          else {
            if (before.theme.mode !== next.theme.mode) {
              contextChanged({
                theme: next.theme.mode,
                styles: { variables: styleVariables(container) },
              });
            }
            if (before.readOnly !== next.readOnly) contextChanged({ readOnly: next.readOnly });
          }
          if (frame) frame.title = next.meta.title;
        },
        unmount() {
          if (ready) post({ id: `host-${++seq}`, method: "ui/resource-teardown", params: {} });
          clearTimeout(timer);
          for (const reject of pending.values()) reject({ error: { message: "unmounted" } });
          pending.clear();
          life.abort();
          banner.remove();
          box.remove();
        },
      };
    },
  };
}

/** A registry tool as `tools/list` returns it. */
function listed(tool: ToolDescriptor): JsonObject {
  return {
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema as unknown as JsonObject,
    annotations: { ...tool.annotations },
  };
}
