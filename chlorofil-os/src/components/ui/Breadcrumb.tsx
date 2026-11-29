import { ChevronRight } from "lucide-react";
import { type DOMAttributes, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { NATIVE_MENU_ATTR } from "@/lib/dom";
import {
  CRUMB_MENU_HEIGHT,
  crumbBase,
  crumbItems,
  crumbsOverflow,
  watchCrumbSpace,
} from "@/shell-common/breadcrumb";
import {
  crumb,
  crumbCurrent,
  crumbForward,
  crumbList,
  crumbNav,
  crumbMore,
  crumbSeparator,
} from "@/shell-common/classes";
import type { IconComponent } from "./IconButton";
import { type MenuEntry, MenuButton } from "./Menu";

export interface BreadcrumbCrumb {
  id: string;
  title: string;
}

/** One entry of a crumb menu: a child of the crumb (spec 05-shell §2.2). */
export interface BreadcrumbChild {
  readonly id: string;
  readonly title: string;
  readonly icon: IconComponent;
}

interface BreadcrumbProps {
  /** root..current. Ancestors render as buttons; the last item is the current card, plain text. */
  path: readonly BreadcrumbCrumb[];
  /** The forward trail after the current card (decision 186), shown dimmed; none by default. */
  forward?: readonly BreadcrumbCrumb[];
  /** A crumb's children in child order, for its separator's menu; called when the menu opens. */
  childrenOf: (id: string) => readonly BreadcrumbChild[];
  onNavigate: (id: string) => void;
  /** The `nav`'s name. */
  label?: string;
  /** The collapsed middle's menu name and its button's label. */
  hiddenLabel?: string;
  showHiddenLabel?: string;
  /** A crumb menu's name from its owner's title. */
  childrenLabel?: (title: string) => string;
  /** Extra handlers on every crumb, the current one included (drop targets, spec 03-views §4). */
  crumbProps?: (id: string) => DOMAttributes<HTMLElement>;
  /** The crumb shown with the accent ring (a drop's target), if any. */
  highlightId?: string | null;
  className?: string | undefined;
}

/** The ring on a highlighted crumb. */
const HIGHLIGHT = "ring-2 ring-primary";

const cardsIn = (title: string) => `Cards in ${title}`;

/**
 * The card path (spec 05-shell §2.2). Every separator is a crumb menu of the preceding card's
 * children (a sibling switcher for the level after it); the `…` is a menu of the hidden ancestors.
 * Never wraps: crumbs truncate to min(text, 3rem), ancestors first, then fold into the `…`, fitted
 * before paint and re-fitted when the space around the path changes. Anything left over is clipped,
 * so the path never draws over the title or pushes the toolbar out (spec 05-shell §1.2). The
 * browser's own context menu stays (spec 05-shell §3). Every crumb (not the separators or the `…`)
 * takes `crumbProps`.
 */
export function Breadcrumb({
  path,
  forward = [],
  childrenOf,
  onNavigate,
  label = "Card path",
  hiddenLabel = "Hidden path",
  showHiddenLabel = "Show hidden path",
  childrenLabel = cardsIn,
  crumbProps,
  highlightId = null,
  className,
}: BreadcrumbProps) {
  const current = path.at(-1);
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
    if (!owner || !onPath) return null;
    return (
      <CrumbMenu
        owner={owner}
        onPathId={onPath.id}
        childrenOf={childrenOf}
        childrenLabel={childrenLabel}
        onNavigate={onNavigate}
      />
    );
  };

  return (
    <nav
      ref={navRef}
      aria-label={label}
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
                menuLabel={hiddenLabel}
                heightClass={CRUMB_MENU_HEIGHT}
                entries={() =>
                  item.hidden.map((crumb) => ({
                    kind: "item",
                    key: crumb.id,
                    label: crumb.title,
                    onSelect: () => onNavigate(crumb.id),
                  }))
                }
              >
                {(trigger) => (
                  <button
                    type="button"
                    {...trigger}
                    aria-label={showHiddenLabel}
                    title={showHiddenLabel}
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
                {...crumbProps?.(item.crumb.id)}
                onClick={() => onNavigate(item.crumb.id)}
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
            {...crumbProps?.(current.id)}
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
              {...crumbProps?.(next.id)}
              onClick={() => onNavigate(next.id)}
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

/**
 * A separator as a menu button (spec 05-shell §2.2): `ChevronRight` (12) on a 28×28 target, listing
 * the owner's children; the one on the current path is checked and `aria-current`.
 */
function CrumbMenu({
  owner,
  onPathId,
  childrenOf,
  childrenLabel,
  onNavigate,
}: {
  owner: BreadcrumbCrumb;
  onPathId: string;
  childrenOf: (id: string) => readonly BreadcrumbChild[];
  childrenLabel: (title: string) => string;
  onNavigate: (id: string) => void;
}) {
  const label = childrenLabel(owner.title);
  return (
    <MenuButton
      menuLabel={label}
      heightClass={CRUMB_MENU_HEIGHT}
      entries={() =>
        childrenOf(owner.id).map(
          (child): MenuEntry => ({
            kind: "item",
            key: child.id,
            label: child.title,
            icon: child.icon,
            current: child.id === onPathId,
            onSelect: () => onNavigate(child.id),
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
