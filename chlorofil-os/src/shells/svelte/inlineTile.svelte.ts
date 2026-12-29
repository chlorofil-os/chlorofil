import { type CardId, type IconRef, resolveRef, selectNode } from "@/core";
import { typeIconRef } from "@/shell-common/icons";
import { inlineTileText } from "@/shell-common/inlineTile";
import { workspaceCurrent } from "./reactive.svelte";
import type { SvelteShell } from "./shell";

/** What the inline tile of a target shows. */
interface InlineTileState {
  /** The target's resolution state: `ok`, `inBin`, `missing` or `noAccess`. */
  readonly state: string;
  /** The target's live title when it resolves, else the state's wording. */
  readonly text: string;
  /** The target's type icon when it resolves and is in the tree, else null (no button). */
  readonly icon: IconRef | null;
  /** Focuses the target; a leaf is revealed in its parent. */
  readonly open: () => void;
}

/** The inline tile of card `id`, read live from the store. */
export function useInlineTile(shell: SvelteShell, id: () => CardId): InlineTileState {
  const { store, registry, config } = shell.context;
  const state = workspaceCurrent(store, (now) => now);
  const read = $derived(resolveRef(state.current, { ref: id() }));
  const node = $derived(selectNode(state.current.tree, id()));
  const icon = $derived(read.state === "ok" && node ? typeIconRef(node) : null);
  return {
    get state() {
      return read.state;
    },
    get text() {
      return inlineTileText(config.strings, read);
    },
    get icon() {
      return icon;
    },
    open: () => void registry.callTool("workspace.nav.focus", { cardId: id() }, "ui"),
  };
}
