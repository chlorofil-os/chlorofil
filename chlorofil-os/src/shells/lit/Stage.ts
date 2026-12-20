/**
 * The single stage (spec 05-shell §1.1, §2.1), `<chlorofil-lit-stage>`, as the Solid shell's
 * `Stage` and stage.ts: the focused card, root included, in the one full-size card frame, not a
 * dialog but `<main>` (spec 05-shell §6.1) named by its H1. The title bar (type icon, number,
 * badge, the H1 the stage focuses after a zoom, the UUID line with `chrome.cardIdLine`, the card
 * toolbar `<chlorofil-lit-card-toolbar>`), swapped in (`data-zoom-swap`, decision 226); `leading`
 * and `trailing` are the layout's parts of the bar (`cards`: the panel toggle and breadcrumb, the
 * workspace menu). A right-click on the bar opens the card menu at the pointer (spec 05-shell §3),
 * except on a text field. The H1 holds the title renamed in place (`<chlorofil-lit-title>`);
 * `banner` is what sits under the bar (the banners), `overlay` what is drawn over the body (the
 * dock below 1024px). The body is the focused card's full view
 * (`<chlorofil-lit-view>`), a fresh element per focused card (`keyed`), so its zoom animation runs
 * once per zoom; a container's layout of its children is `<chlorofil-lit-layout>`. The first
 * render of a zoom mounts only the child tiles that paint (spec 05-shell §10, `firstRenderTiles`),
 * the rest two frames later. After a focus change has rendered (the shell flush) the
 * stage controller's `settle` scrolls the body to its top and moves keyboard focus to the tile of
 * the card just left, else to the stage heading. Tiles, icon cells and preview rows move with the
 * card motion (shell-common/cardMotion.ts) inside `<main>`. The body is a drop target that appends
 * into the focused card (drag.ts `dropInto`); the trash's body shows the trash highlight while a
 * drop would move the card there.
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
import { stageBody, stageFrame, trashRing, zoomMotion } from "@/shell-common/classes";
import type { DragSnapshot } from "@/shell-common/dragController";
import {
  firstPaintTiles,
  firstRenderTiles,
  focusStageHeading,
  focusWhenShown,
  tileSelector,
} from "@/shell-common/stageHeading";
import type { StageSnapshot } from "@/shell-common/stageController";
import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
import { banners } from "./Banners";
import { dropInto, trashOverlay } from "./drag";
import { attrs, ShellElement } from "./element";
import { CardTypesRevision, Listen } from "./reactive";
import { STAGE_HEADING, type LitShell } from "./shell";
import { cardLeading } from "./tiles";
import { cardMenuTriggers } from "./toolbar";

/** The stage title bar's zoom swap mark (decision 226). */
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
    this.settle();
  }

  private settle(): void {
    this.shell.stage.settle({
      toTop: () => this.querySelector("[data-stage-body]")?.scrollTo({ top: 0 }),
      toHeading: () => {
        focusStageHeading();
      },
      toTile: (target, current) => {
        const frame = this.querySelector<HTMLElement>(":scope > main");
        if (!frame) {
          focusStageHeading();
          return;
        }
        const find = (id: string) => frame.querySelector<HTMLElement>(tileSelector(id, "any"));
        focusWhenShown(frame, () => find(target.left) ?? find(target.thumbnail), {
          current,
          fallback: () => {
            focusStageHeading();
          },
        });
      },
    });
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
      aria-labelledby=${STAGE_HEADING}
      data-chlorofil-card=${node.id}
      ?data-zoom-pending=${Number.isFinite(tileLimit)}
      class=${stageFrame}
    >
      <header
        ${attrs(BAR_ATTRS)}
        ${cardMenuTriggers(shell, node.id, "contextmenu")}
        class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3"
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
          <h1 id=${STAGE_HEADING} tabindex="-1" class="min-w-0 focus:outline-none">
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
