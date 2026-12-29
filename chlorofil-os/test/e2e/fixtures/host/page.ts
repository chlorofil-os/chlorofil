/** What the host pages of the shells without React share (dev server only). */
import { loadWorkspaceIfAsked, resetIfAsked } from "@/devParams";
import type { MountOptions } from "@/shell-common/mountRuntime";
import { ICON_MARKUP } from "./iconMarkup";

/** The page's mount point, `#root`. */
export function rootElement(): HTMLElement {
  const root = document.getElementById("root");
  if (!root) throw new Error("the host page has no #root element");
  return root;
}

/** Clears or loads the stored workspace as the URL asks. */
export async function preparePage(): Promise<void> {
  resetIfAsked();
  await loadWorkspaceIfAsked();
}

/** The static SVG markup of the icon `name`; no React. */
export const iconResolver = (name: string): string => ICON_MARKUP[name] ?? "";

/**
 * `?backend=<base URL>&ws=<workspace id>[&token=<bearer token>][&poll=<seconds>]`: the mount option
 * `backend`, as the backend builds of the React host page read it (test/e2e/setup.mjs).
 */
export function backendAsked(): Pick<MountOptions, "backend"> {
  const query = new URLSearchParams(location.search);
  const baseUrl = query.get("backend");
  if (!baseUrl) return {};
  const token = query.get("token");
  const poll = query.get("poll");
  return {
    backend: {
      baseUrl,
      workspaceId: query.get("ws") ?? "",
      ...(token ? { getToken: () => Promise.resolve(token) } : {}),
      ...(poll ? { pollSeconds: Number(poll) } : {}),
    },
  };
}
