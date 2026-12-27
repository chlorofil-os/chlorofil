/**
 * One navigation panel tree (spec 05-shell §2.3, 10-shell-conformance §3.4; WAI-ARIA APG tree
 * view), `<chlorofil-lit-nav-tree>`, as the Solid shell's `NavTree` and panel.ts `useNavTree`:
 * Pinned, Recent (flat) or Cards (the hierarchy, multi-selectable). Rows keyed by card id
 * (`repeat`), 32px (44px on coarse pointers), with the chevron (pointer-only, hidden
 * from the accessibility tree), the type icon, the title (the home path as tooltip, never a
 * number), the summary badge and the hover `⋮` (pointer-only too). One tab stop with a roving
 * tabindex (the last active row, reset to the focused card's row when focus moves; a row not shown
 * hands it to its nearest shown ancestor), the focused card's row revealed after the render and
 * `aria-current="page"`, the card moves animated (`cardMotion`). Cards toggles rows (chevron, → /
 * ←) and is multi-selectable among one parent's rows (Ctrl/Cmd/Shift+click, Space, Shift+↑/↓;
 * decision 157); Pinned shows a card in a bin muted with its suffix and reorders with
 * Alt+Shift+↑/↓ (`ui.pins.move`). A right-click, a long-press, the hover `⋮`, Shift+F10 or the
 * ContextMenu key on a row opens its card menu (on a Pinned row with Move up / Move down, spec
 * 05-shell §3). Plain keys are consumed (spec 05-shell §2.4 rule 1); other chords are left to the
 * shell.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardId,
  type CardNode,
  type PanelSection,
  selectHomePath,
  selectInBin,
  selectSummary,
  type TreeRow,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { isContextMenuKey, keepsNativeContextMenu } from "@/lib/dom";
import { cardMotion } from "@/shell-common/cardMotion";
import {
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRow,
  treeRowMenu,
} from "@/shell-common/classes";
import { callUi } from "@/shell-common/controller";
import { typeIconRef } from "@/shell-common/icons";
import { extendRowSelection, selectRow } from "@/shell-common/selectionController";
import {
  binLabel,
  NAV_TREE_IDS,
  tabbableRowId,
  treeKeyAction,
  treeRowIndent,
} from "@/shell-common/tree";
import { treeLongPress } from "@/shell-common/treeLongPress";
import { iconSpan } from "./controls";
import { ShellElement } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { summaryBadgeOf } from "./tiles";

const plain = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;

export class LitNavTree extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    section: {},
    label: {},
    rows: { attribute: false },
    activate: { attribute: false },
    activeId: { state: true },
  };

  declare shell: LitShell;
  declare section: PanelSection;
  declare label: string;
  declare rows: readonly TreeRow[];
  declare activate: (id: CardId) => void;
  declare activeId: CardId;
  private tree: WorkspaceController<CardNode> | undefined;
  private focusId: WorkspaceController<CardId> | undefined;
  private selection: WorkspaceController<readonly CardId[] | undefined> | undefined;
  private seenFocus: CardId | undefined;
  private revealDue = true;
  private stopMotion: (() => void) | undefined;
  private stopPress: (() => void) | undefined;
  private motionOn: HTMLElement | undefined;

  constructor() {
    super();
    this.rows = [];
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.tree) {
      const { store } = this.shell.context;
      this.tree = new WorkspaceController(this, store, (state) => state.tree);
      this.focusId = new WorkspaceController(this, store, (state) => state.ui.focusId);
      this.selection = new WorkspaceController(this, store, (state) => state.ui.selection);
      this.activeId = store.getState().ui.focusId;
      this.seenFocus = this.activeId;
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopMotion?.();
    this.stopMotion = undefined;
    this.stopPress?.();
    this.stopPress = undefined;
    this.motionOn = undefined;
  }

  private get multiselect(): boolean {
    return this.section === "cards";
  }

  private list(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > [role=tree]");
  }

  private rowElement(id: CardId): HTMLElement | null {
    return this.list()?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`) ?? null;
  }

  protected override willUpdate(): void {
    const focusId = this.focusId?.value;
    if (focusId !== undefined && focusId !== this.seenFocus) {
      this.seenFocus = focusId;
      this.activeId = focusId;
      this.revealDue = true;
    }
  }

  protected override updated(): void {
    const list = this.list();
    if (list && list !== this.motionOn) {
      this.stopMotion?.();
      this.stopPress?.();
      this.motionOn = list;
      this.stopMotion = cardMotion(list);
      this.stopPress = treeLongPress(list, (row, id, at) => {
        this.openMenu(row, id, at);
      });
    }
    if (this.revealDue) {
      this.revealDue = false;
      const focusId = this.focusId?.value;
      if (focusId !== undefined) this.rowElement(focusId)?.scrollIntoView({ block: "nearest" });
    }
  }

  private rowOf(id: CardId): TreeRow | undefined {
    return this.rows.find((r) => r.node.id === id);
  }

  private toggle(id: CardId, expanded: boolean): void {
    void callUi(this.shell.context, "ui.tree.setExpanded", { cardId: id, expanded });
  }

  private selectionShell() {
    return { store: this.shell.context.store, registry: this.shell.context.registry };
  }

  private readonly moveTo = (id: CardId | undefined) => {
    if (id === undefined) return;
    this.activeId = id;
    this.rowElement(id)?.focus();
  };

  private openMenu(opener: HTMLElement, id: CardId, at?: { x: number; y: number }): void {
    this.shell.actions.openMenu({
      cardId: id,
      opener,
      trigger: "context",
      ...(this.section === "pinned" ? { pinned: true } : {}),
      ...(at ? { at } : {}),
    });
  }

  private onContextmenu(event: MouseEvent, id: CardId): void {
    if (keepsNativeContextMenu(event.target) || !(event.currentTarget instanceof HTMLElement)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const at = event.button === 2 ? { x: event.clientX, y: event.clientY } : undefined;
    this.openMenu(event.currentTarget, id, at);
  }

  private onKeydown(event: KeyboardEvent, id: CardId): void {
    const row = this.rowOf(id);
    if (!row) return;
    const source = this.rows;
    if (isContextMenuKey(event) && event.currentTarget instanceof HTMLElement) {
      event.preventDefault();
      event.stopPropagation();
      this.openMenu(event.currentTarget, id);
      return;
    }
    const { key } = event;
    const vertical = key === "ArrowUp" || key === "ArrowDown";
    const shiftOnly = event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey;
    const pinned = this.section === "pinned";
    if (pinned && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey) {
      if (!vertical) return;
      const index = source.indexOf(row) + (key === "ArrowUp" ? -1 : 1);
      if (index >= 0) void callUi(this.shell.context, "ui.pins.move", { cardId: id, index });
      requestAnimationFrame(() => this.rowElement(id)?.focus());
    } else if (this.multiselect && shiftOnly && vertical) {
      extendRowSelection(
        this.selectionShell(),
        source,
        row,
        key === "ArrowUp" ? -1 : 1,
        this.moveTo,
      );
    } else if (!plain(event)) {
      return;
    } else {
      const action = treeKeyAction(source, row, key, this.multiselect);
      if (!action) return;
      if (action.kind === "move") this.moveTo(action.id);
      else if (action.kind === "toggle") this.toggle(action.id, action.expanded);
      else if (action.kind === "select") {
        selectRow(this.selectionShell(), source, action.id, "toggle");
      } else this.activate(action.id);
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private onClick(event: MouseEvent, id: CardId): void {
    const modified = event.ctrlKey || event.metaKey || event.shiftKey;
    if (this.multiselect && modified && this.rowOf(id)?.parentId !== undefined) {
      event.preventDefault();
      selectRow(this.selectionShell(), this.rows, id, event.shiftKey ? "range" : "toggle");
      return;
    }
    this.activate(id);
  }

  private onChevron(event: MouseEvent, id: CardId): void {
    event.stopPropagation();
    const expanded = this.rowOf(id)?.expanded;
    if (expanded !== undefined) this.toggle(id, !expanded);
  }

  /** A click on a row's hover `⋮`: its card menu, the row as opener. */
  private onDots(event: MouseEvent, id: CardId): void {
    event.stopPropagation();
    const row = this.rowElement(id);
    if (row) this.openMenu(row, id);
  }

  private row(r: TreeRow, root: CardNode, tabbable: CardId | undefined): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const { node, level, expanded } = r;
    const id = node.id;
    const multiselect = this.multiselect;
    const inBin =
      this.section === "pinned"
        ? binLabel(selectInBin(root, id), strings.inTrash, strings.inArchive)
        : undefined;
    const current = id === this.focusId?.value;
    const selected = multiselect ? (this.selection?.value?.includes(id) ?? false) : undefined;
    const toggles = multiselect && expanded !== undefined && r.parentId !== undefined;
    const inBinBadge = inBin
      ? html`<span class="ml-1.5 text-xs leading-4">· ${inBin}</span>`
      : nothing;
    return html`<div
      role="treeitem"
      data-tree-id=${id}
      aria-level=${level}
      aria-setsize=${r.setSize}
      aria-posinset=${r.posInSet}
      aria-expanded=${expanded === undefined ? nothing : expanded ? "true" : "false"}
      aria-current=${current ? "page" : nothing}
      aria-selected=${selected === undefined ? nothing : selected ? "true" : "false"}
      title=${selectHomePath(root, id)}
      tabindex=${id === tabbable ? 0 : -1}
      style=${`padding-left: ${String(treeRowIndent(level))}px`}
      class=${treeRow(current, selected)}
      @click=${(event: MouseEvent) => {
        this.onClick(event, id);
      }}
      @keydown=${(event: KeyboardEvent) => {
        this.onKeydown(event, id);
      }}
      @contextmenu=${(event: MouseEvent) => {
        this.onContextmenu(event, id);
      }}
      @focus=${() => {
        this.activeId = id;
      }}
    >
      ${toggles
        ? html`<span
            aria-hidden="true"
            data-tree-chevron=""
            class=${treeChevron}
            @click=${(event: MouseEvent) => {
              this.onChevron(event, id);
            }}
            >${iconSpan(
              { name: "chevron-right" },
              TREE_CONTROL_ICON,
              cn("transition-transform", expanded && "rotate-90"),
              shell.iconResolver,
            )}</span
          >`
        : html`<span aria-hidden="true" class=${treeChevronSpace}></span>`}
      ${iconSpan(typeIconRef(node), 16, "shrink-0 text-muted-foreground", shell.iconResolver)}
      <span class=${cn("min-w-0 flex-1 truncate", inBin && "text-muted-foreground")}
        >${node.title}${inBinBadge}</span
      >
      ${summaryBadgeOf(selectSummary(root, id))}
      <span
        aria-hidden="true"
        tabindex="-1"
        data-row-menu=""
        class=${treeRowMenu}
        @click=${(event: MouseEvent) => {
          this.onDots(event, id);
        }}
        >${iconSpan({ name: "ellipsis-vertical" }, TREE_CONTROL_ICON, "", shell.iconResolver)}</span
      >
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const root = this.tree?.value;
    if (!root) return nothing;
    const tabbable = tabbableRowId(this.rows, root, this.activeId);
    return html`<div
      id=${NAV_TREE_IDS[this.section]}
      role="tree"
      aria-label=${this.label}
      aria-multiselectable=${this.multiselect ? "true" : nothing}
      class=${treeList}
    >
      ${repeat(
        this.rows,
        (r) => r.node.id,
        (r) => this.row(r, root, tabbable),
      )}
    </div>`;
  }
}
