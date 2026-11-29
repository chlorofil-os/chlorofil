/**
 * A card's toolbar (spec 05-shell §4.1, 10-shell-conformance §3.9 "Card toolbar"), as the React
 * shell's `CardToolbar`. Thumbnail: [Add] | [type entry] [⋮] | [Open], `xs` buttons, shown on
 * demand (decision 181); full (the stage): [Add] | [type entries ≤ 3] [Share] [⋮] | [Zoom out];
 * dock: [Add] | [type entries ≤ 3] [Share] [⋮], no Zoom out (spec 05-shell §1.4). A button the
 * card cannot use now is disabled with its tool's reason (decision 67a); one it can never use is
 * left out with its divider (67b, 67c; Add refused `childrenClosed`, decision 95): toolbar.ts
 * `useToolbar` on shell-common's `toolbarModel`. Share copies the link (at L4 opens the Share
 * dialog) and reads "Link copied" for 2s after a copy.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, Show } from "solid-js";
import type { CardNode, JsonObject } from "@/core";
import { cn } from "@/lib/cn";
import { cardToolbar } from "@/shell-common/classes";
import { KeyedFor } from "./dom";
import type { SolidShell } from "./shell";
import { useShareButton, useToolbar } from "./toolbar";
import { AddButton } from "./AddButton";
import { CardMenuButton } from "./CardMenuButton";
import { IconButton } from "./IconButton";

export function CardToolbar(props: {
  shell: SolidShell;
  node: CardNode;
  size: "thumbnail" | "full" | "dock";
}): JSX.Element {
  const { shell } = props;
  const { actions, context } = shell;
  const { strings } = context.config;
  const size = props.size;
  const compact = size === "thumbnail";
  const buttonSize = compact ? "xs" : "sm";
  const { model, typed } = useToolbar(shell, () => props.node, size);
  const divider = cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1");
  const { copied, share } = useShareButton(shell, () => props.node.id);
  const runEntry = (tool: string, args: JsonObject) =>
    void context.registry.callTool(tool, args, "ui");
  const stopped = (run: () => void) => (event: MouseEvent) => {
    event.stopPropagation();
    run();
  };
  return (
    <div role="group" aria-label={strings.cardToolbar} class={cardToolbar(compact)}>
      <Show when={model().add.shown}>
        <AddButton
          shell={shell}
          node={props.node}
          label={model().add.label}
          types={model().add.types}
          size={buttonSize}
          reason={model().add.reason}
        />
        <span aria-hidden="true" class={divider} />
      </Show>
      <Show when={typed().length > 0}>
        <KeyedFor each={typed()} by={(entry) => entry.key}>
          {(entry) => (
            <IconButton
              data-type-entry={entry().tool}
              icon={entry().icon}
              label={entry().label}
              size={buttonSize}
              reason={entry().disabledReason}
              resolver={shell.iconResolver}
              onPress={stopped(() => {
                runEntry(entry().tool, entry().args);
              })}
            />
          )}
        </KeyedFor>
        <span aria-hidden="true" class={divider} />
      </Show>
      <Show when={model().share.shown}>
        <IconButton
          icon={copied() ? "check" : "share-2"}
          label={copied() ? strings.linkCopied : strings.share}
          size={buttonSize}
          reason={model().share.reason}
          resolver={shell.iconResolver}
          onPress={stopped(share)}
        />
      </Show>
      <CardMenuButton shell={shell} cardId={props.node.id} size={buttonSize} />
      <Show when={model().last.shown}>
        <span aria-hidden="true" class={divider} />
        <Show
          when={compact}
          fallback={
            <IconButton
              icon="minimize-2"
              label={strings.zoomOut}
              size={buttonSize}
              reason={model().last.reason}
              resolver={shell.iconResolver}
              onPress={stopped(() => {
                actions.zoomOut();
              })}
            />
          }
        >
          <IconButton
            icon="maximize-2"
            label={strings.open}
            size={buttonSize}
            reason={model().last.reason}
            resolver={shell.iconResolver}
            onPress={stopped(() => {
              actions.open(props.node.id);
            })}
          />
        </Show>
      </Show>
    </div>
  );
}
