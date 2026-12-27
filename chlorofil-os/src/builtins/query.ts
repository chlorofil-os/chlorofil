/**
 * The built-in `query` type (spec 02-card-types §4, 04-facts-query §3, decisions 141, 220): a query
 * view, the framework's generic answer to filtered views across the tree, with
 * framework-free DOM views on the view contract (spec 03-views §1) mounted by all shells. Its data
 * names card types and fact filters; its full view lists the matching cards of its parent's
 * subtree (`readScope: "parent"`), live through `ctx.query` / `ctx.watch`, in its saved layout with
 * its sort, group and columns (`ctx.mountLayout`, decision 155), under the filter editor (types;
 * filters on a fact or a meta field with any operator, decision 149) that saves through
 * `ctx.setData`. A tile has no `data` (spec 02-card-types §1.1), so it shows the filters in words
 * from its summary. Its icon badge is the live match count (`reads: ["query"]`, decision 161). Its
 * own summary has no facts, so its parents never count the matches twice (as a link's). Nothing
 * here reads another card's `data`. Worded by the shell's strings (`registerWordedViews`, spec
 * 05-shell §1.2); icons are inline lucide SVG (ISC licence). The views touch no DOM outside their
 * container (spec 03-views §1 rule 8).
 */
import {
  ACTIVITY_TYPE,
  APPROVALS_TYPE,
  type CardQueryResult,
  type CardTypeDef,
  type CardView,
  DEBUG_TYPE,
  type Disposable,
  DOCK_TYPE,
  type FieldRef,
  type FilterOp,
  type FullContext,
  type IconRef,
  isRefusal,
  listCardTypes,
  MAX_QUERY_LIMIT,
  META_FIELDS,
  type Refusal,
  SHORTCUTS_TYPE,
  TEMPLATES_TYPE,
  type ThumbnailContext,
  TRASH_TYPE,
} from "@/core";
import { cn } from "@/lib/cn";
import { fieldCheckbox, fieldInput, fieldSelect, tileLineClamp } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h, iconButton, iconElement, reconcile } from "@/shell-common/dom";
import { QUERY_LAYOUT_CHOICES } from "@/shell-common/layouts";
import {
  counted,
  DEFAULT_SHELL_STRINGS,
  fill,
  refusalText,
  type ShellStrings,
  typeLabel,
} from "@/shell-common/strings";
import { fitCount, tileLinesStyleOf } from "@/shell-common/tiles";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import {
  countQueryOf,
  fieldText as queryFieldText,
  filterFrom,
  filterText,
  isQueryViewData,
  layoutOf,
  OP_SIGNS,
  QUERY_TYPE,
  queryOf,
  queryText,
  type QueryViewData,
} from "./queryData";

/** The icons the query views draw, as inline lucide SVG bodies. */
const QUERY_ICONS = {
  listFilter: {
    svg: '<path d="M3 6h18"/><path d="M7 12h10"/><path d="M10 18h4"/>',
  },
  x: { svg: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>' },
} as const satisfies Record<string, IconRef>;

/** Summary text at most (spec 02-card-types §2.1). */
const SUMMARY_LENGTH = 140;

/** At most this many filters (the query schema's `where.maxItems`). */
const MAX_FILTERS = 10;

const OPS = Object.keys(OP_SIGNS) as FilterOp[];

/** The field select's value for a fact (its key comes from the Fact input). */
const FACT_FIELD = "fact";

/**
 * A thumbnail line of the filters' text (`text-sm`, 20px) and the mark's row above it (20px + 8px
 * gap).
 */
const QUERY_LINE = 20;
const QUERY_MARK = 28;

/** The class of a filter or column chip. */
const CHIP = "flex items-center gap-1 rounded-sm bg-muted py-0.5 pl-2 text-xs text-foreground";

/** The class of a label holding a caption and its control. */
const CAPTION = "flex flex-col gap-1 text-xs text-muted-foreground";

let nextId = 0;

/** A document-unique id prefix for one mounted view's label targets. */
function uniqueId(): string {
  nextId += 1;
  return `chlorofil-query-${nextId}`;
}

/** Puts `node` right after `anchor` when `show`, else takes it out of the document. */
function showAfter(anchor: Element, node: Element, show: boolean): void {
  if (!show) node.remove();
  else if (anchor.nextElementSibling !== node) anchor.after(node);
}

/** The options each select holds now, as the JSON of its `[value, text]` pairs. */
const optionKeys = new WeakMap<HTMLSelectElement, string>();

/** Sets a select's options to `[value, text]` pairs (only when they changed) and its value. */
function setOptions(
  select: HTMLSelectElement,
  options: readonly (readonly [string, string])[],
  value: string,
): void {
  const key = JSON.stringify(options);
  if (optionKeys.get(select) !== key) {
    select.replaceChildren(...options.map(([v, text]) => h("option", { value: v }, text)));
    optionKeys.set(select, key);
  }
  select.value = value;
}

/**
 * Tile: the list-filter mark and the filters in words (the summary text), clamped to the lines the
 * tile's height holds (`ctx.tile`, decision 215; without one, 4).
 */
const queryThumbnail: CardView<ThumbnailContext> = {
  mount(container, first) {
    const root = h("div", { class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" });
    root.append(iconElement(QUERY_ICONS.listFilter, undefined, 20, "text-muted-foreground"));
    let line: HTMLParagraphElement | undefined;
    const render = (ctx: ThumbnailContext) => {
      const lines = ctx.tile ? fitCount(ctx.tile.height - QUERY_MARK, QUERY_LINE) : 4;
      const text = ctx.summary.text;
      if (!text) {
        line?.remove();
        line = undefined;
        return;
      }
      if (!line) {
        line = h("p", {
          class: cn("break-words text-sm leading-5 text-card-foreground", tileLineClamp),
        });
        root.append(line);
      }
      line.setAttribute("data-query-lines", String(lines));
      for (const [name, value] of Object.entries(tileLinesStyleOf(lines))) {
        line.style.setProperty(name, value);
      }
      if (line.textContent !== text) line.textContent = text;
    };
    render(first);
    container.append(root);
    return { update: render, unmount: () => root.remove() };
  },
};

/** The field picker's value for a field: `meta:<name>`, else `fact:<key>`. */
const fieldKey = (field: FieldRef) =>
  "meta" in field ? `meta:${field.meta}` : `fact:${field.fact}`;

/** The field a picker value names, or undefined for none. */
function fieldOfKey(key: string): FieldRef | undefined {
  if (key.startsWith("meta:")) {
    const meta = META_FIELDS.find((m) => m === key.slice(5));
    return meta ? { meta } : undefined;
  }
  return key.startsWith("fact:") && key.length > 5 ? { fact: key.slice(5) } : undefined;
}

/** A part of the full view: its element, redrawn from each context. */
interface Part {
  readonly el: HTMLElement;
  readonly render: (ctx: FullContext<QueryViewData>) => void;
}

/**
 * A list of chips (`data-<attr>`), each a text with a remove button labelled by `labelOf`, kept
 * in place by `reconcile` (keyed by index and text); the caller shows the list only while it has
 * items.
 */
function chipList(
  attr: string,
  labelOf: (text: string) => string,
  onRemove: (index: number) => void,
): { readonly list: HTMLUListElement; readonly render: (texts: readonly string[]) => void } {
  const list = h("ul", { class: "flex flex-wrap gap-2" });
  const made = new Map<string, HTMLLIElement>();
  const render = (texts: readonly string[]) => {
    const keys = texts.map((text, i) => `${i}:${text}`);
    reconcile(list, keys, made, (key) => {
      const index = Number(key.slice(0, key.indexOf(":")));
      const text = key.slice(key.indexOf(":") + 1);
      return h(
        "li",
        { [`data-${attr}`]: "", class: CHIP },
        text,
        iconButton(
          { icon: QUERY_ICONS.x, size: "xs", label: labelOf(text), onClick: () => onRemove(index) },
          undefined,
        ).element,
      );
    });
  };
  return { list, render };
}

/**
 * The types to list (every registered type but the trash, templates, activity, shortcuts,
 * approvals, debug and dock types, plus any other type the data names) and the filters, with a form
 * that adds one: a fact (by key) or a meta field, an operator, and an operand typed as JSON
 * (`true`, `12`, `2026-10-01`, a comma-separated list for `in`; none for `exists`). Each change is
 * one `ctx.setData`.
 */
function queryEditor(initial: FullContext<QueryViewData>, strings: ShellStrings): Part {
  let ctx = initial;
  const id = uniqueId();
  let kind: string = FACT_FIELD;
  let op: FilterOp = "gt";
  const typeBoxes = h("div", { class: "flex flex-wrap gap-x-4 gap-y-2" });
  const typeLabels = new Map<string, HTMLLabelElement>();
  const toggle = (type: string) =>
    ctx.setData((prev) => ({
      ...prev,
      types: prev.types.includes(type)
        ? prev.types.filter((t) => t !== type)
        : [...prev.types, type],
    }));
  const filters = chipList(
    "query-filter",
    (text) => fill(strings.queryRemoveFilter, { filter: text }),
    (index) =>
      ctx.setData((prev) => ({ ...prev, where: prev.where.filter((_, i) => i !== index) })),
  );
  const kindSelect = h("select", { "aria-label": strings.queryField, class: fieldSelect });
  setOptions(
    kindSelect,
    [[FACT_FIELD, strings.queryFact], ...META_FIELDS.map((m) => [m, m] as const)],
    kind,
  );
  const factInput = h("input", {
    id: `${id}-fact`,
    class: cn(fieldInput, "w-48"),
    maxlength: 100,
  });
  const factLabel = h("label", { class: CAPTION, for: `${id}-fact` }, strings.queryFact, factInput);
  const opSelect = h("select", { "aria-label": strings.queryOp, class: fieldSelect });
  setOptions(
    opSelect,
    OPS.map((o) => [o, OP_SIGNS[o]] as const),
    op,
  );
  const valueInput = h("input", { id: `${id}-value`, class: cn(fieldInput, "w-40") });
  valueInput.value = "0";
  const valueLabel = h(
    "label",
    { class: CAPTION, for: `${id}-value` },
    strings.queryValue,
    valueInput,
  );
  const submit = textButton(strings.queryAddFilter, "secondary", { type: "submit" });
  const form = h(
    "form",
    { class: "flex flex-wrap items-end gap-2" },
    kindSelect,
    factLabel,
    opSelect,
    valueLabel,
    submit,
  );
  const filterOf = () => {
    const meta = META_FIELDS.find((m) => m === kind);
    const fact = factInput.value.trim();
    const field: FieldRef | undefined = meta !== undefined ? { meta } : fact ? { fact } : undefined;
    return field && filterFrom(field, op, valueInput.value);
  };
  const renderForm = () => {
    showAfter(kindSelect, factLabel, !META_FIELDS.some((m) => m === kind));
    showAfter(opSelect, valueLabel, op !== "exists");
    submit.disabled = !filterOf() || ctx.data.where.length >= MAX_FILTERS;
  };
  kindSelect.addEventListener("change", () => {
    kind = kindSelect.value;
    renderForm();
  });
  opSelect.addEventListener("change", () => {
    op = OPS.find((o) => o === opSelect.value) ?? "gt";
    renderForm();
  });
  factInput.addEventListener("input", renderForm);
  valueInput.addEventListener("input", renderForm);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const filter = filterOf();
    if (!filter || ctx.data.where.length >= MAX_FILTERS) return;
    if (ctx.setData((prev) => ({ ...prev, where: [...prev.where, filter] })) === true) {
      factInput.value = "";
      renderForm();
    }
  });
  const filtersLegend = h(
    "legend",
    { class: "mb-1 text-sm font-medium text-foreground" },
    strings.queryFilters,
  );
  const settings = viewSettings(initial, strings);
  const el = h(
    "div",
    { class: "flex flex-col gap-4 rounded-md border border-border p-3" },
    h(
      "fieldset",
      { class: "flex flex-col gap-2" },
      h("legend", { class: "mb-1 text-sm font-medium text-foreground" }, strings.queryTypes),
      h("p", { class: "text-xs text-muted-foreground" }, strings.queryAnyType),
      typeBoxes,
    ),
    h("fieldset", { class: "flex flex-col gap-2" }, filtersLegend, form),
    settings.el,
  );
  const render = (next: FullContext<QueryViewData>) => {
    ctx = next;
    const { types, where } = ctx.data;
    const registered = listCardTypes()
      .filter(
        (def) =>
          def.type !== TRASH_TYPE &&
          def.type !== TEMPLATES_TYPE &&
          def.type !== ACTIVITY_TYPE &&
          def.type !== SHORTCUTS_TYPE &&
          def.type !== APPROVALS_TYPE &&
          def.type !== DEBUG_TYPE &&
          def.type !== DOCK_TYPE,
      )
      .map((def) => ({ type: def.type, label: typeLabel(strings, def) }));
    const choices = [
      ...registered,
      ...types
        .filter((t) => !registered.some((r) => r.type === t))
        .map((t) => ({ type: t, label: t })),
    ];
    const labels = new Map(choices.map((c) => [c.type, c.label]));
    reconcile(
      typeBoxes,
      choices.map((c) => c.type),
      typeLabels,
      (type) => {
        const box = h("input", { type: "checkbox", class: fieldCheckbox });
        box.addEventListener("change", () => toggle(type));
        return h("label", { class: "flex items-center gap-2 text-sm text-foreground" }, box, "");
      },
    );
    for (const [type, label] of typeLabels) {
      const box = label.firstElementChild;
      if (box instanceof HTMLInputElement) box.checked = types.includes(type);
      const text = label.lastChild;
      const want = labels.get(type) ?? type;
      if (text && text.textContent !== want) text.textContent = want;
    }
    filters.render(where.map(filterText));
    showAfter(filtersLegend, filters.list, where.length > 0);
    renderForm();
    settings.render(ctx);
  };
  render(initial);
  return { el, render };
}

/**
 * The saved view's sort, group, layout and columns (spec 04-facts-query §5, decision 155), each
 * change one `ctx.setData`: sort by a field (or outline order) with its direction, group by a field
 * (or none), the layout, and table columns added by field (a fact key, or `meta:<field>`) and
 * removed as chips.
 */
function viewSettings(initial: FullContext<QueryViewData>, strings: ShellStrings): Part {
  let ctx = initial;
  const id = uniqueId();
  const sortOf = () => ctx.data.sort?.[0];
  const setSort = (key: string, dir: "asc" | "desc") =>
    ctx.setData((prev) => {
      const field = fieldOfKey(key);
      const { sort: _old, ...rest } = prev;
      return field ? { ...rest, sort: [{ ...field, dir }] } : rest;
    });
  const sortSelect = h("select", { id: `${id}-sort`, class: fieldSelect });
  sortSelect.addEventListener("change", () => setSort(sortSelect.value, sortOf()?.dir ?? "asc"));
  const sortLabel = h(
    "label",
    { class: CAPTION, for: `${id}-sort` },
    strings.querySort,
    sortSelect,
  );
  const dirSelect = h("select", {
    "aria-label": `${strings.querySort}: ${strings.querySortAsc} / ${strings.querySortDesc}`,
    class: fieldSelect,
  });
  setOptions(
    dirSelect,
    [
      ["asc", strings.querySortAsc],
      ["desc", strings.querySortDesc],
    ],
    "asc",
  );
  dirSelect.addEventListener("change", () => {
    const current = sortOf();
    setSort(current ? fieldKey(current) : "", dirSelect.value === "desc" ? "desc" : "asc");
  });
  const groupSelect = h("select", { id: `${id}-group`, class: fieldSelect });
  groupSelect.addEventListener("change", () => {
    const field = fieldOfKey(groupSelect.value);
    ctx.setData((prev) => {
      const { group: _old, ...rest } = prev;
      return field ? { ...rest, group: field } : rest;
    });
  });
  const layoutSelect = h("select", { id: `${id}-layout`, class: fieldSelect });
  setOptions(
    layoutSelect,
    QUERY_LAYOUT_CHOICES.map((name) => [name, strings.layoutNames[name]] as const),
    "list",
  );
  layoutSelect.addEventListener("change", () => {
    const next = QUERY_LAYOUT_CHOICES.find((l) => l === layoutSelect.value) ?? "list";
    ctx.setData((prev) => ({ ...prev, layout: next }));
  });
  const columns = chipList(
    "query-column",
    (text) => fill(strings.queryRemoveColumn, { column: text }),
    (index) =>
      ctx.setData((prev) => {
        const next = (prev.columns ?? []).filter((_, j) => j !== index);
        const { columns: _old, ...rest } = prev;
        return next.length > 0 ? { ...rest, columns: next } : rest;
      }),
  );
  const columnInput = h("input", {
    "aria-label": strings.queryAddColumn,
    class: cn(fieldInput, "w-48"),
    maxlength: 100,
  });
  const addButton = textButton(strings.queryAddColumn);
  const addColumn = () => {
    const text = columnInput.value.trim();
    const field = text.startsWith("meta:") ? fieldOfKey(text) : text ? { fact: text } : undefined;
    if (!field) return;
    if (ctx.setData((prev) => ({ ...prev, columns: [...(prev.columns ?? []), field] })) === true) {
      columnInput.value = "";
      addButton.disabled = true;
    }
  };
  columnInput.addEventListener("input", () => {
    addButton.disabled = !columnInput.value.trim();
  });
  columnInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") addColumn();
  });
  addButton.addEventListener("click", addColumn);
  addButton.disabled = true;
  const columnsCaption = h(
    "span",
    { class: "text-xs text-muted-foreground" },
    strings.queryColumns,
  );
  const el = h(
    "fieldset",
    { class: "flex flex-col gap-3", "data-query-view": "" },
    h("legend", { class: "sr-only" }, strings.layoutLabel),
    h(
      "div",
      { class: "flex flex-wrap items-end gap-3" },
      sortLabel,
      h("label", { class: CAPTION, for: `${id}-group` }, strings.queryGroup, groupSelect),
      h("label", { class: CAPTION, for: `${id}-layout` }, strings.layoutLabel, layoutSelect),
    ),
    h(
      "div",
      { class: "flex flex-col gap-2" },
      columnsCaption,
      h("div", { class: "flex items-end gap-2" }, columnInput, addButton),
    ),
  );
  const render = (next: FullContext<QueryViewData>) => {
    ctx = next;
    const { sort, group, layout = "list", columns: cols = [] } = ctx.data;
    const first = sort?.[0];
    const known = new Map<string, FieldRef>();
    for (const m of META_FIELDS) known.set(`meta:${m}`, { meta: m });
    for (const f of [first, group, ...cols]) if (f && "fact" in f) known.set(fieldKey(f), f);
    const choices = [...known.keys()].map((key) => [key, key.replace(/^fact:/, "")] as const);
    const sortField = first ? fieldKey(first) : "";
    setOptions(sortSelect, [["", strings.querySortNone], ...choices], sortField);
    showAfter(sortLabel, dirSelect, !!first);
    if (first) dirSelect.value = first.dir ?? "asc";
    setOptions(
      groupSelect,
      [["", strings.queryGroupNone], ...choices],
      group ? fieldKey(group) : "",
    );
    layoutSelect.value = layout;
    columns.render(cols.map(queryFieldText));
    showAfter(columnsCaption, columns.list, cols.length > 0);
  };
  render(initial);
  return { el, render };
}

/**
 * The count (a polite live line) and the matches in the saved layout (spec 03-views §3, decision
 * 155): the shell's layout of the query's matches, mounted again only when its spec changes; a
 * refusal in words instead.
 */
function queryResults(
  host: HTMLElement,
  strings: ShellStrings,
): Disposable & { readonly render: (ctx: FullContext<QueryViewData>) => void } {
  const refused = h("p", { role: "status", class: "text-sm text-destructive" });
  const status = h("p", {
    role: "status",
    "aria-live": "polite",
    class: "text-sm font-medium text-foreground",
  });
  const more = h("p", { class: "text-xs text-muted-foreground" });
  const section = h("section", { "data-query-results": "", class: "flex flex-col gap-2" }, status);
  let shown: HTMLElement | undefined;
  const show = (node: HTMLElement) => {
    if (shown === node) return;
    if (shown) shown.replaceWith(node);
    else host.append(node);
    shown = node;
  };
  let layout: { key: string; el: HTMLElement; mounted: Disposable } | undefined;
  const unmountLayout = () => {
    layout?.mounted.unmount();
    layout?.el.remove();
    layout = undefined;
  };
  const render = (ctx: FullContext<QueryViewData>) => {
    const result: CardQueryResult | Refusal = ctx.query(queryOf(ctx.data));
    if (isRefusal(result)) {
      unmountLayout();
      refused.textContent = refusalText(strings, result);
      show(refused);
      return;
    }
    show(section);
    const { items, total } = result;
    status.textContent =
      total === 0
        ? strings.queryNone
        : counted(total, strings.queryMatchesOne, strings.queryMatches);
    if (items.length > 0) {
      const spec = layoutOf(ctx.data);
      const key = JSON.stringify(spec);
      if (layout?.key !== key) {
        unmountLayout();
        const slot = h("div");
        status.after(slot);
        layout = { key, el: slot, mounted: ctx.mountLayout(slot, spec) };
      }
    } else {
      unmountLayout();
    }
    if (total > items.length) {
      more.textContent = fill(strings.queryMore, { n: total - items.length });
      section.append(more);
    } else {
      more.remove();
    }
  };
  return { render, unmount: unmountLayout };
}

/**
 * Stage: where it reads, the editor (not for a viewer, spec 06-persistence-sync §9.3), and the live
 * result list, which follows `ctx.watch` of its query. The read scope is the parent's subtree
 * (`readScope: "parent"`), named by the parent's title.
 */
function queryFull(strings: ShellStrings): CardView<FullContext<QueryViewData>> {
  return {
    mount(container, first) {
      let ctx = first;
      const scope = h("p", { class: "text-sm text-muted-foreground" });
      const root = h("div", { class: "flex max-w-3xl flex-col gap-4" }, scope);
      const results = queryResults(root, strings);
      let editor: Part | undefined;
      let watched: { key: string; off: () => void } | undefined;
      const render = () => {
        scope.textContent = fill(strings.queryIn, {
          title: ctx.path.at(-1)?.title ?? ctx.meta.title,
        });
        if (ctx.readOnly) {
          editor?.el.remove();
          editor = undefined;
        } else if (editor) {
          editor.render(ctx);
        } else {
          editor = queryEditor(ctx, strings);
          scope.after(editor.el);
        }
        const query = queryOf(ctx.data);
        const key = JSON.stringify(query);
        if (watched?.key !== key) {
          watched?.off();
          watched = { key, off: ctx.watch(query, () => results.render(ctx)) };
        }
        results.render(ctx);
      };
      render();
      container.append(root);
      return {
        update(next) {
          ctx = next;
          render();
        },
        unmount() {
          watched?.off();
          results.unmount();
          root.remove();
        },
      };
    },
  };
}

const viewsByStrings = new WeakMap<ShellStrings, ReturnType<WordedViews<QueryViewData>>>();

/** The query views worded by `strings`, made once per strings object (the shell picks them). */
const queryViews: WordedViews<QueryViewData> = (strings) => {
  let views = viewsByStrings.get(strings);
  if (!views) {
    views = { thumbnail: queryThumbnail, full: queryFull(strings) };
    viewsByStrings.set(strings, views);
  }
  return views;
};

/**
 * `{ types, where }`, both empty by default (every card of the parent's subtree), with optional
 * sort, group, layout and columns; no children. Registered with the other built-in types; an app
 * booted with `builtInTypes: false` opts in by registering `queryType` itself.
 */
export const queryType: CardTypeDef<QueryViewData> = {
  type: QUERY_TYPE,
  label: "Filtered view",
  icon: { name: "list-filter" },
  defaultData: () => ({ types: [], where: [] }),
  isValid: isQueryViewData,
  acceptsChildren: false,
  readScope: "parent",
  reads: ["query"],
  queryOf: countQueryOf,
  summarize: (data, _children, env) => {
    const text = queryText(data);
    const count = env.matches?.length ?? 0;
    const badge = { value: count >= MAX_QUERY_LIMIT ? `${MAX_QUERY_LIMIT}+` : count };
    return text ? { text: text.slice(0, SUMMARY_LENGTH), badge } : { badge };
  },
  describe: (data) => `Filtered view of ${queryText(data) || "every card"} beside it`,
  views: queryViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(queryType, queryViews);
