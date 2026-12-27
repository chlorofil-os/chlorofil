/**
 * The runtime-field form of the Web Components shell (spec 03-views §3.4, decision 166), as the
 * React shell's `FieldsForm`: one control per field of the parent's `fieldsFor` schema
 * (shell-common `fieldForm`), each change checked against the schema (`aria-invalid` with the
 * message) and then one `workspace.card.setData` writing `data.fields`; a refusal shows under the
 * field.
 */
import {
  type CardId,
  type CommandRegistry,
  type Disposable,
  selectNode,
  selectReadOnly,
  type WorkspaceStore,
} from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect } from "@/shell-common/classes";
import { type FieldControl, fieldForm, fieldsCall, parseFieldInput } from "@/shell-common/fields";
import { textOf } from "@/shell-common/layouts";
import { resultText, type ShellConfig } from "@/shell-common/strings";
import { h } from "@/shell-common/dom";

let fieldIds = 0;

/** One field's control and message line. */
function fieldRow(
  store: WorkspaceStore,
  registry: CommandRegistry,
  config: ShellConfig,
  cardId: CardId,
  control: FieldControl,
  readOnly: boolean,
): HTMLElement {
  const { field } = control;
  const id = `chlorofil-field-${(fieldIds += 1)}`;
  const message = h("p", { id: `${id}-message`, role: "alert", class: "text-xs text-destructive" });
  message.hidden = true;
  let input: HTMLInputElement | HTMLSelectElement;
  const show = (text: string) => {
    message.textContent = text;
    message.hidden = !text;
    input.setAttribute("aria-invalid", text ? "true" : "false");
    if (text) input.setAttribute("aria-describedby", `${id}-message`);
    else input.removeAttribute("aria-describedby");
  };
  const commit = (raw: string | boolean) => {
    const node = selectNode(store.getState().tree, cardId);
    if (!node) return;
    const parsed = parseFieldInput(control, raw, config.strings);
    if ("message" in parsed) {
      show(parsed.message);
      return;
    }
    const call = fieldsCall(node, { [field.name]: parsed.value });
    void registry.callTool(call.tool, call.args, "ui").then((result) => {
      show(result.isError ? (resultText(config.strings, result) ?? "") : "");
    });
  };
  const common = { id, "data-field": field.name, disabled: readOnly };
  if (control.control === "checkbox") {
    const box = h("input", { ...common, type: "checkbox", class: fieldCheckbox });
    box.checked = control.value === true;
    box.addEventListener("change", () => commit(box.checked));
    input = box;
    return h(
      "div",
      { class: "flex flex-col gap-1" },
      h(
        "label",
        { for: id, class: "flex items-center gap-2 text-sm text-foreground" },
        box,
        field.label,
      ),
      message,
    );
  }
  if (control.control === "select") {
    const select = h(
      "select",
      { ...common, class: cn(fieldSelect, "w-56") },
      field.required ? null : h("option", { value: "" }, "—"),
      ...(field.options ?? []).map((option, i) =>
        h("option", { value: String(i) }, textOf(option)),
      ),
    );
    select.value = typeof control.value === "string" ? control.value : "";
    select.addEventListener("change", () => commit(select.value));
    input = select;
  } else {
    const text = h("input", {
      ...common,
      type: control.control === "number" ? "number" : control.control === "date" ? "date" : "text",
      class: cn(fieldInput, "w-56"),
    });
    text.value = typeof control.value === "string" ? control.value : "";
    let dirty = false;
    text.addEventListener("input", () => {
      dirty = true;
      if (control.control === "date") commit(text.value);
    });
    text.addEventListener("blur", () => {
      if (dirty) commit(text.value);
      dirty = false;
    });
    text.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      dirty = false;
      commit(text.value);
    });
    input = text;
  }
  return h(
    "div",
    { class: "flex flex-col gap-1" },
    h("label", { for: id, class: "text-xs font-medium text-muted-foreground" }, field.label),
    input,
    message,
  );
}

/**
 * Renders card `cardId`'s runtime-field form into `el` (spec 03-views §3.4), redrawn when the
 * card's data or schema changes (while a control has focus, once it leaves the form) and disabled
 * as soon as the card is read-only; nothing while no schema applies.
 */
export function fieldsFormInto(
  el: HTMLElement,
  cardId: CardId,
  store: WorkspaceStore,
  registry: CommandRegistry,
  config: ShellConfig,
): Disposable {
  const form = h("section", { "data-fields-form": cardId, class: "flex flex-col gap-3" });
  el.append(form);
  let drawn = "";
  const draw = () => {
    const state = store.getState();
    const controls = fieldForm(state.tree, cardId);
    const readOnly = selectReadOnly(state, cardId);
    for (const control of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      "[data-field]",
    )) {
      control.disabled = readOnly;
    }
    const key = JSON.stringify(
      controls?.map((c) => [c.field.name, c.control, c.value, c.field.options]) ?? null,
    );
    if (key === drawn) return;
    const active = (form.getRootNode() as Document | ShadowRoot).activeElement;
    if (active instanceof Element && form.contains(active)) return;
    drawn = key;
    form.hidden = !controls || controls.length === 0;
    form.replaceChildren(
      ...(controls && controls.length > 0
        ? [
            h(
              "h3",
              { class: "text-sm font-semibold text-foreground" },
              config.strings.fieldsHeading,
            ),
            ...controls.map((control) =>
              fieldRow(store, registry, config, cardId, control, readOnly),
            ),
          ]
        : []),
    );
  };
  draw();
  form.addEventListener("focusout", () => queueMicrotask(draw));
  const off = store.subscribe(draw);
  return {
    unmount: () => {
      off();
      form.remove();
    },
  };
}
