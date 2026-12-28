/**
 * The card picker of the Web Components shell (spec 05-shell §4.5, 04-facts-query §6;
 * pickerController.ts): the Move / Copy radio group (none in link mode), the filter (APG combobox)
 * and the list of cards. The rows are made again when the list changes, and repainted when only the
 * active or the lit row does.
 */
import { cn } from "@/lib/cn";
import { fieldInput, focusRing, scrollArea } from "@/shell-common/classes";
import type { ShellContext } from "@/shell-common/controller";
import { dialogId, type Modal, openModal, textButton } from "@/shell-common/dialog";
import { h, iconElement, type IconResolver, setAttrs } from "@/shell-common/dom";
import { PICKER_MODES } from "@/shell-common/picker";
import {
  createPickerController,
  type PickerRowView,
  type PickerSnapshot,
} from "@/shell-common/pickerController";
import type { PickerRequest } from "@/shell-common/tools/ui";
import { drawController, showText } from "./drawController";

/** Opens the picker for `request` in `host`. */
export function openPicker(
  host: Element,
  context: ShellContext,
  iconResolver: IconResolver | undefined,
  request: PickerRequest,
): Modal {
  const { strings } = context.config;
  const picker = createPickerController(context, request, () => modal.close());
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
    button.addEventListener("click", () => picker.setMode(value));
    button.addEventListener("keydown", (event) => {
      const next = picker.modeKey(event.key);
      if (!next) return;
      event.preventDefault();
      modeButtons.find((one) => one.dataset["pickerMode"] === next)?.focus();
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

  const rowElement = ({ id, title, icon, label, location, indent }: PickerRowView, i: number) => {
    const reason = h("span", {
      "data-picker-reason": "",
      class: "ml-auto shrink-0 text-xs italic",
    });
    const element = h(
      "div",
      { id: `${optionId}-${i}`, role: "option", "aria-label": label, "data-picker-id": id },
      iconElement(icon, iconResolver, 16, "shrink-0 text-muted-foreground"),
      h("span", { class: "min-w-0 truncate" }, title),
      location
        ? h("span", { class: "min-w-0 shrink truncate text-xs text-muted-foreground" }, location)
        : null,
      reason,
    );
    element.style.paddingLeft = `${indent}px`;
    element.addEventListener("pointermove", () => picker.hover(i));
    element.addEventListener("mousedown", (event) => event.preventDefault());
    element.addEventListener("click", () => picker.click(i));
    return { element, reason };
  };
  let shown: readonly PickerRowView[] | undefined;
  let rows: readonly ReturnType<typeof rowElement>[] = [];
  const draw = (view: PickerSnapshot) => {
    heading.textContent = view.title;
    showText(error, view.error);
    for (const [i, button] of modeButtons.entries()) {
      const on = PICKER_MODES[i] === view.mode;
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
    if (view.rows !== shown) {
      shown = view.rows;
      rows = shown.map(rowElement);
      list.replaceChildren(...rows.map((row) => row.element));
    }
    setAttrs(input, {
      "aria-activedescendant": rows[view.active] ? `${optionId}-${view.active}` : null,
    });
    for (const [i, { element, reason }] of rows.entries()) {
      const why = view.rows[i]?.reason ?? null;
      const lit = i === view.lit;
      setAttrs(element, {
        "aria-selected": String(i === view.active),
        "aria-disabled": why !== null ? "true" : null,
        "aria-description": why,
        title: why,
        class: cn(
          "flex min-h-8 cursor-default items-center gap-2 py-1 pr-3 text-sm [@media(pointer:coarse)]:min-h-11",
          lit && "bg-accent",
          why !== null ? "text-muted-foreground" : "text-foreground",
        ),
      });
      reason.textContent = lit ? why : "";
      reason.hidden = why === null || !lit;
    }
  };

  input.addEventListener("input", () => picker.setQuery(input.value));
  input.addEventListener("keydown", (event) => {
    const { handled, shown: row } = picker.key(event.key);
    if (!handled) return;
    event.preventDefault();
    if (row !== undefined) rows[row]?.element.scrollIntoView({ block: "nearest" });
  });
  list.addEventListener("mouseleave", () => picker.hover(null));

  const stop = drawController(picker, draw);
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
    onClose: stop,
  });
  cancel.addEventListener("click", modal.close);
  return modal;
}
