/**
 * The stage (spec 05-shell §1.1): the focused card in the full-size frame, a `<main>` named by its
 * H1. `leading` and `trailing` are the layout's parts of the title bar, `banner` what sits under
 * it, `overlay` what is drawn over the body. A right-click on the bar opens the card menu, except
 * on an edited title. The body is a fresh element per focused card, so its zoom animation runs once
 * per zoom. The first render of a zoom mounts only the child tiles that paint, the rest two frames
 * later. It is a drop target: a card dropped outside any tile goes last into the focused card, or
 * on the trash's body to the trash. Its tiles and layout items move with the card motion, a zoom
 * not being a move. Where focus goes after a zoom is the controller's (stageController.ts).
 */
import {
  html,
  nothing,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from "lit";
import { keyed } from "lit/directives/keyed.js";
import {
  type CardNode,
  type LayoutSpec,
  selectDisplayNumber,
  selectNode,
  selectOversize,
  selectSyncStatus,
} from "@/core";
import { ControllerState, WorkspaceController } from "@/bindings/lit";
import { cn } from "@/lib/cn";
import { cardMotion } from "@/shell-common/cardMotion";
import { stageBar, stageBody, stageFrame, trashRing, zoomMotion } from "@/shell-common/classes";
import type { DragSnapshot } from "@/shell-common/dragController";
import { firstPaintTiles, firstRenderTiles, STAGE_HEADING_ID } from "@/shell-common/stageHeading";
import { stageMoves } from "@/shell-common/stageMoves";
import type { StageSnapshot } from "@/shell-common/stageController";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { banners } from "./Banners";
import { dropInto, trashOverlay } from "./drag";
import { attrs, ShellElement } from "./element";
import { CardTypesRevision, Listen } from "./reactive";
import type { LitShell } from "./shell";
import { cardLeading } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

const BAR_ATTRS = { [ZOOM_SWAP_ATTR]: "stage-bar" };

export class LitStage extends ShellElement {
  static override properties: PropertyDeclarations = {
    shell: { attribute: false },
    leading: { attribute: false },
    trailing: { attribute: false },
    banner: { attribute: false },
    overlay: { attribute: false },
    tileLimit: { state: true },
  };

  declare shell: LitShell;
  declare leading: unknown;
  declare trailing: unknown;
  declare banner: unknown;
  declare overlay: unknown;
  declare tileLimit: number;
  private snapshot: ControllerState<StageSnapshot> | undefined;
  private tree: WorkspaceController<CardNode> | undefined;
  private shownFocus: string | undefined;
  private lift = 0;
  private stopMotion: (() => void) | undefined;
  private motionOn: HTMLElement | undefined;
  private drag: ControllerState<DragSnapshot, DragSnapshot["nest"]> | undefined;

  constructor() {
    super();
    this.tileLimit = Number.POSITIVE_INFINITY;
    new CardTypesRevision(this);
  }

  override connectedCallback(): void {
    if (!this.snapshot) {
      this.snapshot = new ControllerState(this, this.shell.stage);
      this.tree = new WorkspaceController(this, this.shell.context.store, (state) => state.tree);
      this.drag = new ControllerState(this, this.shell.drag, (now) => now.nest);
      new WorkspaceController(this, this.shell.context.store, selectSyncStatus);
      new WorkspaceController(this, this.shell.context.store, selectOversize);
      new Listen(this, (changed) => this.shell.holds.subscribe(() => changed()));
    }
    super.connectedCallback();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    cancelAnimationFrame(this.lift);
    this.stopMotion?.();
    this.stopMotion = undefined;
    this.motionOn = undefined;
  }

  private readonly moves = stageMoves(
    () => this.querySelector<HTMLElement>(":scope > main"),
    () => this.querySelector("[data-stage-body]"),
  );

  private nodeOf(tree: CardNode, focusId: string): CardNode {
    return selectNode(tree, focusId) ?? tree;
  }

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    const snap = this.snapshot?.value;
    const tree = this.tree?.value;
    if (!snap || !tree) return;
    if (this.shownFocus !== undefined && this.shownFocus !== snap.focusId) {
      cancelAnimationFrame(this.lift);
      this.tileLimit = firstRenderTiles(
        tree,
        this.nodeOf(tree, snap.focusId),
        snap.left,
        firstPaintTiles(window.innerWidth, window.innerHeight),
      );
    }
  }

  protected override updated(): void {
    const main = this.querySelector<HTMLElement>(":scope > main");
    if (main && main !== this.motionOn) {
      this.stopMotion?.();
      this.motionOn = main;
      this.stopMotion = cardMotion(main);
    }
    const snap = this.snapshot?.value;
    if (!snap) return;
    const first = this.shownFocus === undefined;
    if (this.shownFocus === snap.focusId) return;
    this.shownFocus = snap.focusId;
    if (first) return;
    this.lift = requestAnimationFrame(() => {
      this.lift = requestAnimationFrame(() => {
        this.tileLimit = Number.POSITIVE_INFINITY;
      });
    });
    this.shell.stage.settle(this.moves);
  }

  protected override render(): TemplateResult | typeof nothing {
    const snap = this.snapshot?.value;
    const tree = this.tree?.value;
    if (!snap || !tree) return nothing;
    const shell = this.shell;
    const { config } = shell.context;
    const node = this.nodeOf(tree, snap.focusId);
    const number = selectDisplayNumber(tree, node.id);
    const zoomClass = snap.zoom ? zoomMotion[snap.zoom] : "";
    const tileLimit = this.tileLimit;
    const nest = this.drag?.value;
    const trashing = nest?.id === node.id && nest.trash === true;
    const layout = (spec: LayoutSpec) =>
      html`<chlorofil-lit-layout
        .shell=${shell}
        .ownerId=${node.id}
        .spec=${spec}
        .tileLimit=${tileLimit}
      ></chlorofil-lit-layout>`;
    return html`<main
      aria-labelledby=${STAGE_HEADING_ID}
      data-chlorofil-card=${node.id}
      ?data-zoom-pending=${Number.isFinite(tileLimit)}
      class=${stageFrame}
    >
      <header
        ${attrs(BAR_ATTRS)}
        ${cardMenuTriggers(shell, node.id, "contextmenu")}
        class=${stageBar(false)}
      >
        ${this.leading
          ? html`<div class="flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3">
              ${this.leading}
            </div>`
          : nothing}
        ${keyed(
          node.id,
          cardLeading(shell, tree, node, {
            number: shownNumber(config, node, number),
            uid: showsCardId(config, node) ? node.id : undefined,
          }),
        )}
        <div data-title-column="" class="min-w-32 flex-[1_1_8rem]">
          <h1 id=${STAGE_HEADING_ID} tabindex="-1" class="min-w-0 focus:outline-none">
            ${keyed(
              node.id,
              html`<chlorofil-lit-title
                .shell=${shell}
                .node=${node}
                .textClass=${"text-2xl font-semibold"}
              ></chlorofil-lit-title>`,
            )}
          </h1>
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
            size="full"
          ></chlorofil-lit-card-toolbar>`,
        )}
        ${this.trailing ?? nothing}
      </header>
      ${this.banner
        ? typeof this.banner === "function"
          ? (this.banner as () => unknown)()
          : typeof this.banner === "boolean"
            ? banners(shell)
            : this.banner
        : nothing}
      <div class=${cn("relative flex min-h-0 flex-1 flex-col", trashing && trashRing)}>
        ${trashing ? trashOverlay(config.strings.dropToTrash) : nothing} ${this.overlay ?? nothing}
        ${keyed(
          node.id,
          html`<div
            data-stage-body=""
            ${dropInto(shell, node.id, "stage")}
            class=${cn(stageBody, zoomClass)}
          >
            <chlorofil-lit-view
              .shell=${shell}
              .node=${node}
              size="full"
              recommended
              .layout=${layout}
            ></chlorofil-lit-view>
          </div>`,
        )}
      </div>
    </main>`;
  }
}
