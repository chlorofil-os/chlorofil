/**
 * The quick switcher and command palette of the Web Components shell (spec 05-shell §2.7, §7), in
 * vanilla DOM on shell-common/switcher.ts, the rules the React shell's `QuickSwitcher` runs: a
 * native modal `<dialog>` top-anchored at 12vh with a combobox and a listbox (WAI-ARIA APG
 * combobox with listbox popup). Empty query: Recent, then Pinned. A query: `workspace.search`
 * with content (title matches, then "In content" with snippets), then commands; a leading `>`
 * lists commands only, the focused card's Watch commands among them (shell-common/watches.ts).
 * Enter opens the active card or runs the command, after a form for its remaining required
 * arguments. Escape closes and returns focus to what had it (the stage H1 if that is gone). Keys
 * inside stop at the dialog, so the shell's key controller never acts behind it. The state and the
 * rules are the switcher controller's (shell-common/switcherController.ts); this draws its
 * snapshot and forwards the input, key, pointer and click events.
 */
import { type CardNode, selectSummary, type WorkspaceStore } from "@/core";
import { cn } from "@/lib/cn";
import {
  fieldCheckbox,
  fieldInput,
  fieldSelect,
  menuGroupLabel,
  scrollArea,
  summaryBadge,
  summaryBadgeTone,
  switcherPanel,
  dialogBackdrop,
} from "@/shell-common/classes";
import { captureExit, finishExits } from "@/shell-common/overlays";
import { typeIconRef } from "@/shell-common/icons";
import { badgeOf } from "@/shell-common/typeEntries";
import { jumpLabel, type ShellStrings } from "@/shell-common/strings";
import {
  cardOptionName,
  type FormState,
  type Highlight,
  type Option,
} from "@/shell-common/switcher";
import type { SwitcherController, SwitcherSnapshot } from "@/shell-common/switcherController";
import { textButton } from "@/shell-common/dialog";
import { h, iconElement, type IconResolver } from "@/shell-common/dom";
import { landZooms } from "@/shell-common/zoomTransition";

/** A card option's summary badge (spec 05-shell §4.11), or null. */
function optionBadge(tree: CardNode, id: string): HTMLElement | null {
  const badge = badgeOf(selectSummary(tree, id));
  return badge
    ? h(
        "span",
        {
          "data-summary-badge": "",
          title: badge.text,
          class: cn(summaryBadge, summaryBadgeTone[badge.tone], "ml-auto"),
        },
        badge.text,
      )
    : null;
}

/** What the switcher's dialog draws with. */
export interface SwitcherSources {
  readonly store: WorkspaceStore;
  readonly strings: ShellStrings;
  readonly iconResolver: IconResolver | undefined;
  /** Keyboard focus to the stage card's H1. */
  readonly focusStage: () => void;
}

/** The element that has keyboard focus, inside open shadow roots too. */
function deepActive(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** `text` with `match` in `font-semibold`. */
function marked(text: string, match: Highlight | undefined): (Node | string)[] {
  if (!match) return [text];
  const end = match.start + match.length;
  return [
    text.slice(0, match.start),
    h("span", { class: "font-semibold" }, text.slice(match.start, end)),
    text.slice(end),
  ];
}

/**
 * The switcher of `controller` in `host` (the shell's frame): a dialog built each time the
 * controller opens and removed when it closes, redrawn from every snapshot in between; a zoom still
 * waiting for its capture lands as it opens, so its commands are the new card's. Returns the
 * dispose.
 */
export function switcherPart(
  host: Element,
  controller: SwitcherController,
  sources: SwitcherSources,
): () => void {
  let view: { readonly session: number; readonly restore: Element | null } | null = null;
  let draw: (snapshot: SwitcherSnapshot) => void = () => undefined;
  let remove: () => void = () => undefined;
  const sync = () => {
    const snapshot = controller.snapshot();
    if (view && (!snapshot.open || snapshot.session !== view.session)) {
      const { restore } = view;
      view = null;
      remove();
      if (snapshot.open) open(snapshot, restore);
      return;
    }
    if (!snapshot.open) return;
    if (view) draw(snapshot);
    else open(snapshot, deepActive());
  };
  const open = (snapshot: SwitcherSnapshot, restore: Element | null) => {
    view = { session: snapshot.session, restore };
    const dialog = switcherDialog(controller, sources, snapshot, restore);
    draw = dialog.draw;
    remove = dialog.remove;
    finishExits();
    host.append(dialog.element);
    dialog.shown();
    landZooms();
  };
  const off = controller.subscribe(sync);
  sync();
  return () => {
    off();
    if (!view) return;
    view = null;
    remove();
  };
}

/**
 * One open switcher's dialog, drawn from `first`: `draw` redraws it from a later snapshot,
 * `shown` runs once it is in the page (modal, the input focused), `remove` takes it out.
 * `restore` is what had keyboard focus, which a dismissal returns it to. `drawn` is the form as
 * last drawn: its command, and its error while the form still shows it.
 */
function switcherDialog(
  controller: SwitcherController,
  { store, strings, iconResolver, focusStage }: SwitcherSources,
  first: SwitcherSnapshot,
  restore: Element | null,
): {
  readonly element: HTMLDialogElement;
  readonly draw: (snapshot: SwitcherSnapshot) => void;
  readonly shown: () => void;
  readonly remove: () => void;
} {
  const listId = "chlorofil-switcher-list";
  const optionId = (i: number) => `chlorofil-switcher-option-${i}`;
  const input = h("input", {
    role: "combobox",
    "aria-controls": listId,
    "aria-autocomplete": "list",
    "aria-label": jumpLabel(strings),
    placeholder: strings.jumpPlaceholder,
    spellcheck: "false",
    class:
      "w-full bg-transparent px-1 py-1 text-base text-foreground placeholder:text-muted-foreground focus:outline-none",
  });
  input.value = first.query;
  const list = h("div", {
    id: listId,
    role: "listbox",
    "aria-label": strings.cardsSection,
    class: cn("min-h-0 flex-1 overflow-y-auto p-1", scrollArea),
  });
  const search = h("div", { class: "shrink-0 border-b border-border p-3" }, input);
  const live = h("div", { "aria-live": "polite", class: "sr-only" });
  const body = h("div", { class: "flex min-h-0 flex-1 flex-col" }, search, list);
  const dialog = h(
    "dialog",
    {
      role: "dialog",
      "aria-label": jumpLabel(strings),
      "aria-modal": "true",
      "data-switcher": "",
      class: cn(switcherPanel, dialogBackdrop),
    },
    body,
    live,
  );
  let drawn: { readonly command: FormState["command"]; error: string | null } | null = null;

  const optionRow = (option: Option, i: number, isActive: boolean): HTMLElement => {
    const muted = isActive ? "text-accent-foreground" : "text-muted-foreground";
    const row = h("div", {
      id: optionId(i),
      role: "option",
      "aria-selected": String(isActive),
      class: cn(
        "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
        isActive && "bg-accent text-accent-foreground",
      ),
    });
    row.addEventListener("pointermove", () => controller.setActive(i));
    row.addEventListener("click", () => controller.choose(option));
    if (option.kind === "command") {
      const { command } = option;
      row.setAttribute(
        "aria-label",
        command.target ? `${command.title} · ${command.target}` : command.title,
      );
      row.append(
        iconElement({ name: "square-terminal" }, iconResolver, 16, "mt-0.5 text-muted-foreground"),
        h(
          "div",
          { class: "min-w-0 flex-1 truncate text-sm text-foreground" },
          ...marked(command.title, command.match),
          command.target ? h("span", { class: muted }, ` · ${command.target}`) : null,
        ),
      );
      return row;
    }
    const { node, location, current, match, snippet } = option;
    row.setAttribute("aria-label", cardOptionName(option, strings));
    row.append(
      iconElement(typeIconRef(node), iconResolver, 16, "mt-0.5 text-muted-foreground"),
      h(
        "div",
        { class: "min-w-0 flex-1" },
        h(
          "div",
          { class: "flex min-w-0 items-center gap-2" },
          h(
            "span",
            { class: "min-w-0 truncate text-sm text-foreground" },
            ...(snippet === undefined ? marked(node.title, match) : [node.title]),
          ),
          current
            ? h(
                "span",
                {
                  class:
                    "shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground",
                },
                strings.switcherCurrent,
              )
            : null,
          optionBadge(store.getState().tree, node.id),
        ),
        snippet === undefined
          ? null
          : h("div", { class: cn("truncate text-xs", muted) }, ...marked(snippet, match)),
        location
          ? h(
              "div",
              { class: cn("truncate text-left text-xs [direction:rtl]", muted) },
              h("span", { dir: "ltr", class: "[unicode-bidi:isolate]" }, location),
            )
          : null,
      ),
    );
    return row;
  };

  const drawList = ({ groups, activeIndex, hint }: SwitcherSnapshot) => {
    let index = -1;
    list.replaceChildren(
      ...groups.map((group) => {
        const rows = group.options.map((option) => {
          index += 1;
          return optionRow(option, index, index === activeIndex);
        });
        if (!group.label) return h("div", {}, ...rows);
        return h(
          "div",
          { role: "group", "aria-label": group.label },
          h("div", { "aria-hidden": "true", class: menuGroupLabel }, group.label),
          ...rows,
        );
      }),
    );
    if (hint !== null) {
      list.append(h("p", { class: "px-3 py-6 text-center text-sm text-muted-foreground" }, hint));
    }
    input.setAttribute("aria-expanded", String(activeIndex >= 0));
    if (activeIndex >= 0) {
      input.setAttribute("aria-activedescendant", optionId(activeIndex));
      list.querySelector(`#${optionId(activeIndex)}`)?.scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  };

  /** The form for a command's remaining required arguments (spec 05-shell §7). */
  const drawForm = (form: FormState) => {
    const { command } = form;
    drawn = { command, error: form.error };
    const fieldId = (name: string) => `chlorofil-switcher-field-${name}`;
    const heading = h(
      "h2",
      { id: "chlorofil-switcher-form", class: "text-sm font-semibold text-foreground" },
      command.title,
    );
    const fields = command.fields.map((field) => {
      const raw = form.values[field.name];
      const message = form.invalid[field.name];
      const set = (value: string | boolean) => controller.setField(field.name, value);
      if (field.kind === "boolean" && !field.options) {
        const box = h("input", { type: "checkbox", class: fieldCheckbox });
        box.checked = raw === true;
        box.addEventListener("change", () => set(box.checked));
        return h(
          "label",
          { class: "flex items-center gap-2 text-sm text-foreground" },
          box,
          field.label,
        );
      }
      const id = fieldId(field.name);
      let control: HTMLInputElement | HTMLSelectElement;
      if (field.options) {
        const select = h("select", { id, class: cn(fieldSelect, "mt-1 w-full") });
        field.options.forEach((value, k) =>
          select.append(h("option", { value: String(k) }, String(value))),
        );
        select.value = typeof raw === "string" ? raw : "0";
        select.addEventListener("change", () => set(select.value));
        control = select;
      } else {
        const text = h("input", {
          id,
          type: field.kind === "string" ? "text" : "number",
          "aria-invalid": message ? "true" : null,
          "aria-describedby": message ? `${id}-message` : null,
          class: cn(fieldInput, "mt-1 w-full"),
        });
        text.value = typeof raw === "string" ? raw : "";
        text.addEventListener("input", () => set(text.value));
        control = text;
      }
      return h(
        "div",
        {},
        h("label", { for: id, class: "text-sm text-foreground" }, field.label),
        control,
        message
          ? h("p", { id: `${id}-message`, class: "mt-1 text-xs text-destructive" }, message)
          : null,
      );
    });
    const back = textButton(strings.commandBack);
    const runButton = textButton(strings.commandRun, "primary");
    const element = h(
      "form",
      {
        "aria-labelledby": "chlorofil-switcher-form",
        novalidate: true,
        class: "flex min-h-0 flex-col",
      },
      h(
        "div",
        { class: "shrink-0 border-b border-border p-3" },
        heading,
        command.target
          ? h("p", { class: "truncate text-xs text-muted-foreground" }, command.target)
          : null,
      ),
      h(
        "div",
        { class: "space-y-3 p-3" },
        ...fields,
        form.error
          ? h("p", { role: "alert", class: "text-sm text-destructive" }, form.error)
          : null,
      ),
      h(
        "div",
        { class: "flex shrink-0 justify-end gap-2 border-t border-border p-3" },
        back,
        runButton,
      ),
    );
    const run = () => {
      const invalid = controller.run();
      const now = controller.snapshot().form;
      if (invalid === undefined || !now) return;
      drawForm(now);
      dialog.querySelector<HTMLElement>(`#${fieldId(invalid)}`)?.focus();
    };
    element.addEventListener("submit", (event) => event.preventDefault());
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      run();
    });
    runButton.addEventListener("click", run);
    back.addEventListener("click", () => {
      controller.back();
      input.focus();
    });
    dialog.replaceChildren(element, live);
    element.querySelector<HTMLElement>("input, select")?.focus();
  };

  /**
   * The list, or the form in its place. Typing in the form does not redraw it (the field keeps
   * focus, its message stays until the next run); a new command or a new error from the tool does.
   */
  const draw = (snapshot: SwitcherSnapshot) => {
    live.textContent = snapshot.announcement;
    const { form } = snapshot;
    if (!form) {
      if (drawn) {
        drawn = null;
        dialog.replaceChildren(body, live);
      }
      drawList(snapshot);
      return;
    }
    if (drawn?.command !== form.command) drawForm(form);
    else if (form.error === null) drawn.error = null;
    else if (form.error !== drawn.error) drawForm(form);
  };

  input.addEventListener("input", () => controller.setQuery(input.value));
  input.addEventListener("keydown", (event) => {
    if (controller.key(event.key)) event.preventDefault();
  });

  /** The user's dismissal: closes, and focus returns to what had it, else the stage H1. */
  const dismiss = () => {
    controller.close();
    if (restore instanceof HTMLElement && restore.isConnected) restore.focus();
    else focusStage();
  };
  dialog.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dismiss();
  });

  draw(first);
  return {
    element: dialog,
    draw,
    shown: () => {
      dialog.showModal();
      input.focus();
    },
    remove: () => {
      const play = captureExit(dialog, true);
      if (dialog.open) dialog.close();
      dialog.remove();
      play?.();
    },
  };
}
