import { resolveRef, selectNode, type WorkspaceState } from "@/core";
import { useCommandRegistry, useWorkspace } from "@/bindings/react";
import { typeIconFor } from "@/components/typeIcon";
import { inlineTile, inlineTileState } from "@/shell-common/classes";
import { inlineTileText } from "@/shell-common/inlineTile";
import { DEFAULT_SHELL_STRINGS, type ShellStrings } from "@/shell-common/strings";

/**
 * A reference token's inline tile (spec 03-views §1.6, decision 168), what `ctx.renderTile`
 * renders: the target's type icon and live title in a shell frame (`data-chlorofil-card`), a button
 * that focuses it (`workspace.nav.focus`, so a leaf reveals in its parent); a target in a bin, gone
 * or without a grant shows that state instead, not a button.
 */
export function InlineTile({
  id,
  strings = DEFAULT_SHELL_STRINGS,
}: {
  id: string;
  strings?: ShellStrings;
}) {
  const registry = useCommandRegistry();
  const read = useWorkspace((state: WorkspaceState) => resolveRef(state, { ref: id }));
  const node = useWorkspace((state: WorkspaceState) => selectNode(state.tree, id));
  if (read.state !== "ok" || !node) {
    return (
      <span data-inline-tile={id} data-ref-state={read.state} className={inlineTileState}>
        {inlineTileText(strings, read)}
      </span>
    );
  }
  const Icon = typeIconFor(node);
  return (
    <button
      type="button"
      data-chlorofil-card={id}
      data-inline-tile={id}
      data-ref-state="ok"
      className={inlineTile}
      onClick={() => void registry.callTool("workspace.nav.focus", { cardId: id }, "ui")}
    >
      <Icon size={12} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{read.card.meta.title}</span>
    </button>
  );
}
