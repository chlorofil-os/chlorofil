/**
 * A card's type icon, number and summary badge (spec 05-shell §4.11), leading its thumbnail bar
 * and its full title bar: the outline number, or on a tile the subtle one (`tileNumber`, decision
 * 181). With `danger` the icon is in the `danger` tone (the trash's drop highlight, DS §3.11). The
 * badge follows the store and the card types registered (tiles.ts `useSummary`).
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { CardNode } from "@/core";
import { cn } from "@/lib/cn";
import { badge, badgeTone, tileNumber } from "@/shell-common/classes";
import { typeIconRef } from "@/shell-common/icons";
import type { SolidShell } from "./shell";
import { useSummary } from "./tiles";
import { Icon } from "./Icon";
import { SummaryBadge } from "./SummaryBadge";

export function CardLeading(props: {
  shell: SolidShell;
  node: CardNode;
  number: string;
  numberId?: string | undefined;
  uid?: string | undefined;
  subtle?: boolean | undefined;
  danger?: boolean | undefined;
}): JSX.Element {
  const summary = useSummary(props.shell, () => props.node.id);
  return (
    <div class="flex shrink-0 items-center gap-2">
      <Icon
        icon={typeIconRef(props.node)}
        px={20}
        iconClass={cn("shrink-0", props.danger ? "text-destructive" : "text-muted-foreground")}
        resolver={props.shell.iconResolver}
      />
      <Show when={props.number}>
        <span
          id={props.numberId}
          title={props.uid}
          data-card-number=""
          class={props.subtle ? tileNumber : cn(badge, badgeTone.default)}
        >
          {props.number}
        </span>
      </Show>
      <SummaryBadge summary={summary()} />
    </div>
  );
}
