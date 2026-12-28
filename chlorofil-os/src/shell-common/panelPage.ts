/** The navigation panel's page: its focus moves, outside presses, hover peek and width handle. */
import { PANEL_WIDTH } from "@/core";
import { createHoverPeek } from "@/core/browser/panel";
import { activeFocusTarget, nothingFocused } from "@/lib/dom";
import type { Stop } from "./controller";
import type { NativeShell } from "./nativeShell";
import { captureExit } from "./overlays";
import type { PanelController, PanelFocus } from "./panelController";
import { attachResizeHandle } from "./resizeHandle";
import { focusStageHeading } from "./stageHeading";
import { NAV_TREE_IDS, PANEL_TOGGLE_ATTR, PEEK_BLOCKERS } from "./tree";

/** What can be pressed without closing a floating panel besides the panel itself. */
const NOT_OUTSIDE = `[${PANEL_TOGGLE_ATTR}], [aria-modal="true"], [data-panel-scrim]`;

export interface PanelPage {
  /** For `settle`: the focus moves of spec 05-shell §2.3 "Focus". */
  readonly focus: PanelFocus;
  /** Leaves an exit copy of a hiding overlay; call it with the change, before the shell renders. */
  readonly hiding: (visible: boolean, shown: boolean) => void;
  /** Follows a press outside the floating panel and the hover peek until stopped. */
  readonly listen: () => Stop;
}

/** The page of the panel whose frame `container` returns. */
export function panelPage(
  { panel, cardMenu }: Pick<NativeShell, "panel" | "cardMenu">,
  container: () => HTMLElement | null | undefined,
): PanelPage {
  const isInside = (target: Element) =>
    !!container()?.contains(target) || !!target.closest("[data-menu-popup]");
  const onPointerDown = ({ target }: PointerEvent) => {
    if (!panel.state.get().floating || !(target instanceof Element)) return;
    if (!isInside(target) && !target.closest(NOT_OUTSIDE)) panel.pressOutside();
  };
  return {
    focus: {
      capture: activeFocusTarget,
      intoPanel: () => {
        const frame = container();
        const cards = `#${NAV_TREE_IDS.cards}`;
        const target =
          frame?.querySelector<HTMLElement>(`${cards} [aria-current="page"]`) ??
          frame?.querySelector<HTMLElement>(`${cards} [tabindex="0"]`) ??
          frame?.querySelector<HTMLElement>(`${cards}-heading`);
        target?.focus({ preventScroll: true });
        target?.scrollIntoView({ block: "nearest" });
      },
      toStage: (nextFrame) => {
        if (nextFrame) requestAnimationFrame(() => focusStageHeading());
        else focusStageHeading();
      },
      restore: (captured) => {
        if (!(captured instanceof HTMLElement || captured instanceof SVGElement)) return false;
        if (!captured.isConnected || captured === document.body) return false;
        captured.focus();
        return true;
      },
      lost: nothingFocused,
      closeOrphanMenu: () => {
        const menu = cardMenu.snapshot().request;
        if (!menu || menu.opener.isConnected) return false;
        cardMenu.close();
        return true;
      },
    },
    hiding: (visible, shown) => {
      const frame = container();
      if (shown && !visible && frame?.dataset["panelMode"] === "overlay") {
        captureExit(frame, false)?.();
      }
    },
    listen: () => {
      document.addEventListener("pointerdown", onPointerDown, true);
      const stopPeek = createHoverPeek(panel.state, {
        isInside,
        hasFocus: panel.hasFocus,
        blocked: () => !!document.querySelector(PEEK_BLOCKERS),
      });
      return () => {
        document.removeEventListener("pointerdown", onPointerDown, true);
        stopPeek();
      };
    },
  };
}

/** `focusout` on the panel's frame: tells `panel` unless focus moves between its own elements. */
export function panelFocusOut(panel: PanelController, event: FocusEvent): void {
  const { currentTarget: frame, relatedTarget: next } = event;
  if (!(frame instanceof Node && next instanceof Node && frame.contains(next))) panel.focusOut();
}

/** Makes `handle` resize the panel (decision 206): a drag previews, the release saves once. */
export function attachPanelResize(panel: PanelController, handle: HTMLElement): Stop {
  return attachResizeHandle(handle, {
    range: PANEL_WIDTH,
    edge: "right",
    width: () => panel.snapshot().width,
    draft: panel.draftWidth,
    commit: panel.commitWidth,
  });
}
