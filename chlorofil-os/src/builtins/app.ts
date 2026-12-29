/**
 * The built-in `app` type (spec 02-card-types §4, §5.1): an iframe app card for an existing web
 * tool (`src`) or a small inline HTML app (`html`). Pure part; the views are lazy.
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
import { DEFAULT_SHELL_STRINGS } from "@/shell-common/strings";
import { oncePerStrings } from "./drawn";
import { type AppCardData, isAppCardData, sourceLabel } from "./appData";
import { numberedTitle } from "@/shell-common/numberedTitle";

/** One chunk, loaded on the first mount of an app card. */
const appChunk = () => import("./appView");

export const appViews: WordedViews<AppCardData> = oncePerStrings((strings) => ({
  thumbnail: () => import("@/core/browser/appHost").then((m) => m.appThumbnail),
  full: () => appChunk().then(({ appFull }) => appFull(strings)),
  settings: () => appChunk().then(({ appSettings }) => appSettings(strings)),
}));

const DOMAINS = { type: "array", maxItems: 20, items: { type: "string", maxLength: 200 } } as const;

/**
 * The summary text is the app's own followed by the source host. `setSource` is not exposed to the
 * app's own frame.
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
