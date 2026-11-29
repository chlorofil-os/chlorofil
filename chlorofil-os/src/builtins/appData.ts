/**
 * `app` card data (spec 02-card-types §5.1): its shape, check, source and the label a card without
 * an app-supplied summary text shows. Pure.
 */
import {
  type AppSource,
  type AppStateData,
  isAppState,
  isPlainObject,
  sourceProblem,
} from "@/core";

/**
 * `app` data (spec 02-card-types §5.1); no `src` and no `html` = not set up yet (the full view
 * asks).
 */
export interface AppCardData extends AppStateData {
  readonly src?: string;
  readonly html?: string;
  readonly connectDomains: readonly string[];
  readonly resourceDomains: readonly string[];
}

const KEYS = new Set(["src", "html", "connectDomains", "resourceDomains", "state", "summary"]);

const isStrings = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((s) => typeof s === "string");

export function isAppCardData(data: unknown): data is AppCardData {
  if (!isPlainObject(data) || !Object.keys(data).every((k) => KEYS.has(k))) return false;
  const { src, html, connectDomains, resourceDomains } = data;
  if (!isStrings(connectDomains) || !isStrings(resourceDomains) || !isAppState(data)) return false;
  if (src === undefined && html === undefined) return true;
  if (
    (src !== undefined && typeof src !== "string") ||
    (html !== undefined && typeof html !== "string")
  ) {
    return false;
  }
  return sourceProblem({ src, html, connectDomains, resourceDomains } as AppSource) === null;
}

/** The card's document and domains, or undefined while it has none. */
export function appSource(data: AppCardData): AppSource | undefined {
  const { src, html, connectDomains, resourceDomains } = data;
  if (src !== undefined) return { src, connectDomains, resourceDomains };
  if (html !== undefined) return { html, connectDomains, resourceDomains };
  return undefined;
}

/** The host of `src`, "Inline app", or "No app yet". */
export function sourceLabel(data: AppCardData): string {
  if (data.html !== undefined) return "Inline app";
  if (data.src === undefined) return "No app yet";
  try {
    return new URL(data.src).host;
  } catch {
    return data.src;
  }
}
