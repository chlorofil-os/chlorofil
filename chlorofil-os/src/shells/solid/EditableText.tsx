/**
 * A card title that can be renamed in place (spec 05-shell §4.3), as the React shell's
 * `EditableText`: a button showing the title (`hint` its tooltip) that turns into an input on a
 * click or `startEditing` (handed to `ref`, the target of `ui.card.beginRename`). Enter or blur
 * commits the trimmed draft through `onChange` (blur in a microtask: a re-render inside a store
 * listener that removes the input blurs it), an unchanged one too; a whitespace-only draft reverts
 * (DS §2.2); until something is typed the input follows `value`, a typed draft stays when it
 * changes; the draft is capped at `maxLength` after trimming. Enter and Escape are consumed (the
 * shell must not also zoom out, spec 05-shell §2.4). Focus then returns where the edit started
 * (`returnTarget`), else to the title. Not editable: plain text.
 *
 * @jsxImportSource solid-js
 */
import { createSignal, type JSX, Match, Switch } from "solid-js";
import { capTitleDraft, MAX_TITLE_LENGTH } from "@/core";
import { cn } from "@/lib/cn";
import { activeFocusTarget, type FocusTarget } from "@/lib/dom";
import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import { watch } from "./reactive";

/** What an editable title offers its owner: the rename in place. */
export interface TitleRef {
  /** Starts the rename in place (`ui.card.beginRename`); false when the title is not editable. */
  readonly startEditing: () => boolean;
}

const CARD = "[data-chlorofil-card]";
const BASE = "block w-full truncate text-left text-sm";

/**
 * Where focus goes back after a rename that started on `from`: `from` inside the title's own card,
 * or a visible control outside every card (a docked panel's row) other than the stage heading;
 * else null (the title). A closing overlay panel leaves focus on the stage heading or on another
 * card's title, neither where the rename started.
 */
function returnTarget(
  from: FocusTarget | null,
  title: HTMLElement | undefined,
): FocusTarget | null {
  if (!from) return null;
  if (title?.closest(CARD)?.contains(from)) return from;
  const outside = !from.closest(CARD) && from.id !== STAGE_HEADING_ID;
  return outside && from.checkVisibility() ? from : null;
}

export function EditableText(props: {
  value: string;
  editable?: boolean | undefined;
  textClass?: string | undefined;
  textId?: string | undefined;
  maxLength?: number | undefined;
  label?: string | undefined;
  hint?: string | undefined;
  onChange?: ((title: string) => void) | undefined;
  ref?: ((title: TitleRef) => void) | undefined;
}): JSX.Element {
  const editable = () => props.editable ?? true;
  const [editing, setEditing] = createSignal(false);
  const [draft, setDraft] = createSignal<string | null>(null);
  let input: HTMLInputElement | undefined;
  let display: HTMLButtonElement | undefined;
  let returnTo: FocusTarget | null = null;
  let restore = false;

  watch(
    () => editing(),
    (now) => {
      if (now) {
        input?.focus();
        input?.select();
        return;
      }
      if (!restore) return;
      restore = false;
      const target = returnTo;
      returnTo = null;
      (target?.isConnected ? target : display)?.focus();
    },
  );

  const begin = (from: FocusTarget | null) => {
    returnTo = from;
    setDraft(null);
    setEditing(true);
  };
  const commit = () => {
    if (!editing()) return;
    const next = (draft() ?? props.value).trim();
    setDraft(null);
    setEditing(false);
    if (next) props.onChange?.(next);
  };
  const onBlur = () => {
    queueMicrotask(() => {
      commit();
    });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
    event.preventDefault();
    event.stopPropagation();
    restore = true;
    if (event.key === "Enter") commit();
    else {
      setDraft(null);
      setEditing(false);
    }
  };
  const onInput = (event: Event) => {
    if (event.target instanceof HTMLInputElement) {
      const next = capTitleDraft(event.target.value, props.maxLength ?? MAX_TITLE_LENGTH);
      setDraft(next);
      if (event.target.value !== next) event.target.value = next;
    }
  };
  props.ref?.({
    startEditing: () => {
      if (!editable()) return false;
      begin(returnTarget(activeFocusTarget(), display));
      return true;
    },
  });

  return (
    <Switch>
      <Match when={!editable()}>
        <span id={props.textId} class={cn(BASE, "text-foreground", props.textClass)}>
          {props.value}
        </span>
      </Match>
      <Match when={editing()}>
        <input
          id={props.textId}
          ref={input}
          aria-label={props.label ?? "Card title"}
          value={draft() ?? props.value}
          class={cn(BASE, "bg-transparent text-foreground outline-none", props.textClass)}
          on:input={onInput}
          on:blur={onBlur}
          on:keydown={onKeyDown}
        />
      </Match>
      <Match when={true}>
        <button
          id={props.textId}
          ref={display}
          type="button"
          title={props.hint ?? "Click to rename"}
          class={cn(BASE, "text-foreground transition-colors hover:text-primary", props.textClass)}
          on:click={(event) => {
            event.stopPropagation();
            begin(null);
          }}
        >
          {props.value}
        </button>
      </Match>
    </Switch>
  );
}
