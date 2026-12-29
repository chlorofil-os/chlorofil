/** The tab strip's DOM: how many tabs fit, and its keys (spec 03-views §3.1). */
import { nextTabId, TAB_KEYS, type TabItem, tabsThatFit } from "./tabsLayout";

/**
 * How many tabs fit in `strip` beside its Plus (`add`), by the widths in the hidden `row`: every
 * tab, then the "+N" button.
 */
export function fitTabs(
  strip: HTMLElement,
  row: HTMLElement,
  add: HTMLElement | null | undefined,
): number {
  const widths = Array.from(row.children, (cell) => (cell as HTMLElement).offsetWidth);
  const more = widths.pop() ?? 0;
  const style = getComputedStyle(strip);
  const gap = parseFloat(style.columnGap) || 0;
  const plus = add ? add.offsetWidth + gap : 0;
  const available =
    strip.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - plus;
  return tabsThatFit(widths, available, more + gap, gap);
}

/** Handles a key pressed on one of the `visible` tabs: roving focus, activate and close. */
export function tabStripKey(
  event: KeyboardEvent,
  visible: readonly TabItem[],
  activate: (tab: TabItem) => void,
  close: (tab: TabItem) => void,
): void {
  const { key, target } = event;
  if (!(target instanceof HTMLElement)) return;
  const element = target.closest<HTMLElement>('[role="tab"]');
  const currentId = element?.getAttribute("data-layout-item");
  if (!element || !currentId) return;
  const step = TAB_KEYS[key];
  const activates = key === "Enter" || key === " ";
  if (!step && !activates && key !== "Delete" && key !== "Backspace") return;
  if (activates && target.closest("[data-tab-close]")) return;
  event.preventDefault();
  if (step) {
    const id = nextTabId(visible, currentId, step);
    element
      .closest('[role="tablist"]')
      ?.querySelector<HTMLElement>(`[data-layout-item="${id}"]`)
      ?.focus();
    return;
  }
  const tab = visible.find((item) => item.id === currentId);
  if (tab) (activates ? activate : close)(tab);
}
