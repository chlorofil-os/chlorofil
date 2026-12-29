/**
 * The built-in `debug` type (spec 02-card-types §4, 05-shell §5.2): this device's debug modes and a
 * command runner as a system card, opened by the workspace menu's "Debug". Its full view reads the
 * device's switches (`ctx.debug`), not its data.
 */
import {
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
import type { WordedViews } from "@/shell-common/wordedViews";
import { drawnView, type NoData, oncePerStrings, systemCard } from "./drawn";

/**
 * How many debug modes the device offers; a thumbnail gets no `ctx.debug`, so it cannot say which
 * are on.
 */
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

/** The arguments a command starts with: its required properties. */
const argsTextOf = (tool: ToolDescriptor | undefined): string =>
  JSON.stringify(tool ? exampleOf(tool.inputSchema) : {}, null, 2);

interface RunOutcome {
  readonly ok: boolean;
  readonly text: string;
}

/** The structured content, else the text content. */
function outcomeOf(result: ToolResult | Refusal): RunOutcome {
  if (isRefusal(result)) return { ok: false, text: `${result.code}: ${result.reason}` };
  const text =
    result.structuredContent !== undefined
      ? JSON.stringify(result.structuredContent, null, 2)
      : result.content.map((item) => item.text).join("\n");
  return { ok: result.isError !== true, text };
}

let runnerIds = 0;

const sortedTools = (debug: DebugSwitch): readonly ToolDescriptor[] =>
  [...debug.tools()].sort((a, b) => a.name.localeCompare(b.name));

/**
 * `refresh` lists the tools of the next `ctx.debug` again and keeps the chosen command while it is
 * still there; `dispose` drops a run still in flight.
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

interface DrawnDebug {
  readonly el: HTMLElement;
  readonly boxes: ReadonlyMap<string, HTMLInputElement>;
  readonly runner: ReturnType<typeof commandRunner>;
}

/**
 * Full view: a checkbox per debug mode, then the command runner. A refused switch shows the
 * device's setting again.
 */
const debugFull = (strings: ShellStrings): CardView<FullContext<NoData>> => ({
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

const debugViews: WordedViews<NoData> = oncePerStrings((strings) => ({
  thumbnail: debugThumbnail(strings),
  full: debugFull(strings),
}));

export const debugType = systemCard(
  { type: DEBUG_TYPE, label: DEFAULT_SHELL_STRINGS.debugTitle, icon: { name: "bug" } },
  debugViews,
  () => ({
    text: counted(
      DEBUG_MODES.length,
      DEFAULT_SHELL_STRINGS.debugCountOne,
      DEFAULT_SHELL_STRINGS.debugCount,
    ),
  }),
);
