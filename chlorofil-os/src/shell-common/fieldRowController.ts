/**
 * One control of the runtime field form (spec 03-views §3.4, decision 166): what is typed, and its
 * commit, checked against the schema and then the card's `workspace.card.setData`.
 */
import { type CardId, selectNode } from "@/core";
import { callUi, type Controller, createController, type ShellContext } from "./controller";
import { type FieldControl, fieldsCall, parseFieldInput } from "./fields";
import { resultText, type ShellConfig } from "./strings";

export interface FieldRowSnapshot {
  /** What the control shows in place of its value: typed and not committed, or refused. */
  readonly draft: string | boolean | null;
  /** Why the last commit was refused; "" without one. */
  readonly message: string;
}

export interface FieldRowController extends Controller<FieldRowSnapshot> {
  /** Typing in a text, number or date input; a date commits at once. */
  readonly input: (raw: string) => void;
  /** Leaving the input commits what was typed. */
  readonly blur: (raw: string) => void;
  readonly commit: (raw: string | boolean) => void;
}

/** The row of `control()`, the field's control now, on card `cardId`. */
export function createFieldRowController(
  shell: Pick<ShellContext, "store" | "registry"> & {
    readonly config: Pick<ShellConfig, "strings">;
  },
  cardId: CardId,
  control: () => FieldControl,
): FieldRowController {
  const { strings } = shell.config;
  const { controller, state } = createController<FieldRowSnapshot>({ draft: null, message: "" });
  const draft = (typed: string | null) => state.update((row) => ({ ...row, draft: typed }));
  const commit = (raw: string | boolean) => {
    const node = selectNode(shell.store.getState().tree, cardId);
    const now = control();
    const parsed = node && parseFieldInput(now, raw, strings);
    if (parsed && "message" in parsed) {
      state.set({ draft: raw, message: parsed.message });
      return;
    }
    draft(null);
    if (!node || !parsed) return;
    const { tool, args } = fieldsCall(node, { [now.field.name]: parsed.value });
    void callUi(shell, tool, args).then((result) => {
      if (result.isError) state.set({ draft: raw, message: resultText(strings, result) ?? "" });
      else state.update((row) => ({ ...row, message: "" }));
    });
  };
  return {
    ...controller,
    input: (raw) => {
      if (control().control === "date") commit(raw);
      else draft(raw);
    },
    blur: (raw) => {
      if (state.get().draft !== null) commit(raw);
    },
    commit,
  };
}
