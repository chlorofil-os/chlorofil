import { usePageHoldList } from "@/bindings/react";
import { pageHoldBanner } from "@/shell-common/classes";
import { pageHoldText } from "@/shell-common/pageHold";
import type { ShellStrings } from "@/shell-common/strings";

/**
 * The page-hold indicator (spec 05-shell §1.5, decision 195): while the mount's page holds have
 * any, the newest hold's reason (and how many more) as a polite status strip, beside the storage
 * banner — under the stage card's title bar in layout `cards`, in the top bar in `classic`.
 */
export function PageHoldBanner({ strings }: { strings: ShellStrings }) {
  const text = pageHoldText(strings, usePageHoldList());
  if (!text) return null;
  return (
    <div role="status" data-page-hold="" className={pageHoldBanner}>
      {text}
    </div>
  );
}
