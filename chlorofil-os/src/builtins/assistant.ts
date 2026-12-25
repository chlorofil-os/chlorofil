/**
 * The built-in `assistant` type (spec 02-card-types §4, 08-assistant §1): a leaf card holding a
 * conversation with the assistant, working on its parent's subtree. Any number, under any card that
 * accepts it; it moves, pins, links and trashes like any card, and a copy starts with an empty
 * conversation (the history and the Undo rows name the original's changes), as does one created by
 * a caller other than `ui` (`workspace.card.create` ignores its data). Named "Assistant <k>" under
 * the root, "<parent title> assistant <k>" elsewhere (spec 02-card-types §6). Pure part: data
 * checks, summary and the unaudited `record` action the turn loop saves through (caller `ui` only).
 * Its views are framework-free DOM (decision 220): the thumbnail here, the full view and the turn
 * loop a lazy chunk (assistantView.ts).
 */
import {
  ASSISTANT_TYPE,
  cardAction,
  type CardTypeDef,
  type CardView,
  IDEMPOTENT,
  type ThumbnailContext,
} from "@/core";
import { h } from "@/shell-common/dom";
import type { WordedViews } from "@/shell-common/wordedViews";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { messageBlobs } from "@/core/assistant/parts";
import { type Conversation, isAssistantData, isConversation, withinLimit } from "./assistantData";
import { numberedTitle } from "@/shell-common/numberedTitle";

/**
 * The assistant card's tile (spec 08-assistant §1): the conversation's last text from the summary,
 * as plain text, and "Stopped." under it when the last turn was stopped (the summary's status).
 */
function assistantThumbnail(strings: ShellStrings): CardView<ThumbnailContext> {
  return {
    mount(container, first) {
      let shown: HTMLElement[] = [];
      const render = (ctx: ThumbnailContext) => {
        for (const node of shown) node.remove();
        const text = ctx.summary.text ?? "";
        const stopped = ctx.summary.status
          ? h(
              "p",
              {
                "data-assistant-stopped": "",
                class: "shrink-0 text-xs italic text-muted-foreground",
              },
              strings.assistantStopped,
            )
          : null;
        shown = text
          ? [
              h(
                "div",
                { class: "flex h-full flex-col gap-1" },
                h(
                  "p",
                  {
                    class:
                      "min-h-0 flex-1 overflow-hidden break-words text-sm leading-5 text-card-foreground",
                  },
                  text,
                ),
                stopped,
              ),
            ]
          : [
              h("p", { class: "text-sm italic text-muted-foreground" }, strings.assistantEmpty),
              ...(stopped ? [stopped] : []),
            ];
        container.append(...shown);
      };
      render(first);
      return {
        update: render,
        unmount() {
          for (const node of shown) node.remove();
        },
      };
    },
  };
}

const viewsByStrings = new WeakMap<ShellStrings, ReturnType<WordedViews<Conversation>>>();

/** The assistant views worded by `strings` (the host picks them); the full view is lazy. */
export const assistantViews: WordedViews<Conversation> = (strings) => {
  let views = viewsByStrings.get(strings);
  if (!views) {
    views = {
      thumbnail: assistantThumbnail(strings),
      full: () => import("./assistantView").then(({ assistantFull }) => assistantFull(strings)),
    };
    viewsByStrings.set(strings, views);
  }
  return views;
};

const SUMMARY_LENGTH = 140;

/** The inline Markdown `assistantText` renders: code, links and images, strong, emphasis. */
const INLINE_MARKS =
  /`([^`\n]+)`|!?\[([^\]\n]*)\]\([^)\s]+\)|\*\*([^*\n]+)\*\*|\*([^*\s][^*\n]*)\*|_([^_\s][^_\n]*)_/g;

/** Line marks: code fences, headings, quotes, bullets and numbers. */
const LINE_MARKS = /^\s*(?:```.*|#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/gm;

/** `text` without its Markdown marks: a link or image reads as its label. */
function plainText(text: string): string {
  return text
    .replace(LINE_MARKS, "")
    .replace(
      INLINE_MARKS,
      (...groups: (string | undefined)[]) => groups.slice(1, 6).find((g) => g !== undefined) ?? "",
    );
}

/** The last text of the conversation as plain text, cut to the summary length. */
function lastText({ transcript }: Conversation): string {
  for (let i = transcript.length - 1; i >= 0; i--) {
    const item = transcript[i];
    if ((item?.kind === "assistant" || item?.kind === "user") && item.text.trim()) {
      const text = plainText(item.text).trim().replace(/\s+/g, " ");
      return text.length > SUMMARY_LENGTH ? `${text.slice(0, SUMMARY_LENGTH - 1)}…` : text;
    }
  }
  return "";
}

/** The summary status of a conversation whose last turn was stopped (the thumbnail words it). */
export const STOPPED_STATUS = { label: "Stopped", tone: "neutral" } as const;

export const assistantType: CardTypeDef<Conversation> = {
  type: ASSISTANT_TYPE,
  label: "Assistant",
  icon: { name: "sparkles" },
  defaultData: () => ({ messages: [], transcript: [] }),
  blobs: ({ messages }) => messageBlobs(messages),
  isValid: isAssistantData,
  copyData: ({ messages, transcript }) => ({
    messages,
    transcript: transcript.map((item) => {
      if (item.kind !== "tool" || item.auditId === undefined) return item;
      const { auditId: _auditId, ...row } = item;
      return row;
    }),
  }),
  acceptsChildren: false,
  suggestTitle: (ctx) => {
    const parent = ctx.ancestors.length > 1 ? ctx.ancestors.at(-1)?.title : undefined;
    return numberedTitle(ctx, ASSISTANT_TYPE, parent ? `${parent} assistant` : "Assistant");
  },
  summarize: (data) => {
    const asked = data.messages.filter((m) => m.role === "user").length;
    const text = lastText(data);
    const last = data.transcript.at(-1);
    return {
      ...(text ? { text } : {}),
      ...(last?.kind === "notice" && last.notice === "stopped" ? { status: STOPPED_STATUS } : {}),
      metrics: [{ label: "Questions", value: asked }],
    };
  },
  assistant: true,
  actions: {
    record: cardAction({
      title: "Save conversation",
      description:
        "Replaces the assistant card's conversation; the card's own save, not offered to the assistant.",
      inputSchema: {
        type: "object",
        properties: { messages: { type: "array" }, transcript: { type: "array" } },
        required: ["messages", "transcript"],
        additionalProperties: false,
      },
      annotations: IDEMPOTENT,
      exposedTo: ["ui"],
      audited: false,
      run: (_data: Conversation, args) => {
        const next: unknown = { messages: args.messages, transcript: args.transcript };
        if (!isConversation(next)) throw new Error("That is not a conversation");
        if (!withinLimit(next)) throw new Error("The conversation is over the size limit");
        return { data: next, result: null };
      },
    }),
  },
  views: assistantViews(DEFAULT_SHELL_STRINGS),
};
