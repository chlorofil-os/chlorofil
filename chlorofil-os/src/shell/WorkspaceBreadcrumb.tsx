import { useCallback, useMemo, useRef } from "react";
import { selectChildren, selectCurrentPath } from "@/core";
import { type CrumbTrail, forwardTrail } from "@/shell-common/breadcrumb";
import type { ZoomTo } from "@/shell-common/cardDrag";
import type { DragController } from "@/shell-common/dragController";
import { typeIconFor } from "@/components/typeIcon";
import { Breadcrumb } from "@/components/ui";
import { useControllerSelect, useWorkspace, useWorkspaceStore } from "@/bindings/react";
import { fill, type ShellStrings } from "@/shell-common/strings";

/**
 * The breadcrumb of the current card (spec 05-shell §2.2), shared by both layouts' bars. A crumb
 * navigates as a zoom (`navigate`, the shell's `CardActions.navigate`). Each crumb is a drop target
 * that appends the dropped card to that card (spec 03-views §4), ringed while it would; every crumb
 * but the current one is spring-loaded: a card drag resting on it zooms there (decision 192). With
 * `trail` (`chrome.crumbTrail`) it shows the forward trail (decision 186), this breadcrumb's own:
 * it starts over when the breadcrumb remounts.
 */
export function WorkspaceBreadcrumb({
  className,
  strings,
  trail: showTrail,
  drag,
  navigate,
}: {
  className?: string;
  strings: ShellStrings;
  trail: boolean;
  drag: DragController;
  navigate: ZoomTo;
}) {
  const store = useWorkspaceStore();
  const path = useWorkspace(selectCurrentPath);
  const tree = useWorkspace((state) => state.tree);
  const trail = useRef<CrumbTrail>({ end: null });
  const crumbs = useMemo(() => path.map((n) => ({ id: n.id, title: n.title })), [path]);
  const focusId = path.at(-1)?.id;
  const forward = useMemo(
    () =>
      showTrail && focusId
        ? forwardTrail(trail.current, tree, focusId).map((n) => ({ id: n.id, title: n.title }))
        : [],
    [showTrail, tree, focusId],
  );
  /** Read when a crumb menu opens, from the state at that moment. */
  const childrenOf = useCallback(
    (id: string) =>
      selectChildren(store.getState().tree, id).map((child) => ({
        id: child.id,
        title: child.title,
        icon: typeIconFor(child),
      })),
    [store],
  );
  const highlightId = useControllerSelect(drag, (now) => now.nest?.id ?? null);
  const crumbProps = useCallback(
    (id: string) => drag.crumbProps(id, focusId, navigate),
    [drag, focusId, navigate],
  );
  return (
    <Breadcrumb
      path={crumbs}
      forward={forward}
      childrenOf={childrenOf}
      onNavigate={navigate}
      label={strings.cardPath}
      hiddenLabel={strings.hiddenPath}
      showHiddenLabel={strings.showHiddenPath}
      childrenLabel={(title) => fill(strings.cardsIn, { title })}
      crumbProps={crumbProps}
      highlightId={highlightId}
      className={className}
    />
  );
}
