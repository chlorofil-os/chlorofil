<script lang="ts">
  /**
   * The single stage (spec 05-shell §1.1, §2.1), as the React shell's `Stage`: the focused card,
   * root included, in the one full-size card frame (spec 02-card-types §1), not a dialog but
   * `<main>` (spec 05-shell §6.1) named by its H1. The title bar (type icon, number, the H1 the
   * stage focuses after a zoom, editable in place, the UUID line with `chrome.cardIdLine`, the
   * card toolbar) is swapped in one frame during a zoom (`data-zoom-swap`, decision 226); a
   * right-click on it opens the card menu at the pointer (spec 05-shell §3), except on an edited
   * title. Snippets `leading` and `trailing` take the layout's parts of the bar, `banner` what sits
   * under it, `overlay` what is drawn over the body. The body is the focused card's full view with
   * its recommended actions; a container's layout of its children is `CardLayout`. The body is a
   * fresh element per focused card, so its zoom animation runs once per zoom. Which card shows and
   * where focus goes are the stage controller's (stage.svelte.ts). The body is a drop target (spec
   * 03-views §4): a card dropped on it outside any tile goes last into the focused card; the
   * trash's body moves it to the trash, shown by the destructive ring and tint. Its tiles, icon
   * cells, preview rows and layout items move, appear and leave with the card motion
   * (motion.svelte.ts, decision 190), a zoom not being a move; the first render of a zoom mounts
   * only the tiles that paint (spec 05-shell §10, stage.svelte.ts), the rest after the paint.
   */
  import type { Snippet } from "svelte";
  import { cn } from "@/lib/cn";
  import { stageBody, stageFrame, trashRing } from "@/shell-common/classes";
  import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
  import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
  import { intoListeners, useDropMark } from "./drag.svelte";
  import { useCardMotion } from "./motion.svelte";
  import { STAGE_HEADING, type SvelteShell } from "./shell";
  import { useStage } from "./stage.svelte";
  import {
    contextMenuHandlers,
    type TitleRef,
    useCapabilities,
    useTitleBinding,
  } from "./toolbar.svelte";
  import CardLayout from "./CardLayout.svelte";
  import CardLeading from "./CardLeading.svelte";
  import CardToolbar from "./CardToolbar.svelte";
  import CardView from "./CardView.svelte";
  import EditableText from "./EditableText.svelte";
  import TrashDropOverlay from "./TrashDropOverlay.svelte";

  let {
    shell,
    frameClass,
    leading,
    trailing,
    banner,
    overlay,
  }: {
    shell: SvelteShell;
    frameClass?: string | undefined;
    leading?: Snippet;
    trailing?: Snippet;
    banner?: Snippet;
    overlay?: Snippet;
  } = $props();
  const { config } = shell.context;
  let main: HTMLElement | undefined = $state();
  let body: HTMLElement | undefined = $state();
  const stage = useStage(
    shell,
    () => main,
    () => body,
  );
  const node = $derived(stage.node);
  const barAttrs = { [ZOOM_SWAP_ATTR]: "stage-bar" };
  let title: TitleRef | undefined = $state();
  useTitleBinding(
    shell,
    () => node.id,
    () => title,
  );
  const caps = useCapabilities(shell, () => node);
  const { oncontextmenu } = contextMenuHandlers(shell, () => node.id);
  const rename = (value: string) => shell.actions.rename(node.id, value);
  const mark = useDropMark(shell, () => node.id);
  const bodyDrop = $derived(intoListeners(shell, node.id, "stage"));
  useCardMotion(() => main);
</script>

<main
  bind:this={main}
  aria-labelledby={STAGE_HEADING}
  data-chlorofil-card={node.id}
  class={cn(stageFrame, frameClass)}
>
  <header
    {...barAttrs}
    class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-3"
    {oncontextmenu}
  >
    {#if leading}
      <div class="flex min-w-0 max-w-max flex-[1_1_24rem] items-center gap-3">
        {@render leading()}
      </div>
    {/if}
    {#key node.id}
      <CardLeading
        {shell}
        {node}
        number={shownNumber(config, node, stage.number)}
        uid={showsCardId(config, node) ? node.id : undefined}
      />
    {/key}
    <div data-title-column="" class="min-w-32 flex-[1_1_8rem]">
      <h1 id={STAGE_HEADING} tabindex="-1" class="min-w-0 focus:outline-none">
        {#key node.id}
          <EditableText
            bind:this={title}
            value={node.title}
            editable={caps.current.canRename}
            label={config.strings.titleLabel}
            hint={config.strings.clickToRename}
            textClass="text-2xl font-semibold"
            onchange={rename}
          />
        {/key}
      </h1>
      {#if showsCardIdLine(config, node)}
        <div class="flex min-w-0 items-center gap-1">
          <span
            data-card-uuid=""
            title={node.id}
            class="min-w-0 truncate font-mono text-[11px] leading-4 text-muted-foreground"
            >{node.id}</span
          >
        </div>
      {/if}
    </div>
    {#key node.id}
      <CardToolbar {shell} {node} size="full" />
    {/key}
    {@render trailing?.()}
  </header>
  {@render banner?.()}
  <div class={cn("relative flex min-h-0 flex-1 flex-col", mark.current === "trash" && trashRing)}>
    {#if mark.current === "trash"}
      <TrashDropOverlay label={config.strings.dropToTrash} />
    {/if}
    {@render overlay?.()}
    {#key node.id}
      <div
        bind:this={body}
        data-stage-body=""
        {...bodyDrop}
        class={cn(stageBody, stage.zoomClass)}
      >
        <CardView {shell} {node} size="full" recommended>
          {#snippet layout(spec)}
            <CardLayout {shell} ownerId={node.id} {spec} tileLimit={stage.tileLimit} />
          {/snippet}
        </CardView>
      </div>
    {/key}
  </div>
</main>
