/**
 * The layout settings of a built-in's Settings view (spec 05-shell §4.4, decisions 172, 188, 202):
 * the container's and the trash's. For a board, calendar or timeline a grouped select of the
 * sources it reads ("Custom…" shows a text input), for a board or calendar the drop action, a
 * board's lanes and a table's columns as list editors, for a container's grid its row fit,
 * packing and tile sizes, and its column width, row height, gap and largest span as number fields
 * (empty: the mount's `tiles` value; decisions 212, 217). `ownViewPicker` is the whole picker of a
 * card with its own view of its children (the trash's list): that view offered first. It renders
 * the model of `shell-common/layoutSettings.ts`, redrawn on every update with the focused control
 * (by `data-focus-key`) and its typed text kept; each change is one `ctx.setData` of `layout` /
 * `layoutOptions`.
 */
import type {
  CardLayoutOptions,
  FullContext,
  LayoutColumn,
  LayoutField,
  LayoutName,
  ObjectSchema,
} from "@/core";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant, fieldInput, fieldSelect } from "@/shell-common/classes";
import { LAYOUT_FIELDS } from "@/shell-common/containerData";
import { fieldText, isTitleColumn, LAYOUT_CHOICES, parseFieldText } from "@/shell-common/layouts";
import {
  addableColumns,
  columnLabel,
  columnList,
  CUSTOM_SOURCE,
  customSource,
  dropChoices,
  GRID_NUMBERS,
  GRID_SETTING_VALUES,
  editList,
  findSource,
  focusAfter,
  laneList,
  laneText,
  layoutSources,
  type ListEdit,
  setLane,
  type SourceGroup,
  type SourceSetting,
  sourceChoice,
  withColumns,
  withDropAction,
  withGridNumber,
  withGridSetting,
  withNewTab,
  withTabClose,
  withLanes,
  withSource,
} from "@/shell-common/layoutSettings";
import { fill, type ShellStrings } from "@/shell-common/strings";
import { h, iconButton } from "@/shell-common/dom";
import { BUILTIN_ICONS } from "./icons";

const LABEL = "flex flex-col gap-1 text-xs font-medium text-foreground";

/** Data with a layout of the card's children, its options and the children's runtime fields. */
export type LayoutData = Readonly<{
  layout?: LayoutName;
  layoutOptions?: CardLayoutOptions;
  fieldsFor?: Readonly<Record<string, ObjectSchema>>;
}>;

/**
 * `ownView`: the card has its own view of its children, chosen while `layout` is unset (else an
 * unset `layout` is `grid`); the grid's fit and packing are then not offered.
 */
export interface LayoutSettingsOptions {
  readonly ownView?: boolean;
}

/**
 * What the settings remember between redraws: the open custom inputs, the lane problem, the add
 * drafts.
 */
interface PickerState {
  readonly custom: Set<SourceSetting>;
  readonly invalid: Set<SourceSetting>;
  problem: string | null;
  laneDraft: string;
  columnPick: string;
  focus: string | null;
}

/** The layout settings drawn into `host`: `render` redraws them from the current `ctx`. */
export function layoutSettings<D extends LayoutData>(
  host: HTMLElement,
  strings: ShellStrings,
  settings: LayoutSettingsOptions = {},
): { readonly render: (ctx: FullContext<D>) => void } {
  const state: PickerState = {
    custom: new Set(),
    invalid: new Set(),
    problem: null,
    laneDraft: "",
    columnPick: "",
    focus: null,
  };
  let current: FullContext<D> | undefined;
  const render = (ctx: FullContext<D>) => {
    current = ctx;
    const root = host.getRootNode() as Document | ShadowRoot;
    const active = root.activeElement;
    const kept =
      active instanceof HTMLElement && host.contains(active)
        ? {
            key: active.dataset["focusKey"],
            value: active instanceof HTMLInputElement ? active.value : undefined,
          }
        : undefined;
    host.replaceChildren(...draw(ctx, strings, settings, state, () => current && render(current)));
    const key = state.focus ?? kept?.key;
    state.focus = null;
    const target = key ? host.querySelector<HTMLElement>(`[data-focus-key="${key}"]`) : null;
    if (!target) return;
    if (kept?.value !== undefined && kept.key === key && target instanceof HTMLInputElement) {
      target.value = kept.value;
    }
    target.focus();
  };
  return { render };
}

/**
 * The layout picker of a card with its own view of its children (the trash, decision 188): the
 * layout select with `ownView` (that view's name) first, chosen while `layout` is unset and
 * removing `layout` when chosen, then the chosen layout's settings (`layoutSettings`). `render`
 * redraws it from the current `ctx`.
 */
export function ownViewPicker<D extends LayoutData>(
  strings: ShellStrings,
  ownView: string,
): { readonly element: HTMLElement; readonly render: (ctx: FullContext<D>) => void } {
  let current: FullContext<D> | undefined;
  const element = h("div", { "data-layout-picker": "", class: "flex flex-wrap items-end gap-3" });
  const select = h("select", { class: fieldSelect });
  select.append(h("option", { value: "" }, ownView));
  for (const name of LAYOUT_CHOICES) {
    select.append(h("option", { value: name }, strings.layoutNames[name]));
  }
  select.addEventListener("change", () => {
    const next = LAYOUT_CHOICES.find((l) => l === select.value);
    current?.setData((prev) => {
      if (next) return { ...prev, layout: next };
      const { layout: _old, ...rest } = prev;
      return rest as D;
    });
  });
  const fields = h("div", { class: "contents" });
  element.append(h("label", { class: LABEL }, strings.layoutLabel, select), fields);
  const settings = layoutSettings<D>(fields, strings, { ownView: true });
  return {
    element,
    render(ctx) {
      current = ctx;
      select.value = ctx.data.layout ?? "";
      settings.render(ctx);
    },
  };
}

/** The settings' elements for `ctx`; `redraw` draws again after a change of local state only. */
function draw<D extends LayoutData>(
  ctx: FullContext<D>,
  strings: ShellStrings,
  settings: LayoutSettingsOptions,
  state: PickerState,
  redraw: () => void,
): HTMLElement[] {
  const layout = ctx.data.layout ?? (settings.ownView ? undefined : "grid");
  const options = ctx.data.layoutOptions ?? {};
  const write = (next: CardLayoutOptions) =>
    ctx.setData((prev) => ({ ...prev, layoutOptions: next }));
  const groups = layoutSources({ children: ctx.children, fieldsFor: ctx.data.fieldsFor }, strings);
  const labels = {
    by: strings.layoutBy,
    date: strings.layoutDate,
    start: strings.layoutStart,
    end: strings.layoutEnd,
  };
  const out: HTMLElement[] = (layout ? (LAYOUT_FIELDS[layout] ?? []) : []).map((setting) =>
    sourceSelect(
      labels[setting],
      setting,
      groups,
      options[setting],
      strings,
      state,
      redraw,
      (ref) => write(withSource(options, setting, ref)),
    ),
  );
  if (layout === "grid" && !settings.ownView) {
    for (const setting of ["fit", "packing", "spans"] as const) {
      const select = h("select", {
        class: fieldSelect,
        "data-layout-setting": setting,
        "data-focus-key": setting,
      });
      select.append(h("option", { value: "" }, strings.layoutGridDefault));
      const names: Readonly<Record<string, string>> = strings.layoutGridValues[setting];
      for (const value of GRID_SETTING_VALUES[setting]) {
        select.append(h("option", { value }, names[value] ?? value));
      }
      select.value = options[setting] ?? "";
      select.addEventListener("change", () =>
        write(withGridSetting(options, setting, select.value)),
      );
      out.push(h("label", { class: LABEL }, strings.layoutGridSettings[setting], select));
    }
    const problem = h("p", {
      id: "chlorofil-grid-number-problem",
      class: "basis-full text-xs text-destructive",
      "data-grid-number-problem": "",
      hidden: "",
    });
    for (const field of GRID_NUMBERS) {
      out.push(gridNumberField(field, options, strings, problem, write));
    }
    out.push(problem);
  }
  if (layout === "tabs") {
    const select = h("select", {
      class: fieldSelect,
      "data-layout-setting": "close",
      "data-focus-key": "close",
    });
    for (const value of ["trash", "delete"] as const) {
      select.append(h("option", { value }, strings.layoutTabsCloseValues[value]));
    }
    select.value = options.close ?? "trash";
    select.addEventListener("change", () => write(withTabClose(options, select.value)));
    out.push(h("label", { class: LABEL }, strings.layoutTabsClose, select));
    const newTab = h("select", {
      class: fieldSelect,
      "data-layout-setting": "newTab",
      "data-focus-key": "newTab",
    });
    for (const value of ["shown", "hidden"] as const) {
      newTab.append(h("option", { value }, strings.layoutTabsNewTabValues[value]));
    }
    newTab.value = options.newTab === false ? "hidden" : "shown";
    newTab.addEventListener("change", () => write(withNewTab(options, newTab.value)));
    out.push(h("label", { class: LABEL }, strings.layoutTabsNewTab, newTab));
  }
  if (layout === "board" || layout === "calendar") {
    const select = h("select", {
      class: fieldSelect,
      "data-layout-setting": "dropAction",
      "data-focus-key": "drop",
    });
    select.append(h("option", { value: "" }, strings.layoutNoDropAction));
    for (const d of dropChoices(ctx.children, options.dropAction)) {
      select.append(h("option", { value: d.name }, d.label));
    }
    select.value = options.dropAction ?? "";
    select.addEventListener("change", () => write(withDropAction(options, select.value)));
    out.push(h("label", { class: LABEL }, strings.layoutDropAction, select));
  }
  if (layout === "board") out.push(laneEditor(options, groups, strings, state, redraw, write));
  if (layout === "table") out.push(columnEditor(options, groups, strings, state, write));
  return out;
}

/**
 * A number field of the grid (`GRID_NUMBERS`): empty shows "Default" and removes the key; a value
 * the grid options refuse is marked invalid, its label and range shown in `problem` (a full-width
 * line after the fields), and not written.
 */
function gridNumberField(
  field: (typeof GRID_NUMBERS)[number],
  options: CardLayoutOptions,
  strings: ShellStrings,
  problem: HTMLElement,
  write: (next: CardLayoutOptions) => void,
): HTMLElement {
  const input = h("input", {
    type: "number",
    inputmode: "numeric",
    min: String(field.min),
    max: field.max === undefined ? null : String(field.max),
    step: String(field.step),
    placeholder: strings.layoutGridDefault,
    "data-layout-setting": field.key,
    "data-focus-key": field.key,
    class: cn(fieldInput, "w-28"),
  });
  const value = options[field.key];
  input.value = value === undefined ? "" : String(value);
  input.addEventListener("change", () => {
    const next = withGridNumber(options, field.key, input.value);
    if (next) {
      write(next);
      return;
    }
    input.setAttribute("aria-invalid", "true");
    input.setAttribute("aria-describedby", problem.id);
    const range =
      field.max === undefined
        ? fill(strings.layoutGridNumberProblem, { min: field.min })
        : fill(strings.layoutGridNumberRange, { min: field.min, max: field.max });
    problem.textContent = `${strings.layoutGridNumbers[field.key]}: ${range}`;
    problem.hidden = false;
  });
  return h("label", { class: LABEL }, strings.layoutGridNumbers[field.key], input);
}

/** `<optgroup>`s of `groups` appended to `select`. */
function appendGroups(select: HTMLSelectElement, groups: readonly SourceGroup[]): void {
  for (const g of groups) {
    const group = h("optgroup", { label: g.label });
    for (const o of g.options) group.append(h("option", { value: o.key }, o.label));
    select.append(group);
  }
}

/** A source setting's grouped select (`sourceChoice`) with "Custom…" and its text input. */
function sourceSelect(
  label: string,
  setting: SourceSetting,
  groups: readonly SourceGroup[],
  current: LayoutField | undefined,
  strings: ShellStrings,
  state: PickerState,
  redraw: () => void,
  onChange: (ref: LayoutField | undefined) => void,
): HTMLElement {
  const choice = sourceChoice(groups, setting, current);
  const showCustom = state.custom.has(setting) || choice.selected === CUSTOM_SOURCE;
  const select = h("select", {
    class: fieldSelect,
    "data-layout-setting": setting,
    "data-focus-key": `source:${setting}`,
  });
  select.append(h("option", { value: "" }, strings.layoutNone));
  appendGroups(select, choice.groups);
  select.append(h("option", { value: CUSTOM_SOURCE }, strings.layoutCustom));
  select.value = showCustom ? CUSTOM_SOURCE : choice.selected;
  select.addEventListener("change", () => {
    state.invalid.delete(setting);
    if (select.value === CUSTOM_SOURCE) {
      state.custom.add(setting);
      redraw();
      return;
    }
    state.custom.delete(setting);
    onChange(parseFieldText(select.value));
  });
  const wrap = h(
    "div",
    { class: "flex flex-col gap-1" },
    h("label", { class: LABEL }, label, select),
  );
  if (showCustom) {
    wrap.append(
      commitInput(
        fill(strings.layoutCustomOf, { setting: label }),
        current ? fieldText(current) : "",
        { "data-layout-custom": setting, "data-focus-key": `custom:${setting}` },
        state.invalid.has(setting),
        (text) => {
          const parsed = customSource(text);
          if (parsed) state.invalid.delete(setting);
          else state.invalid.add(setting);
          if (parsed) onChange(parsed.ref);
          else redraw();
        },
      ),
    );
  }
  return wrap;
}

/**
 * A text input committed (trimmed, when changed) on Enter or blur; a detached input never commits.
 */
function commitInput(
  label: string,
  value: string,
  attrs: Readonly<Record<string, string>>,
  invalid: boolean,
  onCommit: (text: string) => void,
): HTMLInputElement {
  const input = h("input", {
    ...attrs,
    "aria-label": label,
    "aria-invalid": invalid ? "true" : null,
    class: cn(fieldInput, "w-40"),
  });
  input.value = value;
  const commit = () => {
    if (!input.isConnected) return;
    const text = input.value.trim();
    if (text !== value) onCommit(text);
  };
  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") commit();
  });
  return input;
}

/** A text button (DS §2.9). */
function textButton(
  label: string,
  attrs: Readonly<Record<string, string | null>>,
  onClick: () => void,
  variant: keyof typeof buttonVariant = "secondary",
): HTMLButtonElement {
  const button = h(
    "button",
    { type: "button", class: cn(buttonBase, buttonVariant[variant]), ...attrs },
    label,
  );
  button.addEventListener("click", onClick);
  return button;
}

/** Move up, move down and remove buttons of entry `at` named `name` of `list`. */
function listButtons(
  list: "lane" | "column",
  name: string,
  at: number,
  count: number,
  removeLabel: string,
  strings: ShellStrings,
  onEdit: (edit: ListEdit) => void,
): HTMLElement[] {
  const up = iconButton(
    {
      icon: BUILTIN_ICONS.arrowUp,
      label: fill(strings.layoutMoveUp, { name }),
      attrs: { "data-focus-key": `${list}-up:${at}` },
      onClick: () => onEdit({ op: "move", at, by: -1 }),
    },
    undefined,
  );
  const down = iconButton(
    {
      icon: BUILTIN_ICONS.arrowDown,
      label: fill(strings.layoutMoveDown, { name }),
      attrs: { "data-focus-key": `${list}-down:${at}` },
      onClick: () => onEdit({ op: "move", at, by: 1 }),
    },
    undefined,
  );
  const remove = iconButton(
    {
      icon: BUILTIN_ICONS.x,
      label: fill(removeLabel, { name }),
      attrs: { "data-focus-key": `${list}-remove:${at}` },
      onClick: () => onEdit({ op: "remove", at }),
    },
    undefined,
  );
  if (at === 0) up.element.setAttribute("aria-disabled", "true");
  if (at === count - 1) down.element.setAttribute("aria-disabled", "true");
  return [up.element, down.element, remove.element];
}

/** The board's lanes (`laneList`). */
function laneEditor(
  options: CardLayoutOptions,
  groups: readonly SourceGroup[],
  strings: ShellStrings,
  state: PickerState,
  redraw: () => void,
  write: (next: CardLayoutOptions) => void,
): HTMLElement {
  const lanes = laneList(options, groups);
  const known = options.by ? (findSource(groups, options.by)?.values ?? []) : [];
  const rename = (text: string, at: number) => {
    if (text.trim() === laneText(lanes[at] ?? "")) return;
    const result = setLane(lanes, known, text, at, strings);
    if (!result) {
      redraw();
      return;
    }
    if ("problem" in result) {
      state.problem = result.problem;
      redraw();
      return;
    }
    state.problem = null;
    write(withLanes(options, result.lanes));
  };
  const fieldset = h(
    "fieldset",
    { "data-lane-editor": "", class: "flex basis-full flex-col gap-2" },
    h("legend", { class: "mb-1 text-xs font-medium text-foreground" }, strings.layoutLanes),
  );
  if (lanes.length > 0) {
    const list = h("ol", { class: "flex flex-col gap-1" });
    lanes.forEach((value, i) => {
      const name = laneText(value);
      list.append(
        h(
          "li",
          { "data-lane-row": name, class: "flex items-center gap-1" },
          commitInput(
            fill(strings.layoutLaneOf, { n: i + 1 }),
            name,
            { "data-focus-key": `lane:${i}` },
            false,
            (text) => rename(text, i),
          ),
          ...listButtons("lane", name, i, lanes.length, strings.layoutLaneRemove, strings, (e) => {
            if (e.op === "move" && (e.at + e.by < 0 || e.at + e.by >= lanes.length)) return;
            state.problem = null;
            state.focus = focusAfter("lane", e, lanes.length);
            write(withLanes(options, editList(lanes, e)));
          }),
        ),
      );
    });
    fieldset.append(list);
  }
  const input = h("input", {
    "data-lane-new": "",
    "data-focus-key": "lane-new",
    "aria-label": strings.layoutLaneNew,
    "aria-invalid": state.problem ? "true" : null,
    class: cn(fieldInput, "w-40"),
  });
  input.value = state.laneDraft;
  const add = textButton(strings.layoutLaneAdd, { "data-lane-add": "" }, () => {
    const result = setLane(lanes, known, input.value, undefined, strings);
    if (!result) return;
    state.focus = "lane-new";
    if ("problem" in result) {
      state.problem = result.problem;
      redraw();
      return;
    }
    state.problem = null;
    state.laneDraft = "";
    write(withLanes(options, result.lanes));
  });
  add.disabled = !input.value.trim();
  input.addEventListener("input", () => {
    state.laneDraft = input.value;
    add.disabled = !input.value.trim();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") add.click();
  });
  const row = h("div", { class: "flex items-end gap-2" }, input, add);
  if (options.lanes) {
    row.append(
      textButton(strings.layoutLanesReset, {}, () => write(withLanes(options, undefined)), "ghost"),
    );
  }
  fieldset.append(row);
  if (state.problem) {
    fieldset.append(h("p", { role: "alert", class: "text-xs text-destructive" }, state.problem));
  }
  return fieldset;
}

/** The table's columns (`columnList`); the title column has no Remove (decision 276). */
function columnEditor(
  options: CardLayoutOptions,
  groups: readonly SourceGroup[],
  strings: ShellStrings,
  state: PickerState,
  write: (next: CardLayoutOptions) => void,
): HTMLElement {
  const columns = columnList(options, groups);
  const addable = addableColumns(columns, groups);
  const commit = (next: readonly LayoutColumn[]) => write(withColumns(options, next));
  const fieldset = h(
    "fieldset",
    { "data-column-editor": "", class: "flex basis-full flex-col gap-2" },
    h("legend", { class: "mb-1 text-xs font-medium text-foreground" }, strings.layoutColumns),
  );
  if (columns.length > 0) {
    const list = h("ol", { class: "flex flex-col gap-1" });
    columns.forEach((column, i) => {
      const name = columnLabel(column, groups, strings);
      const title = isTitleColumn(column);
      const buttons = listButtons(
        "column",
        name,
        i,
        columns.length,
        strings.layoutColumnRemove,
        strings,
        (e) => {
          if (e.op === "move" && (e.at + e.by < 0 || e.at + e.by >= columns.length)) return;
          if (e.op === "remove" && title) return;
          state.focus = focusAfter("column", e, columns.length);
          commit(editList(columns, e));
        },
      );
      if (title) buttons[2]?.setAttribute("aria-disabled", "true");
      list.append(
        h(
          "li",
          { "data-column-row": fieldText(column.ref), class: "flex items-center gap-1" },
          h("span", { class: "w-40 truncate text-sm text-foreground" }, name),
          ...buttons,
        ),
      );
    });
    fieldset.append(list);
  }
  const select = h("select", {
    class: fieldSelect,
    "data-column-new": "",
    "data-focus-key": "column-new",
    "aria-label": strings.layoutColumnAdd,
  });
  select.append(h("option", { value: "" }));
  appendGroups(select, addable);
  const chosen = () => addable.flatMap((g) => g.options).find((o) => o.key === select.value);
  select.value = addable.some((g) => g.options.some((o) => o.key === state.columnPick))
    ? state.columnPick
    : "";
  const add = textButton(strings.layoutColumnAdd, { "data-column-add": "" }, () => {
    const source = chosen();
    if (!source) return;
    state.columnPick = "";
    state.focus = "column-new";
    commit([...columns, { ref: source.ref }]);
  });
  add.disabled = !chosen();
  select.addEventListener("change", () => {
    state.columnPick = select.value;
    add.disabled = !chosen();
  });
  const row = h("div", { class: "flex items-end gap-2" }, select, add);
  if (options.columns) {
    row.append(
      textButton(
        strings.layoutColumnsReset,
        {},
        () => write(withColumns(options, undefined)),
        "ghost",
      ),
    );
  }
  fieldset.append(row);
  return fieldset;
}
