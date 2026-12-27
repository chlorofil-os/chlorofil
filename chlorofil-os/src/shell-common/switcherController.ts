/**
 * The quick switcher and command palette's controller (spec 05-shell §2.7, §7, plan decisions 222,
 * 229), for every shell, on the rules of shell-common/switcher.ts: whether it is open, the query
 * and its `workspace.search` hits, the groups of rows and the active one, the keys of the list
 * (ArrowDown, ArrowUp, Enter), choosing a card or a command, the form for a command's remaining
 * required arguments, and the "N results" announcement after typing stops. A shell renders the
 * snapshot, forwards its input, key, hover and click events and moves keyboard focus where the
 * controller asks through `SwitcherPage`.
 */
import {
  type CardId,
  type JsonValue,
  type PaletteCommand,
  SEARCH_LIMIT,
  type WorkspacesStore,
} from "@/core";
import { EMPTY_WATCHES, type WatchState } from "@/core/notifications";
import {
  callUi,
  type Controller,
  createController,
  follow,
  type ShellContext,
  type Stop,
} from "./controller";
import { fill, resultText } from "./strings";
import {
  argOf,
  commandQuery,
  type FormState,
  formFor,
  type Group,
  type Hits,
  hitsOf,
  NO_HITS,
  type Option,
  switcherCommands,
  switcherGroups,
} from "./switcher";
import { tenantChoices } from "./tenancy";

/** "N results" is announced this long after typing stops (spec 05-shell §2.7). */
export const ANNOUNCE_MS = 500;

/** What the switcher's dialog shows. */
export interface SwitcherSnapshot {
  readonly open: boolean;
  /** Counts the times it opened: a shell builds its dialog anew when it changes. */
  readonly session: number;
  readonly query: string;
  /** The non-empty groups of rows, in order. */
  readonly groups: readonly Group[];
  /** The rows of `groups` in one list: what `activeIndex` and `choose` index. */
  readonly options: readonly Option[];
  /** The active row's index in `options`; -1 when there is none. */
  readonly activeIndex: number;
  /** What the empty list says; null while there are rows. */
  readonly hint: string | null;
  /** The argument form in place of the list; null while the list shows. */
  readonly form: FormState | null;
  /** The polite live region's text. */
  readonly announcement: string;
}

/** The shell's page, as the switcher needs it. */
export interface SwitcherPage {
  /** Runs `run` in the next frame (`requestAnimationFrame`). */
  readonly frame: (run: () => void) => void;
  /** Keyboard focus to the stage card's heading. */
  readonly focusStage: () => void;
  /** Keyboard focus is nowhere. */
  readonly focusLost: () => boolean;
}

export interface SwitcherOptions {
  readonly page: SwitcherPage;
  /** The backend's card watches (the Watch commands); absent without a backend. */
  readonly watches?:
    | { readonly get: () => WatchState; readonly subscribe: (listener: () => void) => Stop }
    | undefined;
  /** More than one workspace (decision 108): the root store, for the switch and New commands. */
  readonly workspaces?: Pick<WorkspacesStore, "getState" | "subscribe"> | undefined;
  /**
   * Focuses a card as a zoom (the stage controller's `navigate`); absent: `workspace.nav.focus`.
   */
  readonly navigate?: (id: CardId) => void;
  /**
   * The shell's delete and empty-trash confirmations (spec 05-shell §4.6), which the palette's
   * Delete and Empty trash run; absent: those commands are not offered (a destructive tool never
   * runs unconfirmed from here).
   */
  readonly requestDelete?: (id: CardId) => void;
  readonly requestEmptyTrash?: () => void;
  /** The shell's rename entry point; absent: `ui.card.beginRename`. */
  readonly beginRename?: (id: CardId) => void;
  /** The shell's template entry point; absent: `workspace.template.use`. */
  readonly useTemplate?: (templateId: string, parentId: CardId) => void;
}

export interface SwitcherController extends Controller<SwitcherSnapshot> {
  /** Opens with `query` typed in; an open switcher starts over (a new `session`). */
  readonly open: (query: string) => void;
  /** Closes without moving focus: the shell's dismissal (Escape, the backdrop) returns it. */
  readonly close: () => void;
  /** The input's text changed: searches again, the first row becomes active. */
  readonly setQuery: (query: string) => void;
  /** Row `index` becomes active (the pointer moved over it). */
  readonly setActive: (index: number) => void;
  /**
   * A key in the input: ArrowDown and ArrowUp move the active row and wrap, Enter chooses it.
   * True when the key is the switcher's: the shell prevents its default.
   */
  readonly key: (key: string) => boolean;
  /**
   * Chooses a row: a card closes the switcher and is focused, then the stage heading takes
   * keyboard focus; a command runs once the dialog is gone, or opens its argument form.
   */
  readonly choose: (option: Option) => void;
  /** A form field's raw value changed: its message and the tool's error clear. */
  readonly setField: (name: string, value: string | boolean) => void;
  /**
   * Runs the form's command when every field has a value the tool takes, else returns the name of
   * the first field with a message (the shell focuses it). A tool error stays on the form.
   */
  readonly run: () => string | undefined;
  /** From the form back to the list. */
  readonly back: () => void;
}

export function createSwitcherController(
  shell: ShellContext,
  options: SwitcherOptions,
): SwitcherController {
  const { store, registry, config } = shell;
  const { strings } = config;
  const { page, watches, workspaces } = options;

  let open = false;
  let session = 0;
  let query = "";
  let hits: Hits = NO_HITS;
  let active = 0;
  let form: FormState | null = null;
  let announcement = "";
  let groups: readonly Group[] = [];
  let rows: readonly Option[] = [];
  let hint: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let armed: string | null = null;

  const disarm = () => {
    clearTimeout(timer);
    armed = null;
  };

  const { controller, state } = createController<SwitcherSnapshot>(closed(), () => [
    follow(
      store,
      (workspace) => workspace,
      () => refresh(),
    ),
    registry.onListChanged(refresh),
    ...(watches ? [watches.subscribe(refresh)] : []),
    ...(workspaces ? [workspaces.subscribe(refresh)] : []),
    disarm,
  ]);

  function closed(): SwitcherSnapshot {
    return {
      open: false,
      session,
      query: "",
      groups: [],
      options: [],
      activeIndex: -1,
      hint: null,
      form: null,
      announcement: "",
    };
  }

  /**
   * A registry call (caller `ui`), so every caller shares one ranking; the result is read through
   * the tool's output schema.
   */
  const search = (text: string): Hits => {
    if (!text.trim() || commandQuery(text) !== undefined) return NO_HITS;
    const args = { query: text, limit: SEARCH_LIMIT, content: true };
    return hitsOf(registry.callToolSync("workspace.search", args, "ui"));
  };

  const hidden = (option: Option) =>
    option.kind === "command" &&
    ((option.command.tool === "workspace.card.delete" && !options.requestDelete) ||
      (option.command.tool === "workspace.trash.empty" && !options.requestEmptyTrash));

  /** The groups, rows and hint for the query, the hits and the workspace as they are now. */
  const derive = () => {
    const workspace = store.getState();
    const directory = workspaces?.getState();
    const commands =
      registry.listTools("ui").length === 0
        ? []
        : switcherCommands(
            registry,
            workspace,
            query,
            shell.layout,
            config,
            watches?.get() ?? EMPTY_WATCHES,
            directory && {
              directory: directory.directory,
              activeId: directory.active,
              tenants: tenantChoices(directory),
            },
          );
    groups = switcherGroups({
      query,
      hits,
      commands,
      tree: workspace.tree,
      focusId: workspace.ui.focusId,
      recent: workspace.ui.recent,
      pinned: workspace.ui.pinned,
      strings,
    })
      .map((group) => ({ ...group, options: group.options.filter((o) => !hidden(o)) }))
      .filter((group) => group.options.length > 0);
    rows = groups.flatMap((group) => group.options);
    if (active >= rows.length) active = Math.max(0, rows.length - 1);
    hint =
      rows.length > 0
        ? null
        : !query.trim()
          ? strings.searchHint
          : commandQuery(query) === undefined
            ? strings.noTitleMatches
            : strings.noCommandsMatch;
  };

  /**
   * Publishes the state and arms the announcement: "N results" `ANNOUNCE_MS` after the query or
   * the number of rows last changed, while there is a query and no form.
   */
  const emit = () => {
    if (!open) {
      disarm();
      if (state.get().open || state.get().session !== session) state.set(closed());
      return;
    }
    state.set({
      open,
      session,
      query,
      groups,
      options: rows,
      activeIndex: rows.length === 0 ? -1 : active,
      hint,
      form,
      announcement,
    });
    const n = rows.length;
    const key = query.trim() !== "" && !form ? `${String(n)}\n${query}` : null;
    if (key === armed) return;
    disarm();
    armed = key;
    if (key === null) return;
    timer = setTimeout(() => {
      announcement = n === 1 ? strings.resultCountOne : fill(strings.resultCount, { n });
      emit();
    }, ANNOUNCE_MS);
  };

  function refresh(): void {
    if (!open || form) return;
    derive();
    emit();
  }

  const close = () => {
    if (!open) return;
    open = false;
    form = null;
    emit();
  };

  /**
   * Closes, then runs `run` once the dialog is gone, so a dialog or menu it opens keeps its focus;
   * the stage heading takes focus if nothing else has it.
   */
  const closeThen = (run?: () => void) => {
    close();
    page.frame(() => {
      run?.();
      page.frame(() => {
        if (page.focusLost()) page.focusStage();
      });
    });
  };

  const runCommand = ({ tool, args }: PaletteCommand) => {
    const { focusId } = store.getState().ui;
    const cardId = typeof args["cardId"] === "string" ? args["cardId"] : focusId;
    const { templateId, parentId } = args;
    if (tool === "workspace.card.delete") closeThen(() => options.requestDelete?.(cardId));
    else if (tool === "workspace.trash.empty") closeThen(() => options.requestEmptyTrash?.());
    else if (tool === "workspace.card.rename") {
      const rename =
        options.beginRename ??
        ((id: CardId) => void callUi(shell, "ui.card.beginRename", { cardId: id }));
      closeThen(() => rename(cardId));
    } else if (tool === "workspace.template.use" && options.useTemplate) {
      const use = options.useTemplate;
      if (typeof templateId === "string" && typeof parentId === "string")
        closeThen(() => use(templateId, parentId));
    } else closeThen(() => void callUi(shell, tool, args));
  };

  const choose = (option: Option) => {
    if (!open) return;
    if (option.kind === "command") {
      const { command } = option;
      if (command.fields.length === 0 || command.tool === "workspace.card.rename") {
        runCommand(command);
        return;
      }
      announcement = "";
      form = formFor(command);
      emit();
      return;
    }
    close();
    if (options.navigate) options.navigate(option.node.id);
    else void callUi(shell, "workspace.nav.focus", { cardId: option.node.id });
    page.frame(page.focusStage);
  };

  return {
    ...controller,
    open: (text) => {
      disarm();
      open = true;
      session += 1;
      query = text;
      hits = search(text);
      active = 0;
      form = null;
      announcement = "";
      derive();
      emit();
    },
    close,
    setQuery: (text) => {
      if (!open) return;
      query = text;
      hits = search(text);
      active = 0;
      derive();
      emit();
    },
    setActive: (index) => {
      if (!open || index === active || index < 0 || index >= rows.length) return;
      active = index;
      emit();
    },
    key: (key) => {
      if (!open || form) return false;
      if (key === "ArrowDown" || key === "ArrowUp") {
        const n = rows.length;
        if (n > 0) {
          active = (active + (key === "ArrowDown" ? 1 : -1) + n) % n;
          emit();
        }
        return true;
      }
      if (key !== "Enter") return false;
      const option = rows[active];
      if (option) choose(option);
      return true;
    },
    choose,
    setField: (name, value) => {
      if (!form) return;
      const { [name]: _cleared, ...invalid } = form.invalid;
      form = { ...form, values: { ...form.values, [name]: value }, invalid, error: null };
      emit();
    },
    run: () => {
      if (!form) return undefined;
      const current = form;
      const ran = session;
      const args: Record<string, JsonValue> = { ...current.command.args };
      const problems: Record<string, string> = {};
      for (const field of current.command.fields) {
        const result = argOf(field, current.values[field.name], strings);
        if ("message" in result) problems[field.name] = result.message;
        else args[field.name] = result.value;
      }
      const first = current.command.fields.find((f) => problems[f.name] !== undefined);
      if (first) {
        form = { ...current, invalid: problems, error: null };
        emit();
        return first.name;
      }
      void callUi(shell, current.command.tool, args).then((result) => {
        if (session !== ran) return;
        if (!result.isError) closeThen();
        else if (form?.command === current.command) {
          form = { ...form, error: resultText(strings, result) ?? strings.commandFailed };
          emit();
        }
      });
      return undefined;
    },
    back: () => {
      if (!open || !form) return;
      form = null;
      derive();
      emit();
    },
  };
}
