/** The page of a shell that renders into the document, for its model (shellModel.ts `ShellPage`). */
import type { CardId } from "@/core";
import { createThemeSync } from "@/core/browser/theme";
import { nothingFocused } from "@/lib/dom";
import { quietThemeChange } from "./classes";
import { focusDock, focusStageTile } from "./dockFocus";
import { revealItem } from "./reveal";
import type { ShellPage } from "./shellModel";
import type { StagePage } from "./stageController";
import { focusStageHeading, tileSelector } from "./stageHeading";
import { installTooltips } from "./tooltips";

/** The stage card's frame (`<main>`) under `root`, or null before it has rendered. */
const stageFrameIn = (root: HTMLElement | null) =>
  root?.querySelector<HTMLElement>("main[data-chlorofil-card]") ?? null;

/** Focuses the first element matching `selector`; false when there is none. */
function focusFirst(selector: string): boolean {
  const element = document.querySelector<HTMLElement>(selector);
  element?.focus();
  return !!element;
}

/**
 * The page of one shell: its framework renders a stage change in `apply` and a hash change's focus
 * in `show`. After a delete, focus goes to a sibling's tile, or its icon in an `icons` layout.
 */
export function documentPage({
  apply,
  show,
}: Pick<StagePage, "apply"> & Pick<ShellPage, "show">): ShellPage {
  let root: HTMLElement | null = null;
  const stageFrame = () => stageFrameIn(root);
  return {
    stage: {
      stage: () => stageFrame()?.querySelector("[data-stage-body]") ?? stageFrame(),
      tile: (id: CardId) => stageFrame()?.querySelector(tileSelector(id, "any")),
      apply,
      reveal: (id) => revealItem(() => [document], id),
    },
    actions: {
      frame: (run) => void requestAnimationFrame(run),
      focusLost: nothingFocused,
      focusHeading: () => focusStageHeading(),
      focusNeighbour: (id) => {
        const main = stageFrameIn(document.documentElement);
        const tile =
          document.querySelector<HTMLElement>(tileSelector(id)) ??
          main?.querySelector<HTMLElement>(`[data-layout-icons] ${tileSelector(id, "icon")}`);
        tile?.focus();
        return !!tile;
      },
      focusAdded: (id) => focusFirst(`main ${tileSelector(id)}`),
      focusAddedIcon: (id) => focusFirst(`main ${tileSelector(id, "icon")}`),
    },
    menuAnchor: (id) => {
      const sel = CSS.escape(id);
      const button = document.querySelector<HTMLElement>(`[data-card-menu-button="${sel}"]`);
      if (button) return { opener: button, trigger: "button" };
      const tile = document.querySelector<HTMLElement>(
        `${tileSelector(id, "any")}, [data-tree-id="${sel}"]`,
      );
      return tile ? { opener: tile, trigger: "context" } : undefined;
    },
    dock: {
      intoDock: (id) => focusDock(document, id),
      toTile: (id) =>
        focusStageTile(() => stageFrame()?.querySelector<HTMLElement>(tileSelector(id)) ?? null),
    },
    show,
    inboxOpened: () => requestAnimationFrame(() => focusStageHeading()),
    attach: (mounted, store) => {
      root = mounted;
      const stops = [
        createThemeSync(store, document.documentElement, { quietClass: quietThemeChange }),
        installTooltips({ host: document.body }),
      ];
      return () => {
        for (const stop of stops.reverse()) stop();
        root = null;
      };
    },
  };
}
