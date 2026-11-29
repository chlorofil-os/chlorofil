/**
 * The dock (spec 05-shell §1.4, 10-shell-conformance §3.3), `<chlorofil-lit-dock>`, as the Solid
 * shell's `DockedCard` and dock.ts: the card in `ui.dockedCardId` (or `ui.bottomDockedCardId` when
 * `controller` is the bottom dock) in the standard full-size frame (`data-docked-card`, named by
 * its H2): one title bar row (type icon, number, the editable title, the card toolbar without stage
 * navigation, Undock always last), then its full view (`<chlorofil-lit-view>`, a fresh element per
 * docked card), a container's children as one column of thumbnails (`docked` layout). Sized by the
 * dock controller's width or height, resized by the `separator` on its edge (shell-common
 * `attachResizeHandle`: a drag previews through the controller's draft, one `ui.dock.setWidth` or
 * `ui.dock.setHeight` on release, arrows, Home / End, double click resets). `overlay`: drawn over
 * the stage card's body (below 1024px). A right-click on the bar opens the card menu, except on an
 * edited title. Nothing renders while nothing is docked. The assistant docks as any card does
 * (spec 08-assistant). Its tiles and layout items move with the card motion, scoped to the docked
 * card. Its body is a drop target that appends into the docked card (drag.ts `dropInto`), the frame
 * ringed while a drop would nest, the trash highlight over the body while a drop would move the
 * card to the trash.
 */
import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { ref } from "lit/directives/ref.js";
import {
  type CardNode,
  DOCK_ATTR,
  DOCK_HEIGHT,
  DOCK_POSITION_ATTR,
  DOCK_TYPE,
  DOCK_WIDTH,
  type LayoutSpec,
  liveChildren,
  selectDisplayNumber,
  selectDockNode,
  selectNode,
} from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { cardMotion } from "@/shell-common/cardMotion";
import {
  dangerRing,
  dockBody,
  dockFrame,
  dockPlacement,
  dockResizeHandle,
  dockResizeHandleTop,
  dockTabsBody,
  dockTitleBar,
  nestRing,
} from "@/shell-common/classes";
import {
  type DockController,
  dockFrameHeight,
  dockFrameWidth,
  type DockSnapshot,
} from "@/shell-common/dockController";
import { attachResizeHandle } from "@/shell-common/resizeHandle";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { iconButton } from "./controls";
import { dragState, dropInto, markOf, trashOverlay } from "./drag";
import { attrs, ShellElement, uniqueId } from "./element";
import { Attachments, CardTypesRevision } from "./reactive";
import type { LitShell } from "./shell";
import { cardLeading } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

export class LitDockedCard extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    controller: { attribute: false },
    overlay: { type: Boolean },
  };

  declare shell: LitShell;
  declare controller: DockController | undefined;
  declare overlay: boolean;
  private snapshot: ControllerState<DockSnapshot> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private readonly handles = new Attachments();
  private readonly headingId = `${uniqueId()}-heading`;
  private stopMotion: (() => void) | undefined;
  private motionOn: { el: HTMLElement; id: string } | undefined;

  private drag: ReturnType<typeof dragState> | undefined;

  constructor() {
    super();
    this.overlay = false;
    new CardTypesRevision(this);
  }

  private dockController(): DockController {
    return this.controller ?? this.shell.dock;
  }

  override connectedCallback(): void {
    if (!this.snapshot) {
      this.snapshot = new ControllerState(this, this.dockController());
      this.tree = new WorkspaceController(this, this.shell.context.store, (state) => state.tree);
      this.drag = dragState(this, this.shell);
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.stopMotion?.();
    this.stopMotion = undefined;
    this.motionOn = undefined;
  }

  protected override updated(): void {
    const frame = this.querySelector<HTMLElement>(":scope > aside");
    const id = this.snapshot?.value.cardId;
    if (frame && id !== undefined) {
      if (this.motionOn?.el === frame && this.motionOn.id === id) return;
      this.stopMotion?.();
      this.motionOn = { el: frame, id };
      this.stopMotion = cardMotion(frame, { scope: () => id });
    } else if (this.motionOn) {
      this.stopMotion?.();
      this.stopMotion = undefined;
      this.motionOn = undefined;
    }
  }

  private readonly resize = (el: HTMLElement) => {
    const controller = this.dockController();
    const below = controller.snapshot().position === "bottom";
    return attachResizeHandle(el, {
      range: below ? DOCK_HEIGHT : DOCK_WIDTH,
      edge: below ? "top" : "left",
      width: () => (below ? controller.snapshot().height : controller.snapshot().width),
      draft: below ? controller.draftHeight : controller.draftWidth,
      commit: below ? controller.commitHeight : controller.commitWidth,
    });
  };

  protected override render(): TemplateResult | typeof nothing {
    const snap = this.snapshot?.value;
    const tree = this.tree?.value;
    const id = snap?.cardId;
    const shown = snap && tree && id !== undefined ? selectNode(tree, id) : undefined;
    if (!snap || !tree || !shown || id === undefined) return nothing;
    const dockNode = selectDockNode(tree, snap.position);
    const node = dockNode && liveChildren(dockNode).length > 1 ? dockNode : shown;
    const below = snap.position === "bottom";
    const range = below ? DOCK_HEIGHT : DOCK_WIDTH;
    const shell = this.shell;
    const { config } = shell.context;
    const { strings } = config;
    const mark = markOf(this.drag?.value, node.id);
    const layout = (spec: LayoutSpec) =>
      html`<chlorofil-lit-layout
        .shell=${shell}
        .ownerId=${node.id}
        .spec=${spec}
        .docked=${true}
      ></chlorofil-lit-layout>`;
    return html`<aside
      aria-labelledby=${this.headingId}
      ${attrs({
        [DOCK_ATTR]: id,
        [DOCK_POSITION_ATTR]: snap.position,
      })}
      class=${cn(
        dockFrame,
        below ? dockPlacement.below : this.overlay ? dockPlacement.overlay : dockPlacement.beside,
        mark.nesting && nestRing,
        mark.trashing && dangerRing,
      )}
      style=${below
        ? `height: ${dockFrameHeight(snap.height)}`
        : `width: ${dockFrameWidth(snap.width, snap.overlay)}`}
    >
      <div
        ${ref(this.handles.ref("dock", this.resize))}
        role="separator"
        aria-orientation=${below ? "horizontal" : "vertical"}
        aria-label=${strings.resizeDock}
        aria-valuenow=${below ? snap.height : snap.width}
        aria-valuemin=${range.min}
        aria-valuemax=${range.max}
        tabindex="0"
        data-dock-resize=""
        class=${below ? dockResizeHandleTop : dockResizeHandle}
      ></div>
      <header class=${dockTitleBar} ${cardMenuTriggers(shell, node.id, "contextmenu")}>
        ${keyed(
          node.id,
          cardLeading(shell, tree, node, {
            number: shownNumber(config, node, selectDisplayNumber(tree, node.id)),
            uid: showsCardId(config, node) ? node.id : undefined,
          }),
        )}
        <div data-title-column="" class="min-w-0 flex-1">
          <h2 id=${this.headingId} tabindex="-1" class="min-w-0 focus:outline-none">
            ${keyed(
              node.id,
              html`<chlorofil-lit-title
                .shell=${shell}
                .node=${node}
                .textClass=${"text-lg font-semibold"}
              ></chlorofil-lit-title>`,
            )}
          </h2>
          ${showsCardIdLine(config, node)
            ? html`<div class="flex min-w-0 items-center gap-1">
                <span
                  data-card-uuid=""
                  title=${node.id}
                  class="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
                  >${node.id}</span
                >
              </div>`
            : nothing}
        </div>
        ${keyed(
          node.id,
          html`<chlorofil-lit-card-toolbar
            .shell=${shell}
            .node=${node}
            size="dock"
          ></chlorofil-lit-card-toolbar>`,
        )}
        <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
        ${iconButton({
          icon: below ? "panel-bottom-close" : "panel-right-close",
          label: strings.undock,
          buttonClass: "shrink-0",
          resolver: shell.iconResolver,
          onPress: () => {
            this.dockController().undock();
          },
        })}
      </header>
      <div class="relative flex min-h-0 flex-1 flex-col">
        ${mark.trashing ? trashOverlay(strings.dropToTrash) : nothing}
        <div
          class=${node.type === DOCK_TYPE ? dockTabsBody : dockBody}
          ${dropInto(shell, node.id, "dock")}
        >
          ${keyed(
            node.id,
            html`<chlorofil-lit-view
              .shell=${shell}
              .node=${node}
              size="full"
              .layout=${layout}
            ></chlorofil-lit-view>`,
          )}
        </div>
      </div>
    </aside>`;
  }
}
