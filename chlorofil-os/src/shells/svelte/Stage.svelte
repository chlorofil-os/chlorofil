<script lang="ts">
  /**
   * The stage (spec 05-shell §1.1): the focused card in the full-size frame, a `<main>` named by
   * its H1. Snippets `leading` and `trailing` take the layout's parts of the title bar, `banner`
   * what sits under it, `overlay` what is drawn over the body. A right-click on the bar opens the
   * card menu, except on an edited title. The body is a fresh element per focused card, so its zoom
   * animation runs once per zoom. It is a drop target: a card dropped outside any tile goes last
   * into the focused card, or on the trash's body to the trash. Its tiles and layout items move
   * with the card motion, a zoom not being a move.
   */
  import type { Snippet } from "svelte";
  import { cn } from "@/lib/cn";
  import { stageBar, stageBody, stageFrame, trashRing } from "@/shell-common/classes";
  import { showsCardId, showsCardIdLine, shownNumber } from "@/shell-common/strings";
  import { ZOOM_SWAP_ATTR } from "@/shell-common/zoomTransition";
  import { intoListeners, useDropMark } from "./drag.svelte";
  import { useCardMotion } from "./motion.svelte";
  import { STAGE_HEADING_ID } from "@/shell-common/stageHeading";
  import type { SvelteShell } from "./shell";
  import { useStage } from "./stage.svelte";
  import {
    contextMenuHandlers,
    type TitleRef,
    useTitleEditable,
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
  const titleEditable = useTitleEditable(shell, () => node);
  const { oncontextmenu } = contextMenuHandlers(shell, () => node.id);
  const rename = (value: string) => shell.actions.rename(node.id, value);
  const mark = useDropMark(shell, () => node.id);
  const bodyDrop = $derived(intoListeners(shell, node.id, "stage"));
  useCardMotion(() => main);
</script>

<main
  bind:this={main}
  aria-labelledby={STAGE_HEADING_ID}
  data-chlorofil-card={node.id}
  class={cn(stageFrame, frameClass)}
>
  <header
    {...barAttrs}
    class={stageBar(false)}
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
      <h1 id={STAGE_HEADING_ID} tabindex="-1" class="min-w-0 focus:outline-none">
        {#key node.id}
          <EditableText
            bind:this={title}
            value={node.title}
            editable={titleEditable.current}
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
