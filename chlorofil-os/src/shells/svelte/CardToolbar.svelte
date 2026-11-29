<script lang="ts">
  /**
   * A card's toolbar (spec 05-shell §4.1, 10-shell-conformance §3.9 "Card toolbar"), as the React
   * shell's `CardToolbar`. Thumbnail: [Add] | [type entry] [⋮] | [Open], `xs` buttons, shown on
   * demand (decision 181); full (the stage): [Add] | [type entries ≤ 3] [Share] [⋮] | [Zoom out];
   * dock: [Add] | [type entries ≤ 3] [Share] [⋮], no Zoom out (spec 05-shell §1.4). A button the
   * card cannot use now is disabled with its tool's reason (decision 67a); one it can never use is
   * left out with its divider (67b, 67c; Add refused `childrenClosed`, decision 95):
   * toolbar.svelte.ts `useToolbar` on shell-common's `toolbarModel`. Share copies the link (at L4
   * opens the Share dialog) and reads "Link copied" for 2s after a copy.
   */
  import type { CardNode, JsonObject } from "@/core";
  import { cn } from "@/lib/cn";
  import { cardToolbar } from "@/shell-common/classes";
  import type { SvelteShell } from "./shell";
  import { useShareButton, useToolbar } from "./toolbar.svelte";
  import AddButton from "./AddButton.svelte";
  import CardMenuButton from "./CardMenuButton.svelte";
  import IconButton from "./IconButton.svelte";

  let {
    shell,
    node,
    size,
  }: { shell: SvelteShell; node: CardNode; size: "thumbnail" | "full" | "dock" } = $props();
  const { actions, context } = shell;
  const { strings } = context.config;
  const compact = size === "thumbnail";
  const buttonSize = compact ? "xs" : "sm";
  const toolbar = useToolbar(shell, () => node, size);
  const divider = cn("h-4 w-px bg-border", compact ? "mx-0.5" : "mx-1");
  const shareButton = useShareButton(shell, () => node.id);
  const runEntry = (tool: string, args: JsonObject) =>
    void context.registry.callTool(tool, args, "ui");
  const stopped = (run: () => void) => (event: MouseEvent) => {
    event.stopPropagation();
    run();
  };
  const model = $derived(toolbar.model);
  const last = $derived(model.last);
</script>

<div role="group" aria-label={strings.cardToolbar} class={cardToolbar(compact)}>
  {#if model.add.shown}
    <AddButton
      {shell}
      {node}
      label={model.add.label}
      types={model.add.types}
      size={buttonSize}
      reason={model.add.reason}
    />
    <span aria-hidden="true" class={divider}></span>
  {/if}
  {#if toolbar.typed.length > 0}
    {#each toolbar.typed as entry (entry.key)}
      <IconButton
        data-type-entry={entry.tool}
        icon={entry.icon}
        label={entry.label}
        size={buttonSize}
        reason={entry.disabledReason}
        resolver={shell.iconResolver}
        onclick={stopped(() => runEntry(entry.tool, entry.args))}
      />
    {/each}
    <span aria-hidden="true" class={divider}></span>
  {/if}
  {#if model.share.shown}
    <IconButton
      icon={shareButton.copied ? "check" : "share-2"}
      label={shareButton.copied ? strings.linkCopied : strings.share}
      size={buttonSize}
      reason={model.share.reason}
      resolver={shell.iconResolver}
      onclick={stopped(shareButton.share)}
    />
  {/if}
  <CardMenuButton {shell} cardId={node.id} size={buttonSize} />
  {#if last.shown}
    <span aria-hidden="true" class={divider}></span>
    {#if compact}
      <IconButton
        icon="maximize-2"
        label={strings.open}
        size={buttonSize}
        reason={last.reason}
        resolver={shell.iconResolver}
        onclick={stopped(() => actions.open(node.id))}
      />
    {:else}
      <IconButton
        icon="minimize-2"
        label={strings.zoomOut}
        size={buttonSize}
        reason={last.reason}
        resolver={shell.iconResolver}
        onclick={stopped(() => actions.zoomOut())}
      />
    {/if}
  {/if}
</div>
