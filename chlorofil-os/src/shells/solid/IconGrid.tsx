/**
 * What `ctx.mountChildIcons` renders: the children that fit a thumbnail as icon cells, `list` rows
 * or a `table`, as the parent's type says (`childPreview`), then "+N more".
 *
 * @jsxImportSource solid-js
 */
import { createMemo, type JSX, Match, Show, Switch } from "solid-js";
import type { CardNode, ThumbnailSize, TileBox } from "@/core";
import {
  cardIconGrid,
  cardIconMore,
  cardPreviewColumn,
  cardPreviewHead,
  cardPreviewList,
  cardPreviewMore,
  cardPreviewTable,
} from "@/shell-common/classes";
import { cn } from "@/lib/cn";
import { fill } from "@/shell-common/strings";
import { styleText } from "@/shell-common/styleText";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { useIconGrid } from "./tiles";
import { CardIconCell } from "./CardIconCell";
import { PreviewRow } from "./PreviewRow";

export function IconGrid(props: {
  shell: SolidShell;
  parent: CardNode;
  parentNumber: string;
  size: ThumbnailSize;
  tile?: TileBox | undefined;
}): JSX.Element {
  const { shell } = props;
  const { strings } = shell.context.config;
  const more = (n: number) => fill(strings.moreCards, { n });
  const grid = useIconGrid(
    shell,
    () => props.parent,
    () => props.parentNumber,
    () => props.size,
    () => props.tile,
  );
  const preview = createMemo(() => grid().preview);
  const shown = createMemo(() => grid().fold.shown);
  const style = createMemo(() => styleText(grid().style));
  const moreCount = createMemo(() => grid().fold.more);
  const moreLine = (line: string) => (
    <Show when={moreCount() > 0}>
      <p class={line}>{more(moreCount())}</p>
    </Show>
  );
  return (
    <Switch>
      <Match when={preview() === "icons"}>
        <div class="flex h-full flex-col">
          <div class={cardIconGrid} style={style()}>
            <KeyedFor each={shown()} by={(icon) => icon.node.id}>
              {(icon) => <CardIconCell shell={shell} icon={icon()} />}
            </KeyedFor>
            {moreLine(cardIconMore)}
          </div>
        </div>
      </Match>
      <Match when={preview() === "list"}>
        <div data-child-preview="list" class={cardPreviewList}>
          <KeyedFor each={shown()} by={(icon) => icon.node.id}>
            {(icon) => <PreviewRow shell={shell} icon={icon()} />}
          </KeyedFor>
          {moreLine(cardPreviewMore)}
        </div>
      </Match>
      <Match when={preview() === "table"}>
        <div data-child-preview="table" class="flex min-h-0 flex-1 flex-col overflow-hidden">
          <table class={cardPreviewTable}>
            <thead>
              <tr>
                <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.title)}>
                  {strings.previewTitle}
                </th>
                <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.type)}>
                  {strings.previewType}
                </th>
                <th scope="col" class={cn(cardPreviewHead, cardPreviewColumn.changed)}>
                  {strings.previewChanged}
                </th>
              </tr>
            </thead>
            <tbody>
              <KeyedFor each={shown()} by={(icon) => icon.node.id}>
                {(icon) => <PreviewRow shell={shell} icon={icon()} table />}
              </KeyedFor>
            </tbody>
          </table>
          {moreLine(cardPreviewMore)}
        </div>
      </Match>
    </Switch>
  );
}
