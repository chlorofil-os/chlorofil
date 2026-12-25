/**
 * The assistant card's full view (spec 08-assistant §1), framework-free DOM (decision 220), loaded
 * as a lazy chunk with the turn loop (assistant.ts `assistantViews`).
 */
import {
  type CardId,
  type CardNode,
  type CardView,
  type CardViewHandle,
  type FullContext,
  type IconRef,
  type JsonValue,
  selectInBin,
  selectNode,
  TIP_ATTR,
} from "@/core";
import {
  type AssistantSession,
  createAssistantSession,
  MAX_TOOL_CALLS,
  type SessionHost,
  type ToolRow,
  type TranscriptItem,
} from "@/core/assistant/loop";
import type {
  AssistantBridge,
  AssistantOptions,
  AssistantSource,
  ModelProvider,
} from "@/core/assistant/provider";
import { providerFor } from "@/core/browser/providers/http";
import { cn } from "@/lib/cn";
import {
  fieldTextarea,
  focusRing,
  iconButton,
  iconButtonPad,
  scrollArea,
} from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { DOCK_FOCUS_ATTR } from "@/shell-common/dockFocus";
import { h, iconElement, reconcile } from "@/shell-common/dom";
import { fill, refusalText, type ShellStrings } from "@/shell-common/strings";
import { type Conversation, isConversation } from "./assistantData";
import { voice } from "./assistantVoice";
import { attachments } from "./assistantAttachments";
import { messageBlobs } from "@/core/assistant/parts";
import { composer, composerButton, type Draft } from "./assistantComposer";
import { assistantText, cardLinkId } from "./assistantText";

/** The icons the view draws, as inline lucide SVG bodies (ISC licence). */
const ICONS = {
  send: {
    svg: '<path d="M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z"/><path d="M6 12h16"/>',
  },
  square: { svg: '<rect width="18" height="18" x="3" y="3" rx="2"/>' },
  wrench: {
    svg: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  },
} as const satisfies Record<string, IconRef>;

/** What a session reads from the mounted view: the provider and the wording of its dialogs. */
interface Live {
  provider: ModelProvider | null;
  strings: ShellStrings | null;
}

interface Holder {
  readonly draft: Draft;
  readonly session: AssistantSession;
  readonly live: Live;
}

/** The turn loop's tool-result cut from the mount's `assistant` option, when it sets one. */
function maxResultChars(options: AssistantOptions | undefined): { maxResultChars?: number } {
  const max = options ? options.maxToolResultChars : undefined;
  return typeof max === "number" && max > 0 ? { maxResultChars: max } : {};
}

/**
 * One session per assistant card for the page (spec 08-assistant §1), kept per bridge: a turn goes
 * on while the card's view is unmounted (zoomed away, undocked), and its result is saved to the
 * card. A holder is disposed and dropped once its card is gone from the workspace (deleted for
 * good, replaced by an import); the bridge's map goes with its last holder.
 */
const sessions = new WeakMap<AssistantBridge, Map<CardId, Holder>>();

/** The resolved mount option per source: `GET /capabilities` at most once a page. */
const providers = new WeakMap<AssistantSource, Promise<ModelProvider | null>>();

function holderFor(bridge: AssistantBridge, cardId: CardId): Holder {
  let byCard = sessions.get(bridge);
  if (!byCard) {
    byCard = new Map();
    sessions.set(bridge, byCard);
  }
  const existing = byCard.get(cardId);
  if (existing) return existing;
  const { registry, store } = bridge;
  const live: Live = { provider: null, strings: null };
  const host: SessionHost = {
    registry,
    store,
    cardId,
    provider: () => live.provider,
    read: () => {
      const node = selectNode(store.getState().tree, cardId);
      return node && isConversation(node.data) ? node.data : undefined;
    },
    write: async ({ messages, transcript }) => {
      const previous = host.read();
      const result = await registry.callTool(
        "card.assistant.record",
        { cardId, messages, transcript } as unknown as JsonValue,
        "ui",
      );
      if (!result.isError && previous)
        bridge.releaseFiles?.(messageBlobs(previous.messages).map((b) => b.id));
      return !result.isError;
    },
    setScope: (root) => bridge.scope.set(root),
    confirmBulk: (row, args, remaining) =>
      registry.confirm({
        tool: row.tool,
        title: fill(live.strings?.assistantBulk ?? "{n} more changes", { n: remaining }),
        caller: "assistant",
        args,
        ...(row.target ? { card: row.target } : {}),
      }),
    cancelConfirm: () => bridge.cancelConfirm.get()(),
    ...(bridge.apps ? { apps: bridge.apps } : {}),
    ...maxResultChars(bridge.source.options),
    ...(bridge.source.options ? { limits: bridge.source.options } : {}),
  };
  const holder: Holder = {
    draft: { text: "", chips: [] },
    session: createAssistantSession(host),
    live,
  };
  byCard.set(cardId, holder);
  const cards = byCard;
  const off = store.subscribe((state) => {
    if (selectNode(state.tree, cardId)) return;
    off();
    bridge.releaseFiles?.(
      holder.draft.chips.flatMap((p) => (p.type === "file" ? [p.blob.id] : [])),
    );
    holder.session.dispose();
    cards.delete(cardId);
    if (cards.size === 0) sessions.delete(bridge);
  });
  return holder;
}

/** The resolved provider of the mount option of `source`, looked up once a page. */
function providerOf(source: AssistantSource): Promise<ModelProvider | null> {
  let found = providers.get(source);
  if (!found) {
    found = providerFor(source.options);
    providers.set(source, found);
  }
  return found;
}

/** Ends of sentences, for the live region's sentence-sized chunks. */
const SENTENCE_END = /[.!?\n][^.!?\n]*$/;

/** The status words of a tool row; a row left running by an earlier page reads as stopped. */
function statusText(strings: ShellStrings, row: ToolRow, running: boolean): string {
  if (row.undone) return strings.assistantUndone;
  switch (row.status) {
    case "running":
      return running ? strings.assistantCallRunning : strings.assistantStopped;
    case "done":
      return strings.assistantCallDone;
    case "declined":
      return strings.assistantCallDeclined;
    case "outsideScope":
      return strings.assistantCallOutside;
    case "failed":
      return row.refusal ? refusalText(strings, row.refusal) : strings.assistantCallFailed;
  }
}

/** The words of a turn notice. */
function noticeText(strings: ShellStrings, item: Extract<TranscriptItem, { kind: "notice" }>) {
  switch (item.notice) {
    case "budget":
      return fill(strings.assistantBudget, { n: MAX_TOOL_CALLS });
    case "error":
      return fill(strings.assistantError, { message: item.message ?? "" });
    case "stopped":
      return strings.assistantStopped;
    case "length":
      return strings.assistantLength;
    case "busy":
      return strings.assistantBusy;
    case "unavailable":
      return strings.assistantUnavailable;
    case "declined":
      return strings.assistantDeclinedTurn;
  }
}

/** Composer heights, in text rows: it grows with its content up to the maximum, then scrolls. */
const MIN_ROWS = 2;
const MAX_ROWS = 8;

let ids = 0;

/** A fresh element id for the composer's label and hint. */
function freshId(name: string): string {
  ids += 1;
  return `chlorofil-assistant-${name}-${ids}`;
}

/** What a transcript entry is drawn from: the item and, for a tool row, what its row shows. */
interface EntryInput {
  readonly item: TranscriptItem;
  readonly session: AssistantSession;
  readonly strings: ShellStrings;
  readonly running: boolean;
  readonly tree: CardNode;
  readonly onOpenLink: (url: string) => void;
  readonly onOpenCard: (id: CardId) => void;
}

/**
 * A tool row's target title now (the recorded one once the card is gone), whether the target can
 * be opened (live, not in a bin) and whether the row offers Undo.
 */
function toolView(
  input: EntryInput,
  item: ToolRow,
): { target: string; openable: boolean; undoable: boolean } {
  const node = item.target ? selectNode(input.tree, item.target.id) : undefined;
  const target = item.target ? (node?.title ?? item.target.title) : "";
  const openable = !!node && !selectInBin(input.tree, node.id);
  const undoable =
    !input.running && item.status === "done" && item.mutating && input.session.canUndo(item);
  return { target, openable, undoable };
}

/**
 * A transcript entry. A user message is a primary-coloured bubble at the end of the line, the
 * assistant's text plain on the card. A tool row names its target by the card's title now, a
 * button that opens the card while it is live and out of the bin; its Undo is hidden while a turn runs, whose next save would overwrite the row's "Undone". The
 * answer to the bulk confirmation reads as a notice.
 */
function entry(input: EntryInput): HTMLLIElement {
  const { item, strings } = input;
  switch (item.kind) {
    case "user":
      return h(
        "li",
        {
          "data-assistant-item": "user",
          class:
            "ml-8 self-end rounded-lg rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground",
        },
        h("span", { class: "sr-only" }, `${strings.assistantYou}: `),
        assistantText(item.text, input.onOpenLink),
      );
    case "assistant":
      return h(
        "li",
        { "data-assistant-item": "assistant", class: "px-1 text-sm" },
        assistantText(item.text, input.onOpenLink),
      );
    case "notice":
      return h(
        "li",
        {
          "data-assistant-item": "notice",
          "data-notice": item.notice,
          class: cn(
            "px-1 text-xs",
            item.notice === "error" ? "text-destructive" : "text-muted-foreground",
          ),
        },
        noticeText(strings, item),
      );
    case "bulk":
      return h(
        "li",
        {
          "data-assistant-item": "bulk",
          "data-approved": String(item.approved),
          class: "px-1 text-xs text-muted-foreground",
        },
        fill(item.approved ? strings.assistantBulkApproved : strings.assistantBulkDeclined, {
          n: item.changes,
        }),
      );
    case "tool": {
      const { target, openable, undoable } = toolView(input, item);
      let undo: HTMLButtonElement | null = null;
      if (undoable) {
        undo = h(
          "button",
          {
            type: "button",
            "data-assistant-undo": "",
            class: cn("shrink-0 rounded-sm text-primary hover:underline", focusRing),
          },
          strings.assistantUndo,
        );
        undo.addEventListener("click", () => void input.session.undo(item));
      }
      let title: HTMLElement | null = null;
      if (target && openable && item.target) {
        const id = item.target.id;
        title = h(
          "button",
          {
            type: "button",
            "data-assistant-open": id,
            class: cn("rounded-sm text-left hover:text-foreground hover:underline", focusRing),
          },
          target,
        );
        title.addEventListener("click", () => input.onOpenCard(id));
      } else if (target) {
        title = h("span", {}, target);
      }
      return h(
        "li",
        {
          "data-assistant-item": "tool",
          "data-tool": item.tool,
          "data-status": item.status,
          "data-target": item.target?.id,
          class:
            "flex items-start gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-xs",
        },
        iconElement(ICONS.wrench, undefined, 14, "mt-0.5 shrink-0 text-muted-foreground"),
        h(
          "span",
          { class: "min-w-0 flex-1 break-words" },
          h("span", { class: "font-medium text-foreground" }, item.title),
          title ? h("span", { class: "text-muted-foreground" }, " · ", title) : null,
          h(
            "span",
            { class: "block text-muted-foreground" },
            statusText(strings, item, input.running),
          ),
        ),
        undo,
      );
    }
  }
}

/** Whether two entry signatures are the same, element by element. */
const sameSignature = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * The conversation of an assistant card whose `ctx` has the shell's channel: the conversation
 * (messages, tool-call rows with Undo, turn notices), the input, and Send or Stop. It works on the
 * card's parent subtree; the conversation is the card's data, shown ahead of the save while a turn
 * runs. The provider comes from the mount option (`providerFor`), or the dev stub while one is
 * set; tool calls run through the registry (core/assistant/loop.ts), the bulk confirmation and
 * link opening through `registry.confirm`. Read-only (viewer role, a card in trash) or without a
 * provider, the input is disabled, Send with it; without a provider a line above it says why.
 * While a turn runs: "Thinking… {n}s" whenever no text is streaming, a labelled Stop (Escape in
 * the input too), and Enter keeps the draft. The input grows to 8 rows and keeps focus after Send
 * and Stop. The transcript keeps to its bottom as items, the Thinking row or the line above the
 * input come and go. The session's values are drawn once per animation frame (the latest wins),
 * tool rows again after every audited tool call and workspace change. Streamed text is announced
 * politely in sentence-sized chunks, the rest once the turn is over.
 */
function conversationView(
  container: HTMLElement,
  first: FullContext<Conversation>,
  bridge: AssistantBridge,
  strings: ShellStrings,
): CardViewHandle<FullContext<Conversation>> {
  let ctx = first;
  const { session, live, draft } = holderFor(bridge, ctx.id);
  let chosen: ModelProvider | null | undefined;
  let override = bridge.source.override?.get() ?? null;
  const provider = () => override ?? chosen;

  const inputId = freshId("input");
  const hintId = freshId("hint");
  const list = h("ol", {
    class: cn("relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto", scrollArea),
  });
  const said = h("div", { "aria-live": "polite", class: "sr-only" });
  const hint = h("p", {
    id: hintId,
    role: "status",
    "data-assistant-hint": "unavailable",
    class: "shrink-0 px-1 text-xs text-muted-foreground",
  });
  const input = h("textarea", {
    id: inputId,
    [DOCK_FOCUS_ATTR]: "",
    placeholder: strings.assistantInput,
    class: cn(fieldTextarea, "min-h-[2.5rem] flex-1 resize-none leading-5"),
  });
  const stopButton = textButton(
    strings.assistantStop,
    "secondary",
    {},
    "flex shrink-0 items-center gap-1.5 px-2.5 py-1.5",
  );
  stopButton.prepend(iconElement(ICONS.square, undefined, 14));
  const send = h(
    "button",
    {
      type: "submit",
      [TIP_ATTR]: strings.assistantSend,
      "aria-label": strings.assistantSend,
      class: cn(iconButton, iconButtonPad.sm),
    },
    iconElement(ICONS.send, undefined, 16),
  );
  const sendBox = h("fieldset", { class: "flex shrink-0" }, send);
  const form = h(
    "form",
    { class: "flex shrink-0 items-end gap-2 rounded-md border border-border bg-card p-2" },
    h("label", { for: inputId, class: "sr-only" }, strings.assistantInput),
    input,
    sendBox,
  );
  const root = h(
    "div",
    { "data-chlorofil-assistant": "", class: "relative flex min-h-0 flex-1 flex-col gap-3" },
    list,
    said,
    form,
  );

  const rows = new Map<string, HTMLLIElement>();
  const signatures = new Map<string, readonly unknown[]>();
  const announced = new Map<string, number>();
  let thinkingRow: HTMLLIElement | undefined;
  let seconds = 0;
  let timer = 0;
  let frame = 0;
  let disposed = false;
  let last: { items: unknown; thinking: boolean; hint: string } | undefined;

  const state = () => {
    const tree = bridge.store.getState().tree;
    const running = session.running.get();
    const locked = !provider() || ctx.readOnly || !!selectInBin(tree, ctx.id);
    return { tree, running, locked };
  };

  const fit = () => {
    input.rows = MIN_ROWS;
    const line = parseFloat(getComputedStyle(input).lineHeight) || 20;
    const extra = Math.ceil((input.scrollHeight - input.clientHeight) / line);
    input.rows = Math.min(MAX_ROWS, MIN_ROWS + Math.max(0, extra));
  };

  const thinkingText = () => fill(strings.assistantThinking, { n: seconds });

  const setTimer = (on: boolean) => {
    if (on === (timer !== 0)) return;
    seconds = 0;
    if (!on) {
      clearInterval(timer);
      timer = 0;
      return;
    }
    const begin = Date.now();
    timer = window.setInterval(() => {
      seconds = Math.floor((Date.now() - begin) / 1000);
      if (thinkingRow) thinkingRow.textContent = thinkingText();
    }, 1000);
  };

  const openCard = (cardId: CardId) => {
    void bridge.registry.callTool("workspace.nav.focus", { cardId }, "ui");
  };

  const openLink = (url: string) => {
    const cardId = cardLinkId(url);
    if (cardId !== undefined) {
      const tree = bridge.store.getState().tree;
      if (selectNode(tree, cardId) && !selectInBin(tree, cardId)) openCard(cardId);
      return;
    }
    if (!/^(https?:|mailto:)/i.test(url)) return;
    void bridge.registry
      .confirm({
        tool: "ui/open-link",
        title: strings.assistantOpenLink,
        caller: "assistant",
        card: { id: ctx.id, number: ctx.meta.number, title: ctx.meta.title },
        args: { url },
      })
      .then((ok) => {
        if (ok) window.open(url, "_blank", "noopener,noreferrer");
      });
  };

  const announce = (items: readonly TranscriptItem[], running: boolean) => {
    const item = [...items].reverse().find((each) => each.kind === "assistant");
    if (item?.kind !== "assistant") return;
    const from = announced.get(item.id) ?? 0;
    const tail = SENTENCE_END.exec(item.text);
    const to = running && tail ? tail.index + 1 : running ? from : item.text.length;
    if (to <= from) return;
    announced.set(item.id, to);
    said.textContent = item.text.slice(from, to).trim();
  };

  const editor = composer(
    input,
    bridge,
    () => ctx,
    draft,
    strings,
    () => {
      fit();
      schedule();
    },
  );
  form.before(editor.panel);
  const files = attachments(
    root,
    editor,
    draft,
    bridge,
    () => ctx,
    strings,
    () => schedule(),
  );
  const mic = voice(input, editor, bridge, strings, files.upload, () => schedule());
  const hasContent = () =>
    !mic.busy() && !files.busy() && !!(input.value.trim() || draft.chips.length);
  const render = () => {
    const current = provider();
    live.provider = current ?? null;
    live.strings = strings;
    const { tree, running, locked } = state();
    const streaming = session.streaming.get();
    const items = session.live.get() ?? ctx.data.transcript;
    const thinking = running && !streaming;
    const hintText = current === null ? strings.assistantUnavailable : "";
    setTimer(running);

    const wanted: { key: string; signature: readonly unknown[]; make: () => HTMLLIElement }[] = [];
    if (items.length === 0 && current !== null) {
      wanted.push({
        key: "empty",
        signature: [current === undefined],
        make: () =>
          h(
            "li",
            { class: "px-1 text-sm text-muted-foreground" },
            current === undefined ? strings.assistantLoading : strings.assistantEmpty,
          ),
      });
    } else {
      const users = ctx.data.messages.filter((m) => m.role === "user");
      const lastUser = items.map((t) => t.kind).lastIndexOf("user");
      const end = items.at(-1);
      let index = 0;
      for (const [at, item] of items.entries()) {
        const next = items[at + 1];
        const unsent =
          next?.kind === "notice" && (next.notice === "busy" || next.notice === "unavailable");
        const content = item.kind === "user" && !unsent ? users[index++]?.content : undefined;
        const editable =
          at === lastUser &&
          content !== undefined &&
          !running &&
          !locked &&
          !draft.edit &&
          !mic.busy() &&
          !files.busy();
        const retry = editable && end?.kind === "notice" && end.notice === "error";
        const source: EntryInput = {
          item:
            item.kind === "user" && content && typeof content !== "string"
              ? {
                  ...item,
                  text: content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" "),
                }
              : item,
          session,
          strings,
          running,
          tree,
          onOpenLink: openLink,
          onOpenCard: openCard,
        };
        const view = item.kind === "tool" ? toolView(source, item) : undefined;
        wanted.push({
          key: `item:${item.id}`,
          signature: view
            ? [item, running, view.target, view.openable, view.undoable]
            : [item, content, editable, retry],
          make: () => {
            const row = entry(source);
            if (content && typeof content !== "string") {
              for (const part of content) {
                if (part.type === "file") row.append(files.preview(part));
                if (part.type === "card") {
                  const id = part.cardId;
                  const chip = composerButton(selectNode(tree, id)?.title ?? id, () =>
                    openCard(id),
                  );
                  chip.disabled = !selectNode(tree, id) || !!selectInBin(tree, id);
                  row.append(chip);
                }
              }
            }
            if (editable) {
              const actions = h(
                "div",
                { class: "flex gap-1" },
                composerButton(strings.assistantEdit, () => editor.edit(item.id, content)),
              );
              if (retry)
                actions.append(
                  composerButton(strings.assistantRetry, () => {
                    editor.edit(item.id, content);
                    submit();
                  }),
                );
              row.append(actions);
            }
            return row;
          },
        });
      }
    }
    if (thinking) {
      wanted.push({
        key: "thinking",
        signature: [],
        make: () =>
          h(
            "li",
            { "data-assistant-thinking": "", class: "px-1 text-sm italic text-muted-foreground" },
            thinkingText(),
          ),
      });
    }
    const makers = new Map(wanted.map((w) => [w.key, w.make] as const));
    for (const { key, signature } of wanted) {
      const before = signatures.get(key);
      if (before && !sameSignature(before, signature)) {
        rows.get(key)?.remove();
        rows.delete(key);
      }
      signatures.set(key, signature);
    }
    reconcile(
      list,
      wanted.map((w) => w.key),
      rows,
      (key) => (makers.get(key) ?? (() => h("li")))(),
    );
    for (const key of signatures.keys()) if (!makers.has(key)) signatures.delete(key);
    thinkingRow = rows.get("thinking");
    if (thinkingRow) thinkingRow.textContent = thinkingText();

    announce(items, running);

    hint.textContent = hintText;
    if (hintText && !hint.isConnected) form.before(hint);
    else if (!hintText) hint.remove();

    files.update();
    mic.update();
    files.release(new Set(messageBlobs(ctx.data.messages).map((b) => b.id)));
    editor.panel.disabled = locked;
    editor.describe();
    input.disabled = locked;
    if (hintText) input.setAttribute("aria-describedby", hintId);
    else input.removeAttribute("aria-describedby");

    if (running) {
      if (!stopButton.isConnected) sendBox.replaceWith(stopButton);
    } else {
      if (!sendBox.isConnected) stopButton.replaceWith(sendBox);
      sendBox.disabled = locked;
      if (locked || !hasContent()) send.setAttribute("aria-disabled", "true");
      else send.removeAttribute("aria-disabled");
    }

    if (last?.items !== items || last.thinking !== thinking || last.hint !== hintText) {
      list.scrollTop = list.scrollHeight;
    }
    last = { items, thinking, hint: hintText };
  };

  const schedule = () => {
    if (frame || disposed) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!disposed) render();
    });
  };

  const submit = () => {
    const { running, locked } = state();
    if (locked || running || !hasContent()) return;
    const problem = editor.validate();
    if (problem) {
      editor.status.textContent = problem;
      return;
    }
    const replace = draft.edit;
    if (
      replace &&
      [...ctx.data.transcript].reverse().find((t) => t.kind === "user")?.id !== replace
    ) {
      editor.restore();
      return;
    }
    const text = editor.value();
    editor.reset();
    fit();
    input.focus();
    void session.send(text, replace).finally(() => {
      if (typeof text !== "string")
        bridge.releaseFiles?.(text.flatMap((p) => (p.type === "file" ? [p.blob.id] : [])));
    });
    render();
  };

  const stop = () => {
    session.stop();
    input.focus();
  };

  input.addEventListener("input", () => {
    fit();
    if (hasContent() && !state().locked) send.removeAttribute("aria-disabled");
    else send.setAttribute("aria-disabled", "true");
  });
  input.addEventListener("keydown", (event) => {
    if (editor.key(event)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      submit();
    } else if (event.key === "Escape" && session.running.get()) {
      event.preventDefault();
      event.stopPropagation();
      stop();
    }
  });
  stopButton.addEventListener("click", stop);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    submit();
  });

  const offs = [
    session.running.subscribe(schedule),
    session.streaming.subscribe(schedule),
    session.live.subscribe(schedule),
    session.undoRevision.subscribe(schedule),
    bridge.store.subscribe(schedule),
    bridge.source.override?.subscribe((next) => {
      override = next;
      live.provider = provider() ?? null;
      schedule();
    }) ?? (() => undefined),
  ];
  void providerOf(bridge.source).then((found) => {
    if (disposed) return;
    chosen = found;
    live.provider = provider() ?? null;
    schedule();
  });

  editor.refresh();
  render();
  container.append(root);
  fit();
  list.scrollTop = list.scrollHeight;
  return {
    update(next) {
      ctx = next;
      render();
    },
    unmount() {
      disposed = true;
      files.dispose();
      mic.dispose();
      cancelAnimationFrame(frame);
      setTimer(false);
      for (const off of offs) off();
      root.remove();
    },
  };
}

/** The view while the shell gives the card no assistant channel. */
function unavailableView(
  container: HTMLElement,
  strings: ShellStrings,
): CardViewHandle<FullContext<Conversation>> {
  const p = h("p", { class: "text-sm text-muted-foreground" }, strings.assistantUnavailable);
  container.append(p);
  return { update: () => undefined, unmount: () => p.remove() };
}

/**
 * The assistant card's full view worded by `strings`: the conversation (`conversationView`), or a
 * line saying the assistant is unavailable while `ctx.assistant` is absent; drawn again when that
 * channel changes.
 */
export function assistantFull(strings: ShellStrings): CardView<FullContext<Conversation>> {
  const open = (container: HTMLElement, ctx: FullContext<Conversation>) =>
    ctx.assistant
      ? conversationView(container, ctx, ctx.assistant, strings)
      : unavailableView(container, strings);
  return {
    mount(container, first) {
      let bridge = first.assistant;
      let shown = open(container, first);
      return {
        update(next) {
          if (next.assistant === bridge) {
            shown.update(next);
            return;
          }
          bridge = next.assistant;
          shown.unmount();
          shown = open(container, next);
        },
        unmount: () => shown.unmount(),
      };
    },
  };
}
