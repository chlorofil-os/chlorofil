/**
 * The built-in `debug` type (spec 02-card-types §4, 05-shell §5.2, decisions 216, 220): this
 * device's debug modes (`DEBUG_MODES`) and a command runner as a system card, on the pattern of the
 * shortcuts card (decision 204). One card under the root, which the workspace menu's "Debug"
 * (`ui.debug.open`) focuses, creating it first when there is none; Plus and the query type picker
 * never offer it. Its full view reads the device's switches (`ctx.debug`), not its data, so its
 * data is `{}`. The tile counts the modes the device offers (a thumbnail gets no `ctx.debug`, so
 * it cannot say which are on); the full view holds a checkbox per mode (calling `ui.debug.set`)
 * with the line saying what it draws, then the command runner: a command of the registry callable
 * as the user (`ctx.debug.tools`), its arguments as a JSON object prefilled from its input schema,
 * Run (`ctx.debug.run`, caller `ui`) and the result. Framework-free, worded by the shell's
 * `strings` (spec 05-shell §1.2).
 */
import {
  type CardTypeDef,
  type CardView,
  DEBUG_MODES,
  DEBUG_TYPE,
  type DebugSwitch,
  type FullContext,
  isPlainObject,
  isRefusal,
  type JsonValue,
  type Refusal,
  type ThumbnailContext,
  type ToolDescriptor,
  type ToolResult,
} from "@/core";
import { fieldCheckbox, fieldSelect, fieldTextarea } from "@/shell-common/classes";
import { textButton } from "@/shell-common/dialog";
import { h } from "@/shell-common/dom";
import { counted, DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";
import { registerWordedViews, type WordedViews } from "@/shell-common/wordedViews";
import { drawnView, oncePerStrings } from "./drawn";

/** The debug card's data: none; the switches are the device's `ui.debugModes`. */
export type DebugData = Readonly<Record<string, never>>;

/** Tile body: how many debug modes the device offers ("2 debug modes available"). */
const debugThumbnail = (strings: ShellStrings) =>
  drawnView<ThumbnailContext>(
    () => "",
    () => ({
      el: h(
        "div",
        { "data-debug-tile": "", class: "flex h-full min-h-0 flex-col gap-2 overflow-hidden" },
        h(
          "p",
          { class: "text-xs text-muted-foreground" },
          counted(DEBUG_MODES.length, strings.debugAvailableOne, strings.debugAvailable),
        ),
      ),
    }),
  );

/**
 * A JSON value standing in for `schema`: its `const`, first `enum` value or `default`, else the
 * empty value of its `type`; an object holds its required properties.
 */
function exampleOf(schema: unknown): JsonValue {
  if (!isPlainObject(schema)) return null;
  if (schema["const"] !== undefined) return schema["const"] as JsonValue;
  if (Array.isArray(schema["enum"]) && schema["enum"].length > 0) {
    return (schema["enum"] as unknown[])[0] as JsonValue;
  }
  if (schema["default"] !== undefined) return schema["default"] as JsonValue;
  const declared: unknown = schema["type"];
  const type: unknown = Array.isArray(declared) ? (declared as unknown[])[0] : declared;
  if (type === "string") return "";
  if (type === "integer" || type === "number") {
    return typeof schema["minimum"] === "number" ? schema["minimum"] : 0;
  }
  if (type === "boolean") return false;
  if (type === "array") return [];
  if (type !== "object" && !isPlainObject(schema["properties"])) return null;
  const properties = isPlainObject(schema["properties"]) ? schema["properties"] : {};
  const required = Array.isArray(schema["required"]) ? schema["required"] : [];
  const out: Record<string, JsonValue> = {};
  for (const key of required) {
    if (typeof key === "string") out[key] = exampleOf(properties[key]);
  }
  return out;
}

/** The arguments text a command starts with: its required properties, indented. */
const argsTextOf = (tool: ToolDescriptor | undefined): string =>
  JSON.stringify(tool ? exampleOf(tool.inputSchema) : {}, null, 2);

/** What the runner shows after a run. */
interface RunOutcome {
  readonly ok: boolean;
  readonly text: string;
}

/** A run's result as the runner shows it: the structured content, else the text content. */
function outcomeOf(result: ToolResult | Refusal): RunOutcome {
  if (isRefusal(result)) return { ok: false, text: `${result.code}: ${result.reason}` };
  const text =
    result.structuredContent !== undefined
      ? JSON.stringify(result.structuredContent, null, 2)
      : result.content.map((item) => item.text).join("\n");
  return { ok: result.isError !== true, text };
}

let runnerIds = 0;

/** The registry's tools as the runner lists them, by name. */
const sortedTools = (debug: DebugSwitch): readonly ToolDescriptor[] =>
  [...debug.tools()].sort((a, b) => a.name.localeCompare(b.name));

/**
 * The command runner of the debug card's full view: `refresh` takes the next `ctx.debug` (its
 * tools listed again, the chosen command kept while it is still there); `dispose` drops a run
 * still in flight.
 */
function commandRunner(
  first: DebugSwitch,
  strings: ShellStrings,
): { el: HTMLFormElement; refresh: (debug: DebugSwitch) => void; dispose: () => void } {
  let debug = first;
  let tools = sortedTools(debug);
  let name = tools[0]?.name ?? "";
  let running = false;
  let live = true;
  runnerIds += 1;
  const commandId = `chlorofil-debug-command-${runnerIds}`;
  const argsId = `chlorofil-debug-args-${runnerIds}`;
  const toolOf = () => tools.find((t) => t.name === name);
  const select = h("select", { id: commandId, "data-debug-command": "", class: fieldSelect });
  const description = h("p", { class: "text-xs text-muted-foreground" });
  const args = h("textarea", {
    id: argsId,
    "data-debug-args": "",
    rows: 6,
    spellcheck: "false",
    class: `${fieldTextarea} font-mono text-xs`,
  });
  const run = textButton(strings.debugRun);
  run.type = "submit";
  const result = h("div", { class: "flex flex-col gap-1" });
  const form = h(
    "form",
    { "data-debug-commands": "", class: "flex flex-col gap-3" },
    h(
      "div",
      { class: "flex flex-col gap-1" },
      h("h3", { class: "text-sm font-semibold text-foreground" }, strings.debugCommands),
      h("p", { class: "text-xs text-muted-foreground" }, strings.debugCommandsHint),
    ),
    h(
      "label",
      { for: commandId, class: "text-xs font-medium text-foreground" },
      strings.debugCommand,
    ),
    select,
    h("label", { for: argsId, class: "text-xs font-medium text-foreground" }, strings.debugArgs),
    args,
    h("div", {}, run),
  );
  const show = (outcome: RunOutcome | null) => {
    if (!outcome) {
      result.remove();
      return;
    }
    result.setAttribute("data-debug-result", outcome.ok ? "ok" : "error");
    result.replaceChildren(
      h(
        "p",
        {
          class: outcome.ok
            ? "text-xs font-medium text-foreground"
            : "text-xs font-medium text-destructive",
        },
        outcome.ok ? strings.debugResultOk : strings.debugResultError,
      ),
      h(
        "pre",
        {
          class:
            "max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 font-mono text-xs text-foreground",
        },
        outcome.text,
      ),
    );
    form.append(result);
  };
  const describe = () => {
    const tool = toolOf();
    run.disabled = running || !tool;
    if (tool?.description) {
      description.textContent = tool.description;
      if (!description.isConnected) select.after(description);
    } else {
      description.remove();
    }
  };
  const listTools = () => {
    select.replaceChildren(
      ...tools.map((t) =>
        h("option", { value: t.name }, t.title ? `${t.name} — ${t.title}` : t.name),
      ),
    );
    select.value = name;
  };
  select.addEventListener("change", () => {
    name = select.value;
    args.value = argsTextOf(toolOf());
    show(null);
    describe();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    let parsed: unknown;
    try {
      parsed = JSON.parse(args.value);
    } catch {
      parsed = undefined;
    }
    if (!isPlainObject(parsed)) {
      show({ ok: false, text: strings.debugArgsNotObject });
      return;
    }
    running = true;
    describe();
    void debug
      .run(name, parsed)
      .then(
        (outcome) => {
          if (live) show(outcomeOf(outcome));
        },
        (error: unknown) => {
          if (live) show({ ok: false, text: String(error) });
        },
      )
      .finally(() => {
        running = false;
        if (live) describe();
      });
  });
  listTools();
  args.value = argsTextOf(toolOf());
  describe();
  return {
    el: form,
    refresh(next) {
      if (next === debug) return;
      debug = next;
      const fresh = sortedTools(debug);
      const same =
        fresh.length === tools.length && fresh.every((t, i) => t.name === tools[i]?.name);
      tools = fresh;
      if (!same) listTools();
      describe();
    },
    dispose: () => {
      live = false;
    },
  };
}

/**
 * The full view's content while `ctx.debug` is there: its root, the mode checkboxes, the runner.
 */
interface DrawnDebug {
  readonly el: HTMLElement;
  readonly boxes: ReadonlyMap<string, HTMLInputElement>;
  readonly runner: ReturnType<typeof commandRunner>;
}

/**
 * Full view: a checkbox per debug mode with its hint, then the command runner; nothing without
 * `ctx.debug`. A refused switch shows the device's setting again.
 */
const debugFull = (strings: ShellStrings): CardView<FullContext<DebugData>> => ({
  mount(container, first) {
    let ctx = first;
    let drawn: DrawnDebug | null = null;
    const draw = (debug: DebugSwitch): DrawnDebug => {
      const boxes = new Map<string, HTMLInputElement>();
      const modes = h("div", { class: "flex flex-col gap-4" });
      for (const mode of DEBUG_MODES) {
        const box = h("input", {
          type: "checkbox",
          "data-debug-mode": mode,
          class: `${fieldCheckbox} mt-0.5`,
        });
        box.addEventListener("change", () => {
          const current = ctx.debug;
          if (!current) return;
          if (isRefusal(current.set(mode, box.checked))) box.checked = current.modes.includes(mode);
        });
        boxes.set(mode, box);
        modes.append(
          h(
            "label",
            { class: "flex items-start gap-2 text-sm text-foreground" },
            box,
            h(
              "span",
              { class: "flex flex-col gap-1" },
              h("span", { class: "font-medium" }, strings.debugModes[mode].label),
              h("span", { class: "text-xs text-muted-foreground" }, strings.debugModes[mode].hint),
            ),
          ),
        );
      }
      const runner = commandRunner(debug, strings);
      const el = h("div", { class: "flex max-w-prose flex-col gap-6 pb-6" }, modes, runner.el);
      container.append(el);
      return { el, boxes, runner };
    };
    const render = () => {
      const debug = ctx.debug;
      if (!debug) {
        drawn?.runner.dispose();
        drawn?.el.remove();
        drawn = null;
        return;
      }
      drawn ??= draw(debug);
      for (const [mode, box] of drawn.boxes) {
        box.checked = debug.modes.some((on) => on === mode);
      }
      drawn.runner.refresh(debug);
    };
    render();
    return {
      update(next) {
        ctx = next;
        render();
      },
      unmount() {
        drawn?.runner.dispose();
        drawn?.el.remove();
        drawn = null;
      },
    };
  },
});

/** The debug views worded by `strings`, made once per strings object (the host picks them). */
export const debugViews: WordedViews<DebugData> = oncePerStrings((strings) => ({
  thumbnail: debugThumbnail(strings),
  full: debugFull(strings),
}));

/**
 * A singleton without children that stays where it is made (`canMoveOut` off) and is not copied;
 * its summary is the number of debug modes ("N debug modes"), with no facts.
 */
export const debugType: CardTypeDef<DebugData> = {
  type: DEBUG_TYPE,
  label: DEFAULT_SHELL_STRINGS.debugTitle,
  icon: { name: "bug" },
  defaultData: () => ({}),
  isValid: (data: unknown): data is DebugData =>
    isPlainObject(data) && Object.keys(data).length === 0,
  acceptsChildren: false,
  singleton: true,
  defaultCapabilities: { canMoveOut: false, canCopy: false },
  suggestTitle: () => DEFAULT_SHELL_STRINGS.debugTitle,
  summarize: () => ({
    text: counted(
      DEBUG_MODES.length,
      DEFAULT_SHELL_STRINGS.debugCountOne,
      DEFAULT_SHELL_STRINGS.debugCount,
    ),
  }),
  views: debugViews(DEFAULT_SHELL_STRINGS),
};

registerWordedViews(debugType, debugViews);
