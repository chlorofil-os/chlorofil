/**
 * A card's summary badge (spec 05-shell §4.11), as the React shell's `SummaryBadge`: its text and
 * tone (`badgeOf`), the text also its tooltip; nothing without one.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { Summary } from "@/core";
import { cn } from "@/lib/cn";
import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
import { badgeOf } from "@/shell-common/typeEntries";

export function SummaryBadge(props: { summary: Summary; class?: string | undefined }): JSX.Element {
  return (
    <Show when={badgeOf(props.summary)}>
      {(badge) => (
        <span
          data-summary-badge=""
          title={badge().text}
          class={cn(summaryBadge, summaryBadgeTone[badge().tone], props.class)}
        >
          {badge().text}
        </span>
      )}
    </Show>
  );
}
