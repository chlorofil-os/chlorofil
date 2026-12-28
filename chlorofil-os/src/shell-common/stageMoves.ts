/** A shell's keyboard-focus moves after a zoom (spec 05-shell §2.1), on its stage elements. */
import type { CardId } from "@/core";
import type { StageFocus } from "./stageController";
import { focusStageHeading, focusWhenShown, tileSelector } from "./stageHeading";

/** The moves for the stage controller's `settle`, in the stage frame `main` and its `body`. */
export function stageMoves(
  main: () => HTMLElement | null | undefined,
  body: () => Element | null | undefined,
): StageFocus {
  const toHeading = () => focusStageHeading();
  return {
    toTop: () => body()?.scrollTo({ top: 0 }),
    toHeading,
    toTile: ({ left, thumbnail }, current) => {
      const frame = main();
      if (!frame) {
        toHeading();
        return;
      }
      const find = (id: CardId) => frame.querySelector<HTMLElement>(tileSelector(id, "any"));
      focusWhenShown(frame, () => find(left) ?? find(thumbnail), { current, fallback: toHeading });
    },
  };
}
