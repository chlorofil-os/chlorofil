import { ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type CardId, type CardNode, selectChildren, selectCurrentPath } from "@/core";
import { MenuButton } from "@/components/ui";
import {
  useControllerSelect,
  useWorkspace,
  useWorkspaceStore,
  useWorkspaceTree,
} from "@/bindings/react";
import { cn } from "@/lib/cn";
import { NATIVE_MENU_ATTR } from "@/lib/dom";
import {
  CRUMB_MENU_HEIGHT,
  crumbBase,
  crumbItems,
  crumbsOverflow,
  type CrumbTrail,
  forwardTrail,
  watchCrumbSpace,
} from "@/shell-common/breadcrumb";
import {
  crumb,
  crumbCurrent,
  crumbForward,
  crumbList,
  crumbMore,
  crumbNav,
  crumbSeparator,
} from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { fill } from "@/shell-common/strings";
import { useShellModel } from "@/state/shellModel";

/** The ring on the crumb a drop would append to. */
const HIGHLIGHT = "ring-2 ring-primary";

const NO_CARDS: readonly CardNode[] = [];

/**
 * The breadcrumb of the current card (spec 05-shell §2.2), shared by both layouts' bars. Every
 * separator is a menu of the preceding card's children; the `…` a menu of the hidden ancestors.
 * It never wraps: ancestors truncate, then fold into the `…`, fitted before paint and again when
 * the space around it changes. A crumb is a drop target and navigates as a zoom. The forward trail
 * (`chrome.crumbTrail`) starts over when the breadcrumb remounts.
 */
export function WorkspaceBreadcrumb({ className }: { className?: string }) {
  const { config, drag, navigate } = useShellModel().actions;
  const { strings, chrome } = config;
  const path = useWorkspace(selectCurrentPath);
  const tree = useWorkspaceTree();
  const trail = useRef<CrumbTrail>({ end: null });
  const current = path.at(-1);
  const focusId = current?.id;
  const forward = useMemo(
    () => (chrome.crumbTrail && focusId ? forwardTrail(trail.current, tree, focusId) : NO_CARDS),
    [chrome.crumbTrail, tree, focusId],
  );
  const highlightId = useControllerSelect(drag, (now) => now.nest?.id ?? null);
  const crumbProps = (id: CardId) => drag.crumbProps(id, focusId, navigate);
  const full = [...path, ...forward];
  const pathKey = `${full.map((c) => `${c.id}\u0000${c.title}`).join("\u0001")}\u0002${path.length}`;
  const [fold, setFold] = useState({ key: pathKey, count: 0, resized: 0 });
  const navRef = useRef<HTMLElement>(null);
  const olRef = useRef<HTMLOListElement>(null);

  const base = crumbBase(path.length);
  const folded = fold.key !== pathKey ? 0 : Math.min(fold.count, base);
  const items = crumbItems(path, base - folded);

  useLayoutEffect(() => {
    const ol = olRef.current;
    if (!ol) return;
    const overflows = crumbsOverflow(ol);
    if (folded >= base) return;
    if (overflows) setFold((f) => ({ ...f, key: pathKey, count: folded + 1 }));
  }, [folded, base, pathKey, fold.resized]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    return watchCrumbSpace(nav, () => setFold((f) => ({ ...f, count: 0, resized: f.resized + 1 })));
  }, []);

  if (!current) return null;

  /** The separator before the item whose first path index is `at`: the menu of path[at - 1]. */
  const separator = (at: number) => {
    const owner = full[at - 1];
    const onPath = full[at];
    return owner && onPath ? <CrumbMenu owner={owner} onPathId={onPath.id} /> : null;
  };

  return (
    <nav
      ref={navRef}
      aria-label={strings.cardPath}
      {...{ [NATIVE_MENU_ATTR]: "" }}
      className={cn(crumbNav, className)}
    >
      <ol ref={olRef} className={crumbList}>
        {items.map((item) => (
          <li
            key={item.kind === "crumb" ? item.crumb.id : "more"}
            className={cn(
              "flex min-w-0 items-center",
              item.kind === "more" ? "shrink-0" : "shrink-[4]",
            )}
          >
            {separator(item.at)}
            {item.kind === "more" ? (
              <MenuButton
                menuLabel={strings.hiddenPath}
                heightClass={CRUMB_MENU_HEIGHT}
                entries={() =>
                  item.hidden.map((crumb) => ({
                    kind: "item",
                    key: crumb.id,
                    label: crumb.title,
                    onSelect: () => navigate(crumb.id),
                  }))
                }
              >
                {(trigger) => (
                  <button
                    type="button"
                    {...trigger}
                    aria-label={strings.showHiddenPath}
                    title={strings.showHiddenPath}
                    className={crumbMore}
                  >
                    …
                  </button>
                )}
              </MenuButton>
            ) : (
              <button
                type="button"
                data-crumb=""
                {...crumbProps(item.crumb.id)}
                onClick={() => navigate(item.crumb.id)}
                title={item.crumb.title}
                className={cn(crumb, item.crumb.id === highlightId && HIGHLIGHT)}
              >
                {item.crumb.title}
              </button>
            )}
          </li>
        ))}
        <li className="flex min-w-0 shrink items-center">
          {separator(path.length - 1)}
          <span
            aria-current="page"
            {...crumbProps(current.id)}
            title={current.title}
            className={cn(crumbCurrent, current.id === highlightId && HIGHLIGHT)}
          >
            {current.title}
          </span>
        </li>
        {forward.map((next, i) => (
          <li key={next.id} className="flex min-w-0 shrink-[8] items-center">
            {separator(path.length + i)}
            <button
              type="button"
              {...crumbProps(next.id)}
              onClick={() => navigate(next.id)}
              title={next.title}
              className={cn(crumbForward, next.id === highlightId && HIGHLIGHT)}
            >
              {next.title}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** A separator as a menu button listing the owner's children, the one on the path checked. */
function CrumbMenu({ owner, onPathId }: { owner: CardNode; onPathId: CardId }) {
  const { config, navigate } = useShellModel().actions;
  const store = useWorkspaceStore();
  const label = fill(config.strings.cardsIn, { title: owner.title });
  return (
    <MenuButton
      menuLabel={label}
      heightClass={CRUMB_MENU_HEIGHT}
      entries={() =>
        selectChildren(store.getState().tree, owner.id).map(
          (child): MenuEntry => ({
            kind: "item",
            key: child.id,
            label: child.title,
            icon: typeIconRef(child),
            current: child.id === onPathId,
            onSelect: () => navigate(child.id),
          }),
        )
      }
    >
      {(trigger) => (
        <button
          type="button"
          {...trigger}
          aria-label={label}
          title={label}
          className={crumbSeparator}
        >
          <ChevronRight size={12} aria-hidden="true" />
        </button>
      )}
    </MenuButton>
  );
}
