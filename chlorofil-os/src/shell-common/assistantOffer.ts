/**
 * Whether a shell offers the assistant (spec 08-assistant §1, §5; plan decision 116): only while a
 * model provider resolves from the mount option (`providerResolves`) or, in dev builds, the
 * console's stub provider is set. Offered, the shell registers `ui.assistant.open` (the workspace
 * menu's and top bar's "Assistant", the palette's "Open the assistant") and Plus lists the
 * assistant types (`offersType` in controls.ts reads that registration). Assistant cards already in
 * the workspace stay as they are either way; without a provider they show their unavailable state.
 * Also where a mount's provider comes from (`assistantOptions`), shared by all shells' options.
 */
import { type CommandRegistry, getCardType } from "@/core";
import type { AssistantOptions, AssistantSource } from "@/core/assistant/provider";
import type { HttpStorageConfig } from "@/core/browser/http";
import { providerResolves } from "@/core/browser/providers/available";
import { registerAssistantOpen } from "./tools/panelTools";

/**
 * Registers `ui.assistant.open` for `type` while `source` offers a provider: at once when the
 * option says so, when a `requireFeature` backend answers yes, and while the dev override is set.
 * Nothing without a `source` or with `type` not registered. Returns the stop, which unregisters it.
 */
export function offerAssistant(
  registry: CommandRegistry,
  source: AssistantSource | undefined,
  type: string,
): () => void {
  if (!source || !getCardType(type)) return () => undefined;
  let resolved = false;
  let stopped = false;
  let off: (() => void) | null = null;
  const update = () => {
    const on = !stopped && (resolved || (source.override?.get() ?? null) !== null);
    if (on && !off) off = registerAssistantOpen(registry, type);
    else if (!on && off) {
      off();
      off = null;
    }
  };
  const answer = providerResolves(source.options);
  if (typeof answer === "boolean") resolved = answer;
  else
    void answer.then((yes) => {
      resolved = yes;
      update();
    });
  const unsubscribe = source.override?.subscribe(update);
  update();
  return () => {
    stopped = true;
    unsubscribe?.();
    update();
  };
}

/**
 * Dev builds: `?assistant=dev` points the assistant at the reference backend
 * (contract/dev/assistant.mjs) through the dev server's `/dev-assistant` proxy (vite.config.ts).
 */
function devAssistant(): AssistantOptions | undefined {
  if (!import.meta.env.DEV) return undefined;
  if (new URLSearchParams(location.search).get("assistant") !== "dev") return undefined;
  return {
    dictation: new URLSearchParams(location.search).get("dictation") === "1",
    endpoint: { baseUrl: "/dev-assistant", workspaceId: "dev" },
  };
}

/**
 * Where the assistant's provider comes from (spec 09-architecture §5, 08-assistant §5), for every
 * shell's mount options: dev builds' `?assistant=dev`, else the `assistant` option, else with a
 * `backend` the HTTP provider once the backend advertises `features.assistant`; undefined = none.
 */
export function assistantOptions(options: {
  readonly assistant?: AssistantOptions | undefined;
  readonly backend?: HttpStorageConfig | undefined;
}): AssistantOptions | undefined {
  const { assistant, backend } = options;
  return (
    devAssistant() ??
    assistant ??
    (backend ? { endpoint: backend, requireFeature: true } : undefined)
  );
}

/**
 * A mount's assistant source options (spec 08-assistant §5): `assistantOptions`, except that with
 * more than one workspace (`workspaces`) the default endpoint on the `backend` follows the active
 * workspace (`active`, decision 108), one options object per workspace so the backend's answer is
 * asked once each; an explicit `assistant` keeps its own `workspaceId`.
 */
export function assistantSourceOptions(
  options: Parameters<typeof assistantOptions>[0] & { readonly workspaces?: unknown },
  active: () => string | undefined,
): () => AssistantOptions | undefined {
  const fixed = assistantOptions(options);
  const { backend } = options;
  if (!options.workspaces || !backend || !fixed || !("endpoint" in fixed)) {
    return () => fixed;
  }
  if (fixed.endpoint !== backend) return () => fixed;
  const byWorkspace = new Map<string, AssistantOptions>();
  return () => {
    const workspaceId = active() ?? backend.workspaceId;
    let found = byWorkspace.get(workspaceId);
    if (!found) {
      found = { endpoint: { ...backend, workspaceId }, requireFeature: true };
      byWorkspace.set(workspaceId, found);
    }
    return found;
  };
}
