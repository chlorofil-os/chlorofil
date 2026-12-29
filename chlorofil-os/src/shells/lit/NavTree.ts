/**
 * One navigation panel tree (spec 05-shell §2.3; WAI-ARIA APG tree view). The last active row has
 * the tab stop, reset to the focused card's row when focus moves, which is then revealed. The
 * chevron and the hover `⋮` are for the pointer only, hidden from the accessibility tree.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { type CardId, type CardNode, type PanelSection, selectSummary, type TreeRow } from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  TREE_CONTROL_ICON,
  treeChevron,
  treeChevronSpace,
  treeList,
  treeRowMenu,
} from "@/shell-common/classes";
import type { Stop } from "@/shell-common/controller";
import { createNavTree, type NavRow, type NavTree } from "@/shell-common/navTree";
import { NAV_TREE_IDS } from "@/shell-common/tree";
import { iconSpan } from "./controls";
import { ShellElement } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { summaryBadgeOf } from "./tiles";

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
  private nav: NavTree | undefined;
  private stopList: Stop | undefined;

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
      this.nav = createNavTree(this.shell, {
        section: this.section,
        rows: () => this.rows,
        list: () => this.list(),
        setActive: (id) => {
          this.activeId = id;
        },
        activate: (id) => this.activate(id),
      });
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopList?.();
    this.stopList = undefined;
  }

  private list(): HTMLElement | null {
    return this.querySelector<HTMLElement>(":scope > [role=tree]");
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
    if (list) this.stopList ??= this.nav?.attach(list);
    if (this.revealDue) {
      this.revealDue = false;
      const focusId = this.focusId?.value;
      if (focusId !== undefined) this.nav?.reveal(focusId);
    }
  }

  private row(nav: NavTree, r: NavRow, root: CardNode): TemplateResult {
    const { iconResolver } = this.shell;
    const { id } = r;
    const inBin = r.inBin
      ? html`<span class="ml-1.5 text-xs leading-4">· ${r.inBin}</span>`
      : nothing;
    return html`<div
      role="treeitem"
      data-tree-id=${id}
      aria-level=${r.row.level}
      aria-setsize=${r.row.setSize}
      aria-posinset=${r.row.posInSet}
      aria-expanded=${r.expanded ?? nothing}
      aria-current=${r.current ?? nothing}
      aria-selected=${r.selected ?? nothing}
      title=${r.homePath}
      tabindex=${r.tabindex}
      style=${`padding-left: ${r.indent}`}
      class=${r.className}
      @click=${(event: MouseEvent) => {
        nav.click(event, id);
      }}
      @keydown=${(event: KeyboardEvent) => {
        nav.keydown(event, id);
      }}
      @contextmenu=${(event: MouseEvent) => {
        nav.contextmenu(event, id);
      }}
      @focus=${() => {
        this.activeId = id;
      }}
    >
      ${r.toggles
        ? html`<span
            aria-hidden="true"
            data-tree-chevron=""
            class=${treeChevron}
            @click=${(event: MouseEvent) => {
              nav.chevron(event, id);
            }}
            >${iconSpan(
              { name: "chevron-right" },
              TREE_CONTROL_ICON,
              cn("transition-transform", r.open && "rotate-90"),
              iconResolver,
            )}</span
          >`
        : html`<span aria-hidden="true" class=${treeChevronSpace}></span>`}
      ${iconSpan(r.icon, 16, "shrink-0 text-muted-foreground", iconResolver)}
      <span class=${cn("min-w-0 flex-1 truncate", r.inBin && "text-muted-foreground")}
        >${r.title}${inBin}</span
      >
      ${summaryBadgeOf(selectSummary(root, id))}
      <span
        aria-hidden="true"
        tabindex="-1"
        data-row-menu=""
        class=${treeRowMenu}
        @click=${(event: MouseEvent) => {
          nav.dots(event, id);
        }}
        >${iconSpan({ name: "ellipsis-vertical" }, TREE_CONTROL_ICON, "", iconResolver)}</span
      >
    </div>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const { nav } = this;
    const tree = this.tree?.value;
    const focusId = this.focusId?.value;
    if (!nav || !tree || focusId === undefined) return nothing;
    const { activeId } = this;
    const rows = nav.view({ tree, focusId, activeId, selection: this.selection?.value });
    return html`<div
      id=${NAV_TREE_IDS[this.section]}
      role="tree"
      aria-label=${this.label}
      aria-multiselectable=${nav.multiselect ? "true" : nothing}
      class=${treeList}
    >
      ${repeat(
        rows,
        (r) => r.id,
        (r) => this.row(nav, r, tree),
      )}
    </div>`;
  }
}
