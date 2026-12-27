/**
 * The stage's controller (spec 05-shell §2.1, 02-card-types §1 "Motion", plan decisions 222, 229,
 * 230), for every shell: which card the stage shows, the card it left and which way it zoomed;
 * Open, Zoom out and Navigate as one sequence each (the ends of the zoom, the tool call, the
 * transition around it: shell-common/zoomTransition.ts); where keyboard focus goes after a zoom;
 * and the reveal a `workspace.nav.focus` result asks for (spec 05-shell §2.10). A shell fills in
 * `StagePage` (its stage body, its tiles, how its focus change gets rendered), renders the
 * snapshot and calls `settle` once it has.
 */
import { selectDockSlot, type CardId, type CardNode, type JsonObject } from "@/core";
import {
  callUi,
  type Controller,
  createController,
  follow,
  type ShellContext,
  type Stop,
} from "./controller";
import { openArgs } from "./controls";
import { revealOf } from "./reveal";
import { zoomDirection, zoomOutTile } from "./stageHeading";
import { zoomEnds, zoomTransition, zoomTransitionRunning } from "./zoomTransition";

/** What the stage shows. */
export interface StageSnapshot {
  /** The card on the stage (`ui.focusId`). */
  readonly focusId: CardId;
  /** The card the stage showed before; `focusId` until the first focus change. */
  readonly left: CardId;
  /**
   * The keyframe zoom the stage body plays for the last focus change (`zoomMotion`); null at
   * first and when the change ran inside a zoom view transition, which replaces it.
   */
  readonly zoom: "in" | "out" | null;
}

/**
 * Which keyframe zoom the stage body plays for a focus change from `left` to `focusId` (spec
 * 02-card-types §1 "Motion"): none while a zoom view transition applies the change.
 */
export function stageZoom(tree: CardNode, focusId: CardId, left: CardId): "in" | "out" | null {
  return zoomTransitionRunning() ? null : zoomDirection(tree, focusId, left);
}

/** A zoom's element lookup: null or undefined when the page shows none. */
type Find = () => Element | null | undefined;

/** How a focus change of a zoom is run. */
export interface StageChange {
  /**
   * True for the controller's own tool call, which dispatches before it returns; false for a
   * caller's change (`navigate` with `change`: a hash change, a drag's return).
   */
  readonly own: boolean;
  /** The element the zoom ends on, once the shell has rendered the change; absent on a zoom in. */
  readonly landed?: Find;
}

/** The shell's page, as the zoom sequences need it. */
export interface StagePage {
  /** The stage end of a zoom: the stage body under the title bar, the frame while there is none. */
  readonly stage: Find;
  /** The tile (thumbnail or icon) the stage shows for card `id`, or for a card on its path. */
  readonly tile: (id: CardId) => Element | null | undefined;
  /**
   * The element whose scoped view transition a zoom is (a shell in a shadow tree); absent: the
   * document's. With a scope, a zoom whose focus moved before its change runs is dropped.
   */
  readonly scope?: Find;
  /**
   * Runs `change` so that the shell has rendered it when this returns or settles (React:
   * `flushSync`; a shell that renders in a later task waits for it).
   */
  readonly apply: (change: () => void | Promise<void>, how: StageChange) => void | Promise<void>;
  /** Scrolls the layout item of card `id` into view and focuses it; returns the cancel. */
  readonly reveal?: (id: CardId) => Stop;
}

/** The shell's keyboard-focus moves after a zoom (spec 05-shell §2.1), given to `settle`. */
export interface StageFocus {
  /** The new stage body scrolls to its top (a shell that keeps the body element). */
  readonly toTop?: () => void;
  /** To the stage card's heading. */
  readonly toHeading: () => void;
  /**
   * To the tile of the card just left: `left` itself (a thumbnail, or an icon inside one), else
   * the stage's tile on its path, `thumbnail`; the heading when neither shows. `current()` is
   * false once the focus moved on: the move no longer applies.
   */
  readonly toTile: (
    target: { readonly left: CardId; readonly thumbnail: CardId },
    current: () => boolean,
  ) => void;
}

export interface StageOptions {
  readonly page: StagePage;
  /** Runs a zoom; default shell-common/zoomTransition.ts `zoomTransition`. */
  readonly transition?: typeof zoomTransition;
}

export interface StageController extends Controller<StageSnapshot> {
  /**
   * Open = zoom in (spec 05-shell §4.8): `workspace.nav.focus` on card `id`, a link card on its
   * target, as a zoom from `from` (default: the page's tile of `id`) to the stage.
   */
  readonly open: (id: CardId, from?: Element) => void;
  /** `workspace.nav.zoomOut` as a zoom from the stage to the tile of the card left. */
  readonly zoomOut: () => void;
  /**
   * Focuses card `id` as a zoom, its ends by `zoomEnds` (the breadcrumb, the panel, the quick
   * switcher). With `change`, that runs as the zoom's change instead of `workspace.nav.focus` (a
   * hash change, a drag's return from a spring zoom).
   */
  readonly navigate: (id: CardId, change?: () => Promise<void>) => void;
  /**
   * Reveals leaf card `id` through the page, in place of a reveal still under way (a leaf's URL,
   * spec 05-shell §2.5; a `workspace.nav.focus` result does it by itself).
   */
  readonly reveal: (id: CardId) => void;
  /**
   * The shell has rendered the current snapshot: after a focus change since the last call, the
   * body scrolls to its top and keyboard focus goes to the tile of the card just left when the
   * zoom went out one or two levels, else to the stage heading. Without `focus` the snapshot is
   * taken as rendered and nothing moves.
   */
  readonly settle: (focus?: StageFocus) => void;
}

export function createStageController(
  shell: Pick<ShellContext, "store" | "registry">,
  options: StageOptions,
): StageController {
  const { store } = shell;
  const { page } = options;
  const transition = options.transition ?? zoomTransition;
  const focusNow = () => store.getState().ui.focusId;
  const first = focusNow();
  let cancelReveal: Stop = () => undefined;
  const reveal = (id: CardId) => {
    cancelReveal();
    cancelReveal = page.reveal?.(id) ?? (() => undefined);
  };

  const { controller, state } = createController<StageSnapshot>(
    { focusId: first, left: first, zoom: null },
    () => {
      return [
        follow(
          store,
          (workspace) => workspace.ui.focusId,
          (focusId, workspace) =>
            state.update((current) =>
              current.focusId === focusId
                ? current
                : {
                    focusId,
                    left: current.focusId,
                    zoom: stageZoom(workspace.tree, focusId, current.focusId),
                  },
            ),
        ),
        shell.registry.onToolCalled(({ detail, result }) => {
          if (detail.tool !== "workspace.nav.focus" || detail.isError) return;
          const id = revealOf(result);
          if (id !== undefined) reveal(id);
        }),
        () => cancelReveal(),
      ];
    },
  );
  let settled = state.get().focusId;

  const call = (tool: string, args: JsonObject) => () => void callUi(shell, tool, args);

  /** The scope and the stale check of a scoped zoom started now. */
  const scoped = () => {
    if (!page.scope) return {};
    const before = focusNow();
    return { scope: page.scope, stale: () => focusNow() !== before };
  };

  return {
    ...controller,
    open: (id, from) => {
      const args = openArgs(store.getState().tree, id);
      if (!args) return;
      transition(() => page.apply(call("workspace.nav.focus", args), { own: true }), {
        ...scoped(),
        from: () => from ?? page.tile(id),
        to: page.stage,
      });
    },
    zoomOut: () => {
      const left = focusNow();
      const tileLeft: Find = () => {
        const { tree, ui } = store.getState();
        const target = zoomOutTile(tree, ui.focusId, left);
        return target ? page.tile(target.thumbnail) : null;
      };
      transition(
        () => page.apply(call("workspace.nav.zoomOut", {}), { own: true, landed: tileLeft }),
        { ...scoped(), from: page.stage, to: tileLeft },
      );
    },
    navigate: (id, change) => {
      const { tree, ui } = store.getState();
      const run = change ?? call("workspace.nav.focus", { cardId: id });
      const own = change === undefined;
      const ends = zoomEnds(
        tree,
        id,
        ui.focusId,
        {
          stage: page.stage,
          tile: page.tile,
          now: () => {
            const now = store.getState();
            return { tree: now.tree, focusId: now.ui.focusId };
          },
        },
        selectDockSlot(store.getState(), id) === "bottom" ? ui.bottomDockedCardId : ui.dockedCardId,
      );
      if (!ends) {
        void page.apply(run, { own });
        return;
      }
      transition(() => page.apply(run, { own, landed: ends.to }), { ...scoped(), ...ends });
    },
    reveal,
    settle: (focus) => {
      const left = settled;
      const { focusId } = state.get();
      settled = focusId;
      if (left === focusId || !focus) return;
      focus.toTop?.();
      const target = zoomOutTile(store.getState().tree, focusId, left);
      if (target) focus.toTile(target, () => focusNow() === focusId);
      else focus.toHeading();
    },
  };
}
