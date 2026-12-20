import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check, Copy } from "lucide-react";
import type { CardId, CardNode } from "@/core";
import { useCapabilities } from "@/bindings/react";
import { copyText } from "@/core/browser/history";
import { CardLeading } from "@/components/card/CardLeading";
import { CardToolbar } from "@/components/card/CardToolbar";
import type { CardActions } from "@/components/cardActions";
import { useFlash, useLatest, useTitleBinding } from "@/components/hooks";
import { typeIconFor } from "@/components/typeIcon";
import { cn } from "@/lib/cn";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { keepsNativeContextMenu, remPx } from "@/lib/dom";
import { EditableText, IconButton } from "@/components/ui";
import {
  type ShellStrings,
  showsCardId,
  showsCardIdLine,
  shownNumber,
} from "@/shell-common/strings";

interface CardTitleBarProps {
  node: CardNode;
  number: string;
  headingId: string;
  actions: CardActions;
  /** Layout `cards`: panel toggle and breadcrumb, before the type icon (spec 05-shell §1.2). */
  leading?: ReactNode;
  /** Layout `cards`: the workspace menu, after the toolbar (spec 05-shell §1.2). */
  trailing?: ReactNode;
  /**
   * The title's heading level: 1 on the stage, 2 in the dock (spec 05-shell §1.4), where the bar is
   * one row (the title truncates) and the toolbar has no stage navigation.
   */
  level?: 1 | 2;
}

/** Below these widths the breadcrumb and the title column stop sharing a row (layout `cards`). */
const PATH_MIN_REM = 24;
const TITLE_MIN_REM = 8;

/**
 * Shell-owned title bar of the full-size card frame (spec 02-card-types §1 "Full"), the same for
 * every card, root included: type icon, number, H1 (H2 in the dock) editable title, the UUID line
 * under it only with `chrome.cardIdLine` (off by default, decision 182), toolbar; the number and
 * the UUID only where the shell's `chrome` and the type's `display` allow (spec 05-shell §4.1).
 * Wraps instead of overlapping: in `cards` the breadcrumb takes a row of its own when it cannot
 * share one with the title column, and the toolbar wraps under the title when it does not fit. The
 * H1 takes keyboard focus after a zoom (spec 05-shell §2.1). A right-click opens the card menu
 * (spec 05-shell §3), except on the breadcrumb and an edited title.
 */
export function CardTitleBar({
  node,
  number,
  headingId,
  actions,
  leading,
  trailing,
  level = 1,
}: CardTitleBarProps) {
  const Heading = level === 1 ? "h1" : "h2";
  const docked = level === 2;
  const { config } = actions;
  const caps = useCapabilities(node);
  const withId = showsCardId(config, node);
  const titleRef = useTitleBinding(actions, node.id);
  const headerRef = useRef<HTMLElement>(null);
  const stacked = useStackedPath(headerRef, !!leading);
  return (
    <header
      ref={headerRef}
      {...(docked ? {} : { [ZOOM_SWAP_ATTR]: "stage-bar" })}
      className={cn(
        "flex shrink-0 items-center border-b border-border bg-card py-3",
        docked ? "gap-2 px-3" : "flex-wrap gap-x-3 gap-y-2 px-4",
      )}
      onContextMenu={(e) => {
        if (keepsNativeContextMenu(e.target)) return;
        e.preventDefault();
        const at = e.button === 2 ? { at: { x: e.clientX, y: e.clientY } } : {};
        actions.openMenu({ cardId: node.id, opener: e.currentTarget, trigger: "context", ...at });
      }}
    >
      {leading ? (
        <div
          className={cn(
            "flex min-w-0 items-center gap-3",
            stacked ? "flex-[1_1_100%]" : "max-w-max flex-[1_1_24rem]",
          )}
        >
          {leading}
        </div>
      ) : null}
      <CardLeading
        Icon={typeIconFor(node)}
        number={shownNumber(config, node, number)}
        uid={withId ? node.id : undefined}
        cardId={node.id}
        fixed
      />
      <div data-title-column="" className={docked ? "min-w-0 flex-1" : "min-w-32 flex-[1_1_8rem]"}>
        <Heading id={headingId} tabIndex={-1} className="min-w-0 focus:outline-none">
          <EditableText
            key={node.id}
            ref={titleRef}
            value={node.title}
            onChange={(title) => actions.rename(node.id, title)}
            editable={caps.canRename}
            label={config.strings.titleLabel}
            hint={config.strings.clickToRename}
            className={level === 1 ? "text-2xl font-semibold" : "text-lg font-semibold"}
          />
        </Heading>
        {showsCardIdLine(config, node) ? <CardUuid id={node.id} strings={config.strings} /> : null}
      </div>
      <CardToolbar size={docked ? "dock" : "full"} node={node} actions={actions} />
      {trailing}
    </header>
  );
}

/**
 * Whether the bar is too narrow for one row: the breadcrumb at 24rem, the title column at 8rem and
 * every other item at its own (fixed) width, plus gaps. Content-independent, so it never flips
 * because of what the breadcrumb or title shows.
 */
function useStackedPath(headerRef: RefObject<HTMLElement>, enabled: boolean): boolean {
  const [stacked, setStacked] = useState(false);
  const check = () => {
    const header = headerRef.current;
    if (!header || !enabled) {
      setStacked(false);
      return;
    }
    const cs = getComputedStyle(header);
    const rem = remPx();
    const avail = header.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const items = [...header.children];
    let need = (parseFloat(cs.columnGap) || 0) * (items.length - 1);
    items.forEach((el, i) => {
      if (i === 0) need += PATH_MIN_REM * rem;
      else if (el.hasAttribute("data-title-column")) need += TITLE_MIN_REM * rem;
      else need += el.getBoundingClientRect().width;
    });
    setStacked(need > avail + 0.5);
  };
  const checkRef = useLatest(check);
  useLayoutEffect(check);
  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const observer = new ResizeObserver(() => checkRef.current());
    observer.observe(header);
    return () => observer.disconnect();
  }, [headerRef, checkRef]);
  return stacked;
}

/**
 * The UUID, shown once at full size: monospace, truncated, with a copy button (spec 02-card-types
 * §1). Text, never an accessible name (spec 05-shell §6.1).
 */
function CardUuid({ id, strings }: { id: CardId; strings: ShellStrings }) {
  const [copied, flashCopied] = useFlash(2000);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <span
        data-card-uuid=""
        title={id}
        className="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
      >
        {id}
      </span>
      <IconButton
        size="xs"
        icon={copied ? Check : Copy}
        label={copied ? strings.idCopied : strings.copyId}
        className="shrink-0"
        onClick={() => {
          void copyText(id).then((ok) => {
            if (ok) flashCopied();
          });
        }}
      />
    </div>
  );
}
