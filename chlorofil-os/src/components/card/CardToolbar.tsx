import { type KeyboardEvent, useMemo } from "react";
import { Check, EllipsisVertical, Maximize2, Minimize2, Plus, Share2 } from "lucide-react";
import {
  type CardId,
  type CardNode,
  type CardTypeDef,
  selectSummary,
  type WorkspaceState,
} from "@/core";
import {
  useCommandRegistry,
  useControllerSelect,
  useToolList,
  useWorkspace,
  useWorkspaceStore,
} from "@/bindings/react";
import type { CardActions } from "@/components/cardActions";
import { useFlash } from "@/components/hooks";
import { resolveIcon } from "@/components/icons";
import { IconButton, MenuButton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { type AddEntry, addEntries, templateChoices, toolbarModel } from "@/shell-common/controls";
import { cardToolbar } from "@/shell-common/classes";
import { CARD_MENU_ID, type MenuEntry } from "@/shell-common/menuEntries";
import { entrySources, toolbarEntries } from "@/shell-common/typeEntries";

interface CardToolbarProps {
  /**
   * Thumbnail: Open; full (the stage): Share and Zoom out (spec 05-shell §4.1); dock: Share, no
   * Zoom out, which would move the stage, not the docked card (spec 05-shell §1.4).
   */
  size: "thumbnail" | "full" | "dock";
  node: CardNode;
  actions: CardActions;
}

/**
 * Groups per spec 05-shell §4.1 — thumbnail: [Add] | [⋮] | [Open]; full: [Add] | [Share, ⋮] | [Zoom
 * out]; dock: [Add] | [Share, ⋮] (the dock adds Undock after it). The type's toolbar entries (spec
 * 05-shell §4.11, decision 161) follow Add as their own group: at most 3 on a full frame, the first
 * on a tile. The other card actions are in the card menu (spec 05-shell §3). A button the card
 * cannot use now is disabled with its tool's `canCall` reason as tooltip and `aria-description`
 * (decision 67a); one its type can never use (Add on a note) is left out, with its divider (67b),
 * unless the type says otherwise (67c, `isHidden`); so is Add refused with a permanent placement
 * code (`childrenClosed`, decision 95); the rules are shell-common's `toolbarModel`, shared with
 * the Web Components shell. Add lists the types the shell offers and `checkCall` accepts now
 * (`addChoices`; the toolbar follows the tool list, so the assistant type comes and goes with its
 * offer, decision 116) and is disabled with the reason when there is none (a full `maxChildren`,
 * spec 05-shell §4.2). The panel toggle and the workspace menu are shell controls, not card actions
 * (spec 05-shell §4.1). Thumbnail size uses xs buttons and tight dividers to fit the 254px header
 * box.
 */
export function CardToolbar({ size, node, actions }: CardToolbarProps) {
  const cardId = node.id;
  const compact = size === "thumbnail";
  const buttonSize = compact ? "xs" : "sm";
  const run = (fn: () => void) => (e: { stopPropagation(): void }) => {
    e.stopPropagation();
    fn();
  };
  const registry = useCommandRegistry();
  useToolList("ui");
  const { strings } = actions.config;
  const { add, share, last } = toolbarModel(registry, strings, node, size, actions.shareTool());
  const summary = useWorkspace((state) => selectSummary(state.tree, cardId));
  useWorkspace((state) => entrySources(state.tree, node.type, "toolbar"));
  const tree = useWorkspaceStore().getState().tree;
  const typed = toolbarEntries(
    registry,
    strings,
    tree,
    node,
    summary,
    size === "thumbnail" ? "thumbnail" : "full",
  ).shown;
  return (
    <div role="group" aria-label={strings.cardToolbar} className={cardToolbar(compact)}>
      {add.shown ? (
        <>
          <AddButton
            size={buttonSize}
            node={node}
            label={add.label}
            types={add.types}
            actions={actions}
            disabledReason={add.reason}
          />
          <Divider compact={compact} />
        </>
      ) : null}
      {typed.length > 0 ? (
        <>
          {typed.map((entry) => (
            <IconButton
              key={entry.key}
              size={buttonSize}
              icon={resolveIcon(entry.icon)}
              label={entry.label}
              data-type-entry={entry.tool}
              disabledReason={entry.disabledReason}
              onClick={run(() => void registry.callTool(entry.tool, entry.args, "ui"))}
            />
          ))}
          <Divider compact={compact} />
        </>
      ) : null}
      {share.shown ? (
        <ShareButton
          size={buttonSize}
          labels={[strings.share, strings.linkCopied]}
          disabledReason={share.reason}
          onShare={() => actions.shareButton(cardId)}
        />
      ) : null}
      <CardMenuButton size={buttonSize} cardId={cardId} actions={actions} />
      {last.shown ? <Divider compact={compact} /> : null}
      {!last.shown ? null : size === "thumbnail" ? (
        <IconButton
          size={buttonSize}
          icon={Maximize2}
          label={strings.open}
          disabledReason={last.reason}
          onClick={run(() => actions.open(cardId))}
        />
      ) : (
        <IconButton
          size={buttonSize}
          icon={Minimize2}
          label={strings.zoomOut}
          disabledReason={last.reason}
          onClick={run(() => actions.zoomOut())}
        />
      )}
    </div>
  );
}

/**
 * Plus (spec 05-shell §4.2; `label` names the card type's default child type, "Add card" for a
 * container). With one addable type it adds that type; with more it is a menu button (`MenuButton`,
 * APG, like the card menu: Enter, Space or Down open it on the first item, Up on the last) listing
 * the types the card accepts now, by label (`addEntries`): built-in and registered ones alike. The
 * link type is listed as `strings.linkExisting` and opens the picker, the trash as
 * `strings.trashLabel` (only while none exists); then "New from template ▸ <title>" for each
 * template that may arrive (`workspace.template.use`). Menu or direct add follows the store: `many`
 * is a subscription. `onAdd` runs with the id of the card it added (the tabs strip's new card
 * button makes that card active), never after a refused or cancelled add.
 */
export function AddButton({
  size,
  node,
  label,
  types,
  actions,
  disabledReason,
  onAdd,
}: {
  size: "xs" | "sm";
  node: CardNode;
  label: string;
  types: readonly CardTypeDef[];
  actions: CardActions;
  disabledReason: string | null;
  onAdd?: (id: CardId) => void;
}) {
  const registry = useCommandRegistry();
  const store = useWorkspaceStore();
  const manyOf = useMemo(() => {
    let last: { tree: CardNode; many: boolean } | undefined;
    return ({ tree }: WorkspaceState) => {
      if (last?.tree !== tree) {
        last = { tree, many: types.length + templateChoices(registry, node, tree).length > 1 };
      }
      return last.many;
    };
  }, [registry, node, types]);
  const many = useWorkspace(manyOf);
  const cardId = node.id;
  const allowed = () =>
    addEntries(registry, actions.config.strings, node, types, store.getState().tree);
  const add = (entry: AddEntry) => actions.add(cardId, entry, onAdd);
  /** With at most one type the card accepts now, Plus adds it (or does nothing) without a menu. */
  const activate = () => {
    const choices = allowed();
    if (choices.length > 1) return false;
    if (choices[0]) add(choices[0]);
    return true;
  };
  const entries = (): MenuEntry[] =>
    allowed().map((entry) => ({
      kind: "item",
      key: entry.type,
      label: entry.label,
      icon: entry.icon,
      onSelect: () => add(entry),
    }));
  return (
    <MenuButton menuLabel={label} entries={entries} activate={activate}>
      {(trigger) => (
        <IconButton
          ref={trigger.ref}
          size={size}
          icon={Plus}
          label={label}
          disabledReason={disabledReason}
          aria-haspopup={many ? trigger["aria-haspopup"] : undefined}
          aria-expanded={many ? trigger["aria-expanded"] : undefined}
          aria-controls={many ? trigger["aria-controls"] : undefined}
          onClick={(e) => {
            e.stopPropagation();
            trigger.onClick();
          }}
          onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => {
            if (!many) return;
            trigger.onKeyDown(e);
            if (e.defaultPrevented) e.stopPropagation();
          }}
        />
      )}
    </MenuButton>
  );
}

/**
 * `⋮` "Card actions" (spec 05-shell §4.1): a menu button for the card menu. Vertical, so it is not
 * confused with the workspace menu's `[⋯]`. Enter, Space or Down open it on the first item, Up on
 * the last.
 */
export function CardMenuButton({
  size,
  cardId,
  actions,
}: {
  size: "xs" | "sm";
  cardId: CardId;
  actions: CardActions;
}) {
  const { cardMenu } = actions;
  const expanded = useControllerSelect(cardMenu, (now) => {
    const menu = now.request;
    return menu?.cardId === cardId && menu.trigger === "button";
  });
  const open = (opener: HTMLElement, focusLast = false) =>
    actions.openMenu({ cardId, opener, trigger: "button", ...(focusLast ? { focusLast } : {}) });
  return (
    <IconButton
      size={size}
      icon={EllipsisVertical}
      label={actions.config.strings.cardActions}
      aria-haspopup="menu"
      aria-expanded={expanded}
      aria-controls={expanded ? CARD_MENU_ID : undefined}
      data-card-menu-button={cardId}
      disabledReason={actions.reason("ui.cardMenu.open", { cardId })}
      onClick={(e) => {
        e.stopPropagation();
        open(e.currentTarget);
      }}
      onKeyDown={(e: KeyboardEvent<HTMLButtonElement>) => {
        if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
        e.preventDefault();
        e.stopPropagation();
        open(e.currentTarget, e.key === "ArrowUp");
      }}
    />
  );
}

/**
 * `labels`: Share, and its "Link copied" for 2s after a successful copy (spec 06-persistence-sync
 * §9.3).
 */
function ShareButton({
  size,
  labels: [share, copiedLabel],
  disabledReason,
  onShare,
}: {
  size: "xs" | "sm";
  labels: readonly [string, string];
  disabledReason: string | null;
  onShare: () => Promise<boolean>;
}) {
  const [copied, flashCopied] = useFlash(2000);
  return (
    <IconButton
      size={size}
      disabledReason={disabledReason}
      icon={copied ? Check : Share2}
      label={copied ? copiedLabel : share}
      onClick={(e) => {
        e.stopPropagation();
        void onShare().then((ok) => {
          if (ok) flashCopied();
        });
      }}
    />
  );
}

function Divider({ compact }: { compact: boolean }) {
  return (
    <span aria-hidden="true" className={cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1")} />
  );
}
