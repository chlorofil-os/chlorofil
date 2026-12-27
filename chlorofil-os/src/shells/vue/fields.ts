/**
 * The Vue shell's runtime field form (spec 03-views §3.4, decision 166), for `FieldsForm.vue` and
 * `FieldRow.vue`, as the React shell's `FieldsForm`: the controls of shell-common/fields.ts
 * (`fieldForm`, re-read on every workspace change) and one row's commit: the typed value checked
 * against the schema first (`parseFieldInput`), then the one `workspace.card.setData` a save makes
 * (`fieldsCall`); a refusal keeps the draft and shows its message.
 */
import { computed, type ComputedRef, type Ref, ref } from "vue";
import { type CardId, selectNode } from "@/core";
import { type FieldControl, fieldForm, fieldsCall, parseFieldInput } from "@/shell-common/fields";
import { callUi } from "@/shell-common/controller";
import { resultText } from "@/shell-common/strings";
import { useTree } from "./dialogs";
import type { VueShell } from "./shell";

/** The controls of card `id`'s form; empty while no schema applies to it. */
export function useFieldsForm(shell: VueShell, id: CardId): ComputedRef<readonly FieldControl[]> {
  const tree = useTree(shell);
  return computed(() => fieldForm(tree.value, id) ?? []);
}

/** One row of the form: its shown value, the message under it and the commit. */
export interface FieldRowState {
  /** The draft while one is kept (typed, or refused), else the control's value. */
  readonly value: ComputedRef<string | boolean>;
  readonly draft: Ref<string | boolean | null>;
  readonly message: Readonly<Ref<string>>;
  /** Commits `raw` as the field's value. */
  readonly commit: (raw: string | boolean) => void;
}

/** The row of `control()` on card `cardId`. */
export function useFieldRow(
  shell: VueShell,
  cardId: CardId,
  control: () => FieldControl,
): FieldRowState {
  const { context } = shell;
  const draft = ref<string | boolean | null>(null);
  const message = ref("");
  return {
    value: computed(() => draft.value ?? control().value),
    draft,
    message,
    commit: (raw) => {
      draft.value = null;
      const node = selectNode(context.store.getState().tree, cardId);
      if (!node) return;
      const now = control();
      const parsed = parseFieldInput(now, raw, context.config.strings);
      if ("message" in parsed) {
        draft.value = raw;
        message.value = parsed.message;
        return;
      }
      const call = fieldsCall(node, { [now.field.name]: parsed.value });
      void callUi(context, call.tool, call.args).then((result) => {
        message.value = result.isError ? (resultText(context.config.strings, result) ?? "") : "";
        if (result.isError) draft.value = raw;
      });
    },
  };
}
