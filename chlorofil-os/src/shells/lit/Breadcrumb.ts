/**
 * The card path (spec 05-shell §2.2, 10-shell-conformance §3.4 "Card path"),
 * `<chlorofil-lit-breadcrumb>`, as the Solid shell's `Breadcrumb`, `CrumbMenu` and crumbs.ts:
 * root .. current, ancestors as buttons (`data-crumb`), the current card as text
 * (`aria-current="page"`), with `chrome.crumbTrail` the forward trail after it dimmed (decision
 * 186). Every separator is a crumb menu of the preceding card's
 * children in child order with their type icons, the one on the path checked and
 * `aria-current="true"`, focused when it opens. Folded ancestors sit in a `…` menu of the hidden
 * path (shell-common/breadcrumb.ts: five items at most, then one more folded while the row
 * overflows, re-fitted after each render and when the space around it changes). Never wraps. A
 * crumb navigates as a zoom. The browser keeps its own context menu here. Each crumb is a drop
 * target that appends the dropped card to its card (spec 03-views §4), ringed while a drop would,
 * and springs to it after a rest (decision 192, drag.ts `crumbDrop`).
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { repeat } from "lit/directives/repeat.js";
import { type CardNode, selectChildren, selectCurrentPath } from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { NATIVE_MENU_ATTR } from "@/lib/dom";
import {
  CRUMB_MENU_HEIGHT,
  type CrumbItem,
  type CrumbTrail,
  crumbBase,
  crumbItems,
  crumbsOverflow,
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
  nestRing,
} from "@/shell-common/classes";
import type { DragSnapshot } from "@/shell-common/dragController";
import { typeIconRef } from "@/shell-common/icons";
import type { MenuEntry } from "@/shell-common/menuEntries";
import { fill } from "@/shell-common/strings";
import { definedAttrs, iconSpan } from "./controls";
import { crumbDrop } from "./drag";
import { attrs, ShellElement, text } from "./element";
import { MenuButton, popupMenu } from "./menu";
import type { LitShell } from "./shell";

/** A crumb: a card on the path or the trail. */
interface Crumb {
  readonly id: string;
  readonly title: string;
}

/**
 * The crumb menu before the item at a path index: whose children it lists, which is on the path.
 */
interface CrumbOwner {
  readonly owner: Crumb;
  readonly onPath: Crumb;
}

const NAV_ATTRS = { [NATIVE_MENU_ATTR]: "" };

export class LitBreadcrumb extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    navClass: { attribute: false },
    fold: { state: true },
  };

  declare shell: LitShell;
  declare navClass: string | undefined;
  declare fold: { readonly key: string; readonly count: number };
  private path: WorkspaceController<readonly CardNode[]> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private focusId: WorkspaceController<string> | undefined;
  private highlight: ControllerState<DragSnapshot, string | null> | undefined;
  private readonly trail: CrumbTrail = { end: null };
  private readonly more = new MenuButton(this);
  private readonly crumbButtons = new Map<string, MenuButton>();
  private watched: HTMLElement | undefined;
  private stopSpace: (() => void) | undefined;
  private crumbsNow: readonly Crumb[] = [];
  private full: readonly Crumb[] = [];
  private pathKey = "";
  private base = 0;
  private folded = 0;
  private hiddenPath: readonly Crumb[] = [];

  constructor() {
    super();
    this.fold = { key: "", count: 0 };
  }

  override connectedCallback(): void {
    if (!this.path) {
      const { store } = this.shell.context;
      this.path = new WorkspaceController(this, store, selectCurrentPath);
      this.tree = new WorkspaceController(this, store, (state) => state.tree);
      this.focusId = new WorkspaceController(this, store, (state) => state.ui.focusId);
      this.highlight = new ControllerState(this, this.shell.drag, (now) => now.nest?.id ?? null);
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopSpace?.();
    this.stopSpace = undefined;
    this.watched = undefined;
  }

  protected override updated(): void {
    const nav = this.querySelector<HTMLElement>(":scope > nav");
    if (nav && nav !== this.watched) {
      this.stopSpace?.();
      this.watched = nav;
      this.stopSpace = watchCrumbSpace(nav, () => {
        this.fold = { key: "", count: 0 };
        requestAnimationFrame(() => {
          this.refit();
        });
      });
    }
    this.refit();
  }

  private refit(): void {
    const ol = this.querySelector<HTMLElement>(":scope > nav > ol");
    if (!ol) return;
    if (this.folded >= this.base || !crumbsOverflow(ol)) return;
    queueMicrotask(() => {
      if (!this.isConnected) return;
      const now = this.querySelector<HTMLElement>(":scope > nav > ol");
      if (!now || this.folded >= this.base || !crumbsOverflow(now)) return;
      this.fold = { key: this.pathKey, count: this.folded + 1 };
    });
  }

  /** The crumb of `id` as a drop target (drag.ts `crumbDrop`). */
  private drop(id: string): unknown {
    return crumbDrop(this.shell, id, this.focusId?.value);
  }

  /** The nest ring while a drop would append into the crumb of `id`. */
  private ringed(id: string): string | undefined {
    return id === this.highlight?.value ? nestRing : undefined;
  }

  private owners(at: number): CrumbOwner | null {
    const owner = this.full[at - 1];
    const onPath = this.full[at];
    return owner && onPath ? { owner, onPath } : null;
  }

  private navigate(to: string): void {
    this.shell.actions.navigate(to);
  }

  private crumbButton(at: CrumbOwner): MenuButton {
    const key = `${at.owner.id}\u0000${at.onPath.id}`;
    let button = this.crumbButtons.get(key);
    if (!button) {
      button = new MenuButton(this);
      this.crumbButtons.set(key, button);
    }
    return button;
  }

  private crumbEntries(at: CrumbOwner): MenuEntry[] {
    const { context, actions } = this.shell;
    return selectChildren(context.store.getState().tree, at.owner.id).map((child) => ({
      kind: "item",
      key: child.id,
      label: child.title,
      icon: typeIconRef(child),
      current: child.id === at.onPath.id,
      onSelect: () => {
        actions.navigate(child.id);
      },
    }));
  }

  private crumbMenu(at: number): TemplateResult | typeof nothing {
    const owners = this.owners(at);
    if (!owners) return nothing;
    const shell = this.shell;
    const button = this.crumbButton(owners);
    const label = fill(shell.context.config.strings.cardsIn, { title: owners.owner.title });
    const opened = button.opened();
    return html`<button
        type="button"
        ${attrs(definedAttrs(button.aria()))}
        aria-label=${label}
        title=${label}
        class=${crumbSeparator}
        @click=${button.onClick}
        @keydown=${button.onKeyDown}
      >
        ${iconSpan({ name: "chevron-right" }, 12, "", shell.iconResolver)}
      </button>
      ${opened
        ? keyed(
            button.session,
            popupMenu({
              id: button.id,
              label,
              entries: this.crumbEntries(owners),
              anchor: opened.opener,
              initialFocus: opened.focus,
              heightClass: CRUMB_MENU_HEIGHT,
              opener: opened.opener,
              resolver: shell.iconResolver,
              onClose: button.close,
            }),
          )
        : nothing}`;
  }

  private moreButton(): TemplateResult {
    const shell = this.shell;
    const { strings } = shell.context.config;
    const more = this.more;
    const opened = more.opened();
    const entries: MenuEntry[] = this.hiddenPath.map((c) => ({
      kind: "item",
      key: c.id,
      label: c.title,
      onSelect: () => {
        this.navigate(c.id);
      },
    }));
    return html`<button
        type="button"
        ${attrs(definedAttrs(more.aria()))}
        aria-label=${strings.showHiddenPath}
        title=${strings.showHiddenPath}
        class=${crumbMore}
        @click=${more.onClick}
        @keydown=${more.onKeyDown}
      >
        …
      </button>
      ${opened
        ? keyed(
            more.session,
            popupMenu({
              id: more.id,
              label: strings.hiddenPath,
              entries,
              anchor: opened.opener,
              initialFocus: opened.focus,
              heightClass: CRUMB_MENU_HEIGHT,
              opener: opened.opener,
              resolver: shell.iconResolver,
              onClose: more.close,
            }),
          )
        : nothing}`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const path = this.path?.value;
    const tree = this.tree?.value;
    if (!path || !tree) return nothing;
    const { config } = this.shell.context;
    const crumbs: readonly Crumb[] = path.map((n) => ({ id: n.id, title: n.title }));
    const current = crumbs.at(-1);
    if (!current) return nothing;
    const forward: readonly Crumb[] = config.chrome.crumbTrail
      ? forwardTrail(this.trail, tree, current.id).map((n) => ({ id: n.id, title: n.title }))
      : [];
    this.crumbsNow = crumbs;
    this.full = [...crumbs, ...forward];
    this.pathKey = `${this.full
      .map((c) => `${c.id}\u0000${c.title}`)
      .join("\u0001")}\u0002${String(crumbs.length)}`;
    this.base = crumbBase(crumbs.length);
    this.folded = this.fold.key !== this.pathKey ? 0 : Math.min(this.fold.count, this.base);
    const items: CrumbItem<Crumb>[] = crumbItems(crumbs, this.base - this.folded);
    const more = items.find((item) => item.kind === "more");
    this.hiddenPath = more?.kind === "more" ? more.hidden : [];
    const length = this.crumbsNow.length;
    return html`<nav
      aria-label=${config.strings.cardPath}
      ${attrs(NAV_ATTRS)}
      class=${cn(crumbNav, this.navClass)}
    >
      <ol class=${crumbList}>
        ${repeat(
          items,
          (item) => (item.kind === "crumb" ? item.crumb.id : "\u0000more"),
          (item) =>
            html`<li
              class=${cn(
                "flex min-w-0 items-center",
                item.kind === "more" ? "shrink-0" : "shrink-[4]",
              )}
            >
              ${this.crumbMenu(item.at)}
              ${item.kind === "crumb"
                ? html`<button
                    type="button"
                    data-crumb=""
                    title=${item.crumb.title}
                    ${this.drop(item.crumb.id)}
                    ${text(item.crumb.title)}
                    class=${cn(crumb, this.ringed(item.crumb.id))}
                    @click=${() => {
                      this.navigate(item.crumb.id);
                    }}
                  ></button>`
                : this.moreButton()}
            </li>`,
        )}
        <li class="flex min-w-0 shrink items-center">
          ${this.crumbMenu(length - 1)}
          <span
            aria-current="page"
            title=${current.title}
            ${this.drop(current.id)}
            class=${cn(crumbCurrent, this.ringed(current.id))}
            >${current.title}</span
          >
        </li>
        ${repeat(
          forward,
          (next) => next.id,
          (next, i) =>
            html`<li class="flex min-w-0 shrink-[8] items-center">
              ${this.crumbMenu(length + i)}
              <button
                type="button"
                title=${next.title}
                ${this.drop(next.id)}
                ${text(next.title)}
                class=${cn(crumbForward, this.ringed(next.id))}
                @click=${() => {
                  this.navigate(next.id);
                }}
              ></button>
            </li>`,
        )}
      </ol>
    </nav>`;
  }
}
