/**
 * The Svelte shell's runtime field form (spec 03-views §3.4, decision 166), for
 * `FieldsForm.svelte` and `FieldRow.svelte`, as the React shell's `FieldsForm`: the controls of
 * shell-common/fields.ts (`fieldForm`, re-read on every workspace change) and one row's commit:
 * the typed value checked against the schema first (`parseFieldInput`), then the one
 * `workspace.card.setData` a save makes (`fieldsCall`); a refusal keeps the draft and shows its
 * message.
 */
import { type CardId, selectNode } from "@/core";
import { type FieldControl, fieldForm, fieldsCall, parseFieldInput } from "@/shell-common/fields";
import { callUi } from "@/shell-common/controller";
import { resultText } from "@/shell-common/strings";
import { useTree } from "./dialogs.svelte";
import type { Current } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** The controls of card `id`'s form; empty while no schema applies to it. */
export function useFieldsForm(shell: SvelteShell, id: CardId): Current<readonly FieldControl[]> {
  const tree = useTree(shell);
  const form = $derived(fieldForm(tree.current, id) ?? []);
  return {
    get current() {
      return form;
    },
  };
}

/** One row of the form: its shown value, the message under it and the commit. */
export interface FieldRowState {
  /** The draft while one is kept (typed, or refused), else the control's value. */
  readonly value: string | boolean;
  draft: string | boolean | null;
  readonly message: string;
  /** Commits `raw` as the field's value. */
  readonly commit: (raw: string | boolean) => void;
}

/** The row of `control()` on card `cardId`. */
export function useFieldRow(
  shell: SvelteShell,
  cardId: CardId,
  control: () => FieldControl,
): FieldRowState {
  const { context } = shell;
  let draft = $state<string | boolean | null>(null);
  let message = $state("");
  const value = $derived(draft ?? control().value);
  return {
    get value() {
      return value;
    },
    get draft() {
      return draft;
    },
    set draft(next) {
      draft = next;
    },
    get message() {
      return message;
    },
    commit: (raw) => {
      draft = null;
      const node = selectNode(context.store.getState().tree, cardId);
      if (!node) return;
      const now = control();
      const parsed = parseFieldInput(now, raw, context.config.strings);
      if ("message" in parsed) {
        draft = raw;
        message = parsed.message;
        return;
      }
      const call = fieldsCall(node, { [now.field.name]: parsed.value });
      void callUi(context, call.tool, call.args).then((result) => {
        message = result.isError ? (resultText(context.config.strings, result) ?? "") : "";
        if (result.isError) draft = raw;
      });
    },
  };
}
