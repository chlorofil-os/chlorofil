/**
 * The editable card title of the Web Components shell (spec 05-shell §4.3), as the React shell's
 * `EditableText`: a button showing the title (click to rename), an input while editing. Enter
 * commits, Escape cancels; both are consumed (`preventDefault`), so the shell's key controller
 * does not also zoom out (spec 05-shell §2.4); blur commits, in a microtask: a re-render inside a
 * store listener that removes the input blurs it, and a tool call from there is refused
 * (`ReentrantCall`). After Enter or Escape focus returns where the rename started
 * (`returnTarget`), else to the title. The draft is held to 200 characters after trimming
 * (`capTitleDraft`).
 */
import { capTitleDraft } from "@/core";
import { cn } from "@/lib/cn";
import { deepActiveElement } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";

const BASE = "block w-full truncate text-left text-sm";

export interface EditableTitleOptions {
  /** On the displayed text, so `aria-labelledby` can point at the title. */
  readonly id?: string;
  readonly className?: string;
  /** The input's accessible name. */
  readonly label: string;
  /** The displayed text's tooltip. */
  readonly hint: string;
  /**
   * A committed title, an unchanged one too (a commit is the user's choice, spec 05-shell §4.3); a
   * whitespace-only draft reverts without one (DS §2.2).
   */
  readonly onChange: (title: string) => void;
}

/**
 * Where a card binds the titles it shows as the targets of `ui.card.beginRename` (spec 05-shell
 * §4.3): the workspace's card actions (shell-common/cardActionsController.ts `bindTitle`); `bind`
 * returns the unbind.
 */
export interface TitleTargets {
  readonly bind: (id: string, title: EditableTitle) => () => void;
}

/** The targets of a card without a workspace shell: nothing to bind to. */
export const NO_TITLE_TARGETS: TitleTargets = { bind: () => () => undefined };

/** The card frames `el` is drawn in, the nearest first, through slots and shadow roots. */
function cardsAround(el: Element): Element[] {
  const cards: Element[] = [];
  let at: Element | null = el;
  while (at) {
    if (at.matches("[data-chlorofil-card]")) cards.push(at);
    const root: Node = at.getRootNode();
    at = at.assignedSlot ?? at.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
  }
  return cards;
}

/**
 * Where focus goes back after a rename that started on `from`, as in every shell: `from` inside the
 * title's own card, or a visible control outside every card (a docked panel's row); else null (the
 * title).
 */
function returnTarget(from: HTMLElement | null, title: Element): HTMLElement | null {
  if (!from || from === document.body) return null;
  const cards = cardsAround(from);
  const [own] = cardsAround(title);
  if (own && cards.includes(own)) return from;
  return cards.length === 0 && from.checkVisibility() ? from : null;
}

export class EditableTitle {
  /** Holds the button, text or input. */
  readonly element: HTMLSpanElement;
  #value = "";
  #editable = false;
  #input: HTMLInputElement | null = null;
  #display: HTMLElement | null = null;
  #displayEditable = false;
  #returnTo: HTMLElement | null = null;

  constructor(private readonly options: EditableTitleOptions) {
    this.element = h("span", { class: "block min-w-0" });
  }

  get editing(): boolean {
    return this.#input !== null;
  }

  /**
   * Shows `value`. While editing, a new title (a rename from elsewhere) replaces the draft, so
   * leaving the field keeps the new title, not a stale draft (web-components-parity-b V7).
   */
  set(value: string, editable: boolean): void {
    const changed = value !== this.#value;
    this.#value = value;
    this.#editable = editable;
    if (!this.#input) this.#show(false);
    else if (changed) this.#input.value = value;
  }

  /** Enters edit mode with the whole title selected; false when the title is not editable. */
  startEditing(): boolean {
    if (!this.#editable) return false;
    if (this.#input) {
      this.#input.focus();
      return true;
    }
    this.#begin(returnTarget(deepActiveElement(), this.element));
    return true;
  }

  #begin(returnTo: HTMLElement | null): void {
    this.#returnTo = returnTo;
    const { id, className, label } = this.options;
    const input = h("input", {
      id,
      "aria-label": label,
      class: cn(BASE, "bg-transparent text-foreground outline-none", className),
    });
    input.value = this.#value;
    input.addEventListener("input", () => {
      const capped = capTitleDraft(input.value);
      if (capped !== input.value) input.value = capped;
    });
    input.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") {
        event.preventDefault();
        this.#finish(true, true);
      } else if (event.key === "Escape") {
        event.preventDefault();
        this.#finish(false, true);
      }
    });
    input.addEventListener("blur", () => queueMicrotask(() => this.#finish(true, false)));
    input.addEventListener("click", (event) => event.stopPropagation());
    this.#input = input;
    this.element.replaceChildren(input);
    input.focus();
    input.select();
  }

  #finish(commit: boolean, refocus: boolean): void {
    const input = this.#input;
    if (!input) return;
    this.#input = null;
    const next = input.value.trim();
    this.#show(refocus);
    if (commit && next) this.options.onChange(next);
  }

  #show(focus: boolean): void {
    if (!this.#display || this.#displayEditable !== this.#editable) {
      this.#display = this.#makeDisplay();
      this.#displayEditable = this.#editable;
    }
    const display = this.#display;
    display.textContent = this.#value;
    if (this.element.firstChild !== display) this.element.replaceChildren(display);
    if (focus) (this.#returnTo?.isConnected ? this.#returnTo : display).focus();
  }

  #makeDisplay(): HTMLElement {
    const { id, className, hint } = this.options;
    if (!this.#editable) return h("span", { id, class: cn(BASE, "text-foreground", className) });
    const button = h("button", {
      type: "button",
      id,
      title: hint,
      class: cn(BASE, "text-foreground transition-colors hover:text-primary", className),
    });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.#begin(null);
    });
    return button;
  }
}
