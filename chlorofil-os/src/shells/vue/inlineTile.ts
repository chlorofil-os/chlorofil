/**
 * A reference token's inline tile in the Vue shell (spec 03-views §1.6, decision 168), for
 * `InlineTile.vue`, as the React shell's `InlineTile`: what `ctx.renderTile` renders, the target's
 * resolution (`resolveRef`) and node read live from the store, the text it shows (shell-common
 * `inlineTileText`), its type icon and the focus a click asks (`workspace.nav.focus`, so a leaf
 * reveals in its parent).
 */
import { computed, type ComputedRef } from "vue";
import { type CardId, type IconRef, resolveRef, selectNode } from "@/core";
import { useWorkspace } from "@/bindings/vue";
import { typeIconRef } from "@/shell-common/icons";
import { inlineTileText } from "@/shell-common/inlineTile";
import type { VueShell } from "./shell";

/** What the inline tile of a target shows. */
export interface InlineTileState {
  /** The target's resolution state: `ok`, `inBin`, `missing` or `noAccess`. */
  readonly state: ComputedRef<string>;
  /** The target's live title when it resolves, else the state's wording. */
  readonly text: ComputedRef<string>;
  /** The target's type icon when it resolves and is in the tree, else null (no button). */
  readonly icon: ComputedRef<IconRef | null>;
  /** Focuses the target. */
  readonly open: () => void;
}

/** The inline tile of card `id` in `shell`. */
export function useInlineTile(shell: VueShell, id: () => CardId): InlineTileState {
  const { store, registry, config } = shell.context;
  const read = useWorkspace(store, (state) => resolveRef(state, { ref: id() }));
  const tree = useWorkspace(store, (state) => state.tree);
  const node = computed(() => selectNode(tree.value, id()));
  return {
    state: computed(() => read.value.state),
    text: computed(() => inlineTileText(config.strings, read.value)),
    icon: computed(() =>
      read.value.state === "ok" && node.value ? typeIconRef(node.value) : null,
    ),
    open: () => void registry.callTool("workspace.nav.focus", { cardId: id() }, "ui"),
  };
}
