/**
 * The built-in `app` type (spec 02-card-types §4, §5.1): an iframe app card for an existing web
 * tool (`src`) or a small inline HTML app (`html`), with the domains it may reach, its persisted
 * `state` and the `summary` it supplies. Pure part: summary and the `card.app.*` actions (data
 * checks in appData.ts); the views are framework-free DOM (decision 220), lazy (appView.ts,
 * core/browser/appHost.ts).
 */
import {
  type AppSource,
  appStateActions,
  cardAction,
  type CardTypeDef,
  DESTRUCTIVE,
  sourceProblem,
} from "@/core";
import type { WordedViews } from "@/shell-common/wordedViews";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { type AppCardData, isAppCardData, sourceLabel } from "./appData";
import { numberedTitle } from "@/shell-common/numberedTitle";

/**
 * The full and Settings views and the host, in one chunk loaded on the first mount of an app card.
 */
const appChunk = () => import("./appView");

const viewsByStrings = new WeakMap<ShellStrings, ReturnType<WordedViews<AppCardData>>>();

/**
 * The app views worded by `strings` (the host picks them), made once per strings object; all
 * three stay lazy; the full and Settings views are the chunk's views worded by `strings`.
 */
export const appViews: WordedViews<AppCardData> = (strings) => {
  let views = viewsByStrings.get(strings);
  if (!views) {
    views = {
      thumbnail: () => import("@/core/browser/appHost").then((m) => m.appThumbnail),
      full: () => appChunk().then(({ appFull }) => appFull(strings)),
      settings: () => appChunk().then(({ appSettings }) => appSettings(strings)),
    };
    viewsByStrings.set(strings, views);
  }
  return views;
};

const DOMAINS = { type: "array", maxItems: 20, items: { type: "string", maxLength: 200 } } as const;

/**
 * The `app` type: a card without a source asks for a URL in its full view ("Add app…"); its
 * Settings view takes a URL or a pasted document (spec 02-card-types §5.1). Its summary text is the
 * app's text followed by the source host, both on the thumbnail (spec 02-card-types §5.5).
 * `setSource` is not exposed to the app's own frame (spec 07-commands §5).
 */
export const appType: CardTypeDef<AppCardData> = {
  type: "app",
  label: "App",
  icon: { name: "app-window" },
  defaultData: () => ({ connectDomains: [], resourceDomains: [] }),
  isValid: isAppCardData,
  acceptsChildren: false,
  suggestTitle: (ctx) => numberedTitle(ctx, "app", "App"),
  summarize: (data) => {
    const text = data.summary?.text;
    return { ...data.summary, text: text ? `${text} · ${sourceLabel(data)}` : sourceLabel(data) };
  },
  describe: (data) =>
    `App (${sourceLabel(data)})${data.summary?.text ? `: ${data.summary.text}` : ""}`,
  iframe: true,
  actions: {
    ...appStateActions<AppCardData>(),
    setSource: cardAction({
      title: "Set app source",
      description:
        "Loads another document into the app card: an https URL (src) or an inline HTML document (html), and the exact https origins it may connect to and load resources from. Reloads the app.",
      inputSchema: {
        type: "object",
        properties: {
          src: { type: "string", maxLength: 2000 },
          html: { type: "string", maxLength: 256 * 1024 },
          connectDomains: DOMAINS,
          resourceDomains: DOMAINS,
        },
        required: ["connectDomains", "resourceDomains"],
        additionalProperties: false,
      },
      annotations: DESTRUCTIVE,
      exposedTo: ["ui", "assistant", "external"],
      run: (data: AppCardData, { src, html, connectDomains, resourceDomains }) => {
        const domains = {
          connectDomains: connectDomains.map(String),
          resourceDomains: resourceDomains.map(String),
        };
        const source: AppSource = {
          ...(src === undefined ? {} : { src }),
          ...(html === undefined ? {} : { html }),
          ...domains,
        };
        const problem = sourceProblem(source);
        if (problem) throw new Error(`Invalid app source: ${problem}`);
        const { state, summary } = data;
        return {
          data: {
            ...source,
            ...(state === undefined ? {} : { state }),
            ...(summary ? { summary } : {}),
          },
          result: null,
        };
      },
    }),
  },
  views: appViews(DEFAULT_SHELL_STRINGS),
};
