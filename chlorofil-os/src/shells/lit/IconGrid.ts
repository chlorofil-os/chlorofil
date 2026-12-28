/**
 * The icons of a thumbnail's children (spec 02-card-types §1, 05-shell §10), what
 * `ctx.mountChildIcons` renders, `<chlorofil-lit-icon-grid>`, as the Solid shell's `IconGrid` and
 * tiles.ts `useIconGrid`: the cells that fit the tile (`iconGridFit` of its `ctx.tile`; without
 * one, two rows for its size class), each an icon cell, then "+N more"; or, as the parent's type's
 * `childPreview` says (decision 189), the `list` rows or the `table` (header Title, Type, Changed)
 * that fit, each a preview row (`data-child-preview`). Keyed by card id.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { repeat } from "lit/directives/repeat.js";
import {
  type CardNode,
  childNumber,
  childPreviewOf,
  liveIndexOf,
  selectRowChildren,
  type ThumbnailSize,
  type TileBox,
} from "@/core";
import { WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import {
  cardIconGrid,
  cardIconMore,
  cardPreviewColumn,
  cardPreviewHead,
  cardPreviewList,
  cardPreviewMore,
  cardPreviewTable,
} from "@/shell-common/classes";
import { foldIconGrid, iconGridFit, iconGridStyleOf } from "@/shell-common/icons";
import { fill } from "@/shell-common/strings";
import { dragState, markOf } from "./drag";
import { styleText } from "@/shell-common/styleText";
import { ShellElement } from "./element";
import { CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { type ChildIcon, childIconOf, iconCell, previewRow } from "./tiles";

export class LitIconGrid extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    parent: { attribute: false },
    parentNumber: { attribute: false },
    size: { attribute: false },
    tile: { attribute: false },
  };

  declare shell: LitShell;
  declare parent: CardNode;
  declare parentNumber: string;
  declare size: ThumbnailSize;
  declare tile: TileBox | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private drag: ReturnType<typeof dragState> | undefined;

  constructor() {
    super();
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    this.tree ??= new WorkspaceController(this, this.shell.context.store, (now) => now.tree);
    this.drag ??= dragState(this, this.shell);
    super.connectedCallback();
  }

  protected override render(): TemplateResult | typeof nothing {
    const tree = this.tree?.value;
    if (!tree) return nothing;
    const shell = this.shell;
    const { strings } = shell.context.config;
    const owner = this.parent;
    const preview = childPreviewOf(owner);
    const fit = iconGridFit(preview, this.tile, this.size);
    const { shown, more } = foldIconGrid(selectRowChildren(owner), fit.slots);
    const icons = shown.map((node) =>
      childIconOf(shell, tree, node, childNumber(this.parentNumber, liveIndexOf(owner, node))),
    );
    const moreLine = (line: string) =>
      more > 0 ? html`<p class=${line}>${fill(strings.moreCards, { n: more })}</p>` : nothing;
    const byId = (child: ChildIcon) => child.node.id;
    const drag = this.drag?.value;
    const mark = (child: ChildIcon) => markOf(drag, child.node.id);
    if (preview === "list") {
      return html`<div data-child-preview="list" class=${cardPreviewList}>
        ${repeat(icons, byId, (child) => previewRow(shell, child, false, mark(child)))}
        ${moreLine(cardPreviewMore)}
      </div>`;
    }
    if (preview === "table") {
      return html`<div
        data-child-preview="table"
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <table class=${cardPreviewTable}>
          <thead>
            <tr>
              <th scope="col" class=${cn(cardPreviewHead, cardPreviewColumn.title)}>
                ${strings.previewTitle}
              </th>
              <th scope="col" class=${cn(cardPreviewHead, cardPreviewColumn.type)}>
                ${strings.previewType}
              </th>
              <th scope="col" class=${cn(cardPreviewHead, cardPreviewColumn.changed)}>
                ${strings.previewChanged}
              </th>
            </tr>
          </thead>
          <tbody>
            ${repeat(icons, byId, (child) => previewRow(shell, child, true, mark(child)))}
          </tbody>
        </table>
        ${moreLine(cardPreviewMore)}
      </div>`;
    }
    return html`<div class="flex h-full flex-col">
      <div class=${cardIconGrid} style=${styleText(iconGridStyleOf(fit.columns))}>
        ${repeat(icons, byId, (child) => iconCell(shell, child, false, false, mark(child)))}
        ${moreLine(cardIconMore)}
      </div>
    </div>`;
  }
}
