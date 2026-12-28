import { usePageHoldList } from "@/bindings/react";
import { pageHoldBanner } from "@/shell-common/classes";
import { pageHoldText } from "@/shell-common/pageHold";
import { useShellModel } from "@/state/shellModel";

/**
 * The page-hold indicator (spec 05-shell §1.5): while the page is held, the newest hold's reason
 * (and how many more) as a polite status strip.
 */
export function PageHoldBanner() {
  const { strings } = useShellModel().actions.config;
  const text = pageHoldText(strings, usePageHoldList());
  if (!text) return null;
  return (
    <div role="status" data-page-hold="" className={pageHoldBanner}>
      {text}
    </div>
  );
}
