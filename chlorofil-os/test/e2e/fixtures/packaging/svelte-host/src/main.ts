/**
 * Entry of index.html: registers the host's card type, then mounts the native Svelte shell with
 * `mountChlorofilSvelte` on the host's own storage keys, the built-in types, the first-run seed and the
 * package's icons. `public/config.json` (the runtime config) may name an assistant endpoint. The
 * mount handle is `window.__hostMount` for the packaging suite.
 */
import { registerCardType } from "@chlorofil-os/core";
import { loadRuntimeConfig } from "@chlorofil-os/core/browser/runtimeConfig.js";
import {
  createFixedWorkspaceDirectory,
  createLocalAuditStorage,
  createLocalStorageAdapter,
  mountChlorofilSvelte,
  type SvelteMountOptions,
} from "@chlorofil-os/svelte";
import { shellIconResolver } from "@chlorofil-os/svelte/icons";
import { counterType } from "./counter";
import { seedWorkspace } from "./seed";
import "@chlorofil-os/svelte/theme.css";
import "./index.css";

/** The host's storage keys. */
const WORKSPACE_KEY = "svelte-host:workspace";
const AUDIT_KEY = "svelte-host:audit";

/**
 * `{ "assistant": { "endpoint": { "baseUrl", "workspaceId" } } }` of `config.json` as the mount's
 * `assistant` option; none when the file or the endpoint is missing.
 */
async function assistantOption(): Promise<Pick<SvelteMountOptions, "assistant">> {
  const config = (await loadRuntimeConfig()) as {
    assistant?: { endpoint?: { baseUrl?: unknown; workspaceId?: unknown } };
  } | null;
  const { baseUrl, workspaceId } = config?.assistant?.endpoint ?? {};
  if (typeof baseUrl !== "string" || typeof workspaceId !== "string") return {};
  return { assistant: { endpoint: { baseUrl, workspaceId } } };
}

registerCardType(counterType);

const container = document.getElementById("root");
if (!container) throw new Error("index.html has no #root element");

const mount = mountChlorofilSvelte(container, {
  directory: createFixedWorkspaceDirectory({
    workspace: createLocalStorageAdapter(WORKSPACE_KEY),
    audit: createLocalAuditStorage(AUDIT_KEY),
  }),
  seed: seedWorkspace,
  iconResolver: shellIconResolver,
  ...(await assistantOption()),
});
(window as unknown as { __hostMount: typeof mount }).__hostMount = mount;
