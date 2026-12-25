/**
 * The card picker of the Web Components shell (spec 05-shell §4.5, 04-facts-query §6), in vanilla
 * DOM on shell-common/picker.ts, as the React shell's `MovePicker`: every card as an indented tree,
 * each disabled with its reason where the card cannot go (in Move mode its current parent too,
 * `alreadyThere`); choosing one moves the card there as its last child (`workspace.card.move`), or
 * in Copy mode copies it (`workspace.card.copy`), or in link mode makes a new link to it
 * (`workspace.card.create`); focus does not move. The Move / Copy toggle is a radio group (arrow
 * keys switch; hidden in link mode). The filter field (APG combobox) narrows the list to titles
 * containing its text, shown flat with their location; Up/Down, Home/End move over enabled rows,
 * Enter chooses. One row is lit (`pickerLit`): the hovered one, else the active one; a pointer move
 * over an enabled row makes it active. A lit disabled row shows its reason inline, and choosing it
 * puts the reason in the dialog's live line. Re-drawn on every store change while open.
 */
import { type CardId, type CommandRegistry, selectLocation, type WorkspaceStore } from "@/core";
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import {
  filterPickerRows,
  nextEnabled,
  pickerCall,
  pickerKeyTarget,
  pickerLit,
  PICKER_MODES,
  type PickerMode,
  pickerReasons,
  type PickerRow,
  pickerRows,
  pickerTitle,
} from "@/shell-common/picker";
import { resultText, type ShellStrings } from "@/shell-common/strings";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { dialogId, type Modal, openModal, textButton } from "@/shell-common/dialog";
import { h, iconElement, type IconResolver, setAttrs } from "@/shell-common/dom";

/** What the picker works with. */
export interface PickerSources {
  readonly store: WorkspaceStore;
  readonly registry: CommandRegistry;
  readonly strings: ShellStrings;
  readonly iconResolver: IconResolver | undefined;
}

/** Opens the picker for `request` in `host`. */
export function openPicker(
  host: Element,
  { store, registry, strings, iconResolver }: PickerSources,
  request: PickerRequest,
): Modal {
  let mode: PickerMode = request.mode;
  let query = "";
  let picked: CardId | null = null;
  let hover: number | null = null;
  let rows: readonly PickerRow[] = [];
  let reasons: (string | null)[] = [];
  let activeIndex = 0;
  let rowEls: HTMLElement[] = [];
  const titleId = dialogId("picker-title");
  const listId = dialogId("picker-list");
  const optionId = dialogId("picker-option");
  const heading = h("h2", {
    id: titleId,
    class: "shrink-0 truncate text-lg font-semibold text-foreground",
  });
  const modeButtons = PICKER_MODES.map((value) => {
    const button = h(
      "button",
      { type: "button", role: "radio", "data-picker-mode": value },
      value === "move" ? strings.pickerMove : strings.pickerCopy,
    );
    button.addEventListener("click", () => setMode(value));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      const next = mode === "move" ? "copy" : "move";
      setMode(next);
      modeButtons[PICKER_MODES.indexOf(next)]?.focus();
    });
    return button;
  });
  const toggle =
    request.mode === "link"
      ? null
      : h(
          "div",
          {
            role: "radiogroup",
            "aria-label": strings.pickerMode,
            class: "inline-flex shrink-0 self-start rounded-sm border border-border p-0.5",
          },
          ...modeButtons,
        );
  const input = h("input", {
    type: "text",
    role: "combobox",
    "aria-label": strings.pickerFilter,
    "aria-expanded": "true",
    "aria-controls": listId,
    "aria-autocomplete": "list",
    placeholder: strings.pickerFilter,
    spellcheck: "false",
    class: cn(fieldInput, "w-full shrink-0"),
  });
  const list = h("div", {
    id: listId,
    role: "listbox",
    "aria-label": strings.pickerList,
    class: cn("min-h-0 flex-1 overflow-y-auto rounded-sm border border-border py-1", scrollArea),
  });
  const error = h("p", {
    "aria-live": "polite",
    class: "shrink-0 text-sm text-destructive empty:hidden",
  });
  const cancel = textButton(strings.cancel);

  const draw = () => {
    const tree = store.getState().tree;
    const needle = query.trim().toLowerCase();
    rows = filterPickerRows(pickerRows(tree), needle);
    reasons = pickerReasons(registry, strings, tree, request, mode, rows);
    const pickedAt = rows.findIndex((r) => r.node.id === picked);
    activeIndex =
      pickedAt >= 0 && reasons[pickedAt] === null ? pickedAt : nextEnabled(reasons, 0, 1, 0);
    heading.textContent = pickerTitle(strings, tree, request, mode);
    for (const [i, button] of modeButtons.entries()) {
      const on = PICKER_MODES[i] === mode;
      setAttrs(button, {
        "aria-checked": String(on),
        tabindex: on ? 0 : -1,
        class: cn(
          "rounded-sm px-3 py-1 text-sm font-medium transition-colors",
          focusRing,
          on ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
        ),
      });
    }
    rowEls = rows.map(({ node, depth }, i) => {
      const location = selectLocation(tree, node.id);
      const row = h(
        "div",
        {
          id: `${optionId}-${i}`,
          role: "option",
          "aria-label": location ? `${node.title} ${strings.pickerRowIn} ${location}` : node.title,
          "data-picker-id": node.id,
        },
        iconElement(typeIconRef(node), iconResolver, 16, "shrink-0 text-muted-foreground"),
        h("span", { class: "min-w-0 truncate" }, node.title),
        needle && location
          ? h("span", { class: "min-w-0 shrink truncate text-xs text-muted-foreground" }, location)
          : null,
        h("span", { "data-picker-reason": "", class: "ml-auto shrink-0 text-xs italic" }),
      );
      row.style.paddingLeft = `${12 + (needle ? 0 : depth * 16)}px`;
      row.addEventListener("pointermove", () => {
        if (hover === i) return;
        hover = i;
        if (reasons[i] === null) {
          picked = node.id;
          activeIndex = i;
        }
        paint();
      });
      row.addEventListener("mousedown", (event) => event.preventDefault());
      row.addEventListener("click", () => {
        if (reasons[i] === null) picked = node.id;
        choose(i);
      });
      return row;
    });
    list.replaceChildren(...rowEls);
    paint();
  };

  /** The lit row (`pickerLit`), the active descendant, and a lit disabled row's reason. */
  const paint = () => {
    setAttrs(input, {
      "aria-activedescendant": rows[activeIndex] ? `${optionId}-${activeIndex}` : null,
    });
    for (const [i, row] of rowEls.entries()) {
      const reason = reasons[i] ?? null;
      const lit = i === pickerLit(activeIndex, hover);
      setAttrs(row, {
        "aria-selected": String(i === activeIndex),
        "aria-disabled": reason !== null ? "true" : null,
        "aria-description": reason,
        title: reason,
        class: cn(
          "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
          lit && "bg-accent",
          reason !== null ? "text-muted-foreground" : "text-foreground",
        ),
      });
      const shown = row.querySelector<HTMLElement>("[data-picker-reason]");
      if (shown) {
        shown.textContent = reason !== null && lit ? reason : "";
        shown.hidden = !(reason !== null && lit);
      }
    }
  };

  const setMode = (next: PickerMode) => {
    mode = next;
    error.textContent = "";
    draw();
  };

  const show = (index: number) => {
    const row = rows[index];
    if (!row) return;
    picked = row.node.id;
    activeIndex = index;
    hover = null;
    error.textContent = "";
    paint();
    rowEls[index]?.scrollIntoView({ block: "nearest" });
  };

  const choose = (index: number) => {
    const row = rows[index];
    const reason = reasons[index];
    if (!row) return;
    if (reason) {
      error.textContent = reason;
      return;
    }
    const { tool, args } = pickerCall(request, mode, row.node.id);
    void registry.callTool(tool, args, "ui").then((result) => {
      if (result.isError) error.textContent = resultText(strings, result) ?? "";
      else modal.close();
    });
  };

  input.addEventListener("input", () => {
    query = input.value;
    picked = null;
    error.textContent = "";
    draw();
  });
  input.addEventListener("keydown", (event) => {
    const target = pickerKeyTarget(reasons, activeIndex, event.key);
    if (target !== undefined) {
      event.preventDefault();
      show(target);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(activeIndex);
    }
  });
  list.addEventListener("mouseleave", () => {
    hover = null;
    paint();
  });

  draw();
  const off = store.subscribe(draw);
  const modal = openModal(host, {
    name: "picker",
    labelledBy: titleId,
    placement: "top",
    initialFocus: input,
    content: [
      h(
        "div",
        { class: "flex min-h-0 flex-1 flex-col gap-3 p-4" },
        heading,
        toggle,
        input,
        list,
        error,
        h("div", { class: "flex shrink-0 justify-end" }, cancel),
      ),
    ],
    onClose: off,
  });
  cancel.addEventListener("click", modal.close);
  return modal;
}
