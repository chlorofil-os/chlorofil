/** Page-lifetime drafts, context picker and recall in the shared assistant view (decisions 287–290). */
import type { FullContext } from "@/core";
import { buildContext, scopedCard, MAX_CONTEXT_BYTES } from "@/core/assistant/context";
import { MAX_CONVERSATION_BYTES } from "@/core/assistant/limits";
import {
  cardIds,
  userText,
  withinPartLimits,
  type UserPart,
  type UserContent,
} from "@/core/assistant/parts";
import type { AssistantBridge } from "@/core/assistant/provider";
import { isPlainObject } from "@/core/jsonSchema";
import { liveChildren, type CardNode } from "@/core/model";
import { searchTitles } from "@/core/search";
import { selectParent } from "@/core/selectors";
import { textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { fill, type ShellStrings } from "@/shell-common/strings";
import type { Conversation } from "./assistantData";

type Chip = Exclude<UserPart, { type: "text" }>;
export interface Draft {
  text: string;
  chips: Chip[];
  edit?: string;
  saved?: Draft;
}

export function composerButton(label: string, action: () => void) {
  const button = textButton(label, "ghost", {}, "min-h-7 px-2 py-1 text-xs");
  button.addEventListener("click", action);
  return button;
}

export function composer(
  input: HTMLTextAreaElement,
  bridge: AssistantBridge,
  ctx: () => FullContext<Conversation>,
  draft: Draft,
  s: ShellStrings,
  changed: () => void,
) {
  const { store } = bridge;
  const self = ctx().id;
  const options = bridge.source.options === false ? {} : (bridge.source.options ?? {});
  const scope = () => selectParent(store.getState().tree, self);
  const resolve = (id: string) =>
    scopedCard(store.getState(), { self, scope: scope()?.id ?? "" }, id);
  const panel = h("fieldset", { class: "relative flex min-w-0 shrink-0 flex-col text-xs" });
  const status = h("div", { role: "status", class: "text-xs text-muted-foreground" });
  const chips = h("div", { class: "flex flex-wrap gap-1" });
  const bar = h("div", { class: "flex flex-wrap items-center gap-1" });
  const choices = h("div", {
    id: input.id + "-cards",
    role: "listbox",
    "aria-label": s.assistantAddContext,
    class:
      "absolute inset-x-0 bottom-0 z-10 max-h-40 overflow-auto rounded-md border border-border bg-card p-1 shadow-lg",
  });
  const preview = h("div", {
    class: "max-h-32 overflow-auto whitespace-pre-line break-words px-2 py-1",
  });
  const details = h(
    "details",
    {},
    h("summary", { class: "cursor-pointer px-2 py-1" }, s.assistantContext),
    preview,
  );
  let historyIndex = -1;
  const cancel = composerButton(s.assistantCancelEdit, () => restore());
  const note = h("div", { class: "text-muted-foreground" }, s.assistantEditNote, cancel);
  let candidates: CardNode[] = [];
  let selected = 0;
  let start = -1;
  let inserted = false;
  const history = () =>
    ctx()
      .data.messages.flatMap((m) => (m.role === "user" ? [m.content] : []))
      .reverse();
  const value = (): UserContent =>
    draft.chips.length
      ? [
          ...(draft.text.trim() ? [{ type: "text" as const, text: draft.text.trim() }] : []),
          ...draft.chips,
        ]
      : draft.text.trim();
  const label = (p: Chip) => (p.type === "file" ? p.name : (resolve(p.cardId)?.title ?? p.cardId));
  const close = () => {
    if (
      inserted &&
      start >= 0 &&
      input.value.slice(start, start + 1) === "@" &&
      input.selectionStart === start + 1
    ) {
      input.setRangeText("", start, start + 1, "end");
      draft.text = input.value;
      changed();
    }
    inserted = false;
    choices.remove();
    candidates = [];
    start = -1;
    for (const attr of [
      "aria-controls",
      "aria-expanded",
      "aria-activedescendant",
      "aria-autocomplete",
    ])
      input.removeAttribute(attr);
  };
  const describe = () => {
    const root = scope();
    if (!root || !details.open) return;
    const state = store.getState();
    const pinned = cardIds(value());
    const context = buildContext(state, {
      self,
      scope: root.id,
      pinned,
      apps: [...(bridge.apps?.contexts(self) ?? []), ...(bridge.apps?.pending?.(self) ?? [])],
    });
    const stage = state.ui.focusId;
    const pins = context["pinned"];
    const kept = new Set(
      Array.isArray(pins) ? pins.flatMap((p: unknown) => (isPlainObject(p) ? [p["id"]] : [])) : [],
    );
    preview.textContent = [
      s.assistantScope + " · " + root.title,
      s.assistantStage + " · " + (resolve(stage)?.title ?? "—"),
      s.assistantChildren + " · " + String(liveChildren(root).filter((n) => n.id !== self).length),
      ...draft.chips.map(
        (p) =>
          label(p) + (p.type === "card" && !kept.has(p.cardId) ? " · " + s.assistantDropped : ""),
      ),
      String(new TextEncoder().encode(JSON.stringify(context)).length) +
        " / " +
        String(MAX_CONTEXT_BYTES) +
        " B",
    ].join("\n");
  };
  details.addEventListener("toggle", describe);
  const refresh = () => {
    note.hidden = !draft.edit;
    input.value = draft.text;
    chips.replaceChildren(
      ...draft.chips.map((p, i) => {
        const name = label(p);
        const btn = composerButton(name + " ×", () => {
          draft.chips.splice(i, 1);
          if (p.type === "file") bridge.releaseFiles?.([p.blob.id]);
          status.textContent = "";
          refresh();
          input.focus();
        });
        btn.classList.add("max-w-full", "truncate", "bg-muted");
        btn.setAttribute("aria-label", fill(s.assistantRemove, { name }));
        return btn;
      }),
    );
    describe();
    changed();
  };
  const add = (part: Chip) => {
    if (part.type === "card") {
      if (!resolve(part.cardId)) {
        status.textContent = s.assistantOutside;
        return false;
      }
      if (cardIds(value()).includes(part.cardId)) return true;
    }
    if (!withinPartLimits([...draft.chips, part], options)) {
      status.textContent = s.assistantLimit;
      return false;
    }
    draft.chips.push(part);
    status.textContent = "";
    refresh();
    return true;
  };
  const choose = (node: CardNode) => {
    const end = input.selectionStart;
    const at = start;
    inserted = false;
    close();
    if (!add({ type: "card", cardId: node.id })) return;
    if (at >= 0) {
      input.setRangeText("@" + node.title + " ", at, end, "end");
      draft.text = input.value;
      changed();
    }
    input.focus();
  };
  const show = () => {
    choices.replaceChildren();
    candidates.forEach((node, i) => {
      const button = composerButton(node.title, () => choose(node));
      button.id = choices.id + "-" + String(i);
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(i === selected));
      button.classList.add("w-full", "justify-start", "truncate");
      button.classList.toggle("bg-muted", i === selected);
      button.addEventListener("mousedown", (e) => e.preventDefault());
      choices.append(button);
    });
    if (!candidates.length) choices.textContent = s.assistantNoCards;
    panel.append(choices);
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", choices.id);
    input.setAttribute("aria-autocomplete", "list");
    const current = choices.children[selected];
    if (current) {
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  };
  const pick = (query: string, at: number) => {
    const root = scope();
    if (!root) return;
    start = at;
    selected = 0;
    candidates = (
      query
        ? searchTitles(root, query, store.getState().ui.recent, 12).map((m) => m.node)
        : [root, ...liveChildren(root)]
    )
      .filter((n) => !!resolve(n.id))
      .slice(0, 10);
    show();
  };
  const load = (content: UserContent) => {
    draft.text =
      typeof content === "string"
        ? content
        : content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ");
    draft.chips =
      typeof content === "string" ? [] : content.filter((p): p is Chip => p.type !== "text");
    close();
    refresh();
    input.focus();
  };
  const reset = () => {
    historyIndex = -1;
    if (draft.edit) {
      restore(true);
      return;
    }
    delete draft.saved;
    delete draft.edit;
    status.textContent = "";
    load("");
  };
  const restore = (sending = false) => {
    const saved = draft.saved;
    if (!saved) return;
    if (!sending)
      bridge.releaseFiles?.(draft.chips.flatMap((p) => (p.type === "file" ? [p.blob.id] : [])));
    draft.text = saved.text;
    draft.chips = saved.chips;
    delete draft.edit;
    historyIndex = -1;
    delete draft.saved;
    status.textContent = "";
    refresh();
  };
  const key = (event: KeyboardEvent) => {
    if (event.isComposing) return false;
    const k = event.key;
    if (choices.isConnected) {
      const current = candidates[selected];
      if (k === "Escape") close();
      else if (k === "Enter" && current) choose(current);
      else if ((k === "ArrowUp" || k === "ArrowDown") && candidates.length) {
        selected = (selected + (k === "ArrowUp" ? -1 : 1) + candidates.length) % candidates.length;
        show();
      } else {
        if (k === "Enter") close();
        return false;
      }
      return true;
    }
    if (k === "Escape" && draft.saved) {
      restore();
      return true;
    }
    if (
      draft.edit ||
      (k !== "ArrowUp" && k !== "ArrowDown") ||
      (historyIndex < 0 && (draft.text || draft.chips.length || k === "ArrowDown"))
    )
      return false;
    const list = history();
    if (!list.length) return false;
    draft.saved ??= { text: draft.text, chips: [...draft.chips] };
    historyIndex = Math.min(list.length - 1, historyIndex + (k === "ArrowUp" ? 1 : -1));
    const entry = list[historyIndex];
    if (entry === undefined) restore();
    else load(entry);
    return true;
  };
  const validate = () => {
    if (!withinPartLimits(draft.chips, options)) return s.assistantLimit;
    const caps = bridge.attachments?.();
    const files = draft.chips.filter((p) => p.type === "file");
    if (
      files.length &&
      (!caps ||
        files.length > caps.maxFiles ||
        files.some((p) => p.blob.size > caps.maxBytes || !caps.mimes.includes(p.blob.mime)))
    )
      return s.assistantUnsupported;
    if (cardIds(value()).some((id) => !resolve(id))) return s.assistantOutside;
    const content = value();
    if (
      new TextEncoder().encode(JSON.stringify([content, userText(content)])).length >
      MAX_CONVERSATION_BYTES - 256
    )
      return s.assistantTooLong;
    return "";
  };
  input.value = draft.text;
  input.addEventListener("input", () => {
    draft.text = input.value;
    status.textContent = "";
    const match = /(?:^|\s)@([^\s@]*)$/.exec(input.value.slice(0, input.selectionStart));
    if (match) pick(match[1] ?? "", input.selectionStart - (match[1]?.length ?? 0) - 1);
    else close();
    describe();
  });
  input.addEventListener("blur", close);
  bar.append(
    composerButton(s.assistantAddContext, () => {
      input.focus();
      const at = input.selectionStart;
      input.setRangeText("@", at, input.selectionEnd, "end");
      draft.text = input.value;
      inserted = true;
      pick("", at);
      changed();
    }),
    composerButton(s.assistantAddSelection, () => {
      const ids = store.getState().ui.selection ?? [];
      if (!ids.length) status.textContent = s.assistantEmptySelection;
      for (const cardId of ids) add({ type: "card", cardId });
      input.focus();
    }),
    details,
  );
  panel.append(status, note, chips, bar);
  const edit = (id: string, content: UserContent) => {
    if (draft.edit) return;
    draft.saved ??= { text: draft.text, chips: [...draft.chips] };
    draft.edit = id;
    load(content);
  };
  return {
    panel,
    edit,
    bar,
    refresh,
    close,
    add,
    key,
    value,
    validate,
    reset,
    status,
    describe,
    load,
    history,
    restore,
  };
}
