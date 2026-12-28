<script lang="ts">
  /**
   * The Svelte shell on a booted workspace (spec 05-shell §1.2, 10-shell-conformance §3.1–3.2):
   * the workspace root (`data-chlorofil-workspace`, `data-shell-layout`, the drag opacities of
   * `chrome`), where the outbound events are dispatched and the inbound ones handled; the
   * navigation panel and the stage in the layout's frame (`cards`: the panel a card left of the
   * stage, the toggle and the breadcrumb leading the stage title bar, `[⋯]` ending it; `classic`:
   * the top bar, then the panel beside the stage row, overlaying below the top bar); the dock (spec
   * 05-shell §1.4) right of the stage at ≥ 1024px, else over the stage card's body (its `overlay`
   * snippet); the bell left of `[⋯]` while the backend offers notifications (spec 05-shell §5.3);
   * the storage banner and the page-hold indicator (`Banners.svelte`, §1.3, §1.5) under the stage
   * title bar in `cards`, in the top bar in `classic`; the open card menu, the quick switcher, the
   * dialogs of the dialog queue and Manage workspaces (`Dialogs.svelte`), the reorder line of a
   * card drag (spec 03-views §4), the live region of the announcements (§6.1) and the toast stack
   * (§5.1). The keyboard shortcuts' controller runs while it is mounted (§2.6, §6.2). The shell
   * model (shell.ts) is made once per boot; its controllers start when the component mounts
   * (decision 233 `controllerStart`), the shell tools last (and again on `capsVersion`, when the
   * backend's capabilities arrive late), and the body renders once those are registered (no
   * control paints disabled for a tool that is not there yet); then the rest starts on the
   * mounted root. A layout switch that leaves nothing focused (its `[⋯]` went with the old layout)
   * focuses the new layout's `[⋯]`.
   */
  import { onMount } from "svelte";
  import { selectShellLayout } from "@/core";
  import { controllerStart, controllerState } from "@/bindings/svelte";
  import { nothingFocused } from "@/lib/dom";
  import { cn } from "@/lib/cn";
  import type { Boot } from "@/shell-common/boot";
  import { shellRoot, shellStageRow } from "@/shell-common/classes";
  import type { CardMenuRequest } from "@/shell-common/menuController";
  import { dragStyleOf } from "@/shell-common/strings";
  import { styleText } from "./dom";
  import { watch, workspaceCurrent } from "./reactive.svelte";
  import { createSvelteShell, type SvelteShellOptions } from "./shell";
  import { WORKSPACE_MENU_BUTTON_ATTR } from "@/shell-common/workspaceMenuEntries";
  import Banners from "./Banners.svelte";
  import Breadcrumb from "./Breadcrumb.svelte";
  import CardMenu from "./CardMenu.svelte";
  import Dialogs from "./Dialogs.svelte";
  import DockedCard from "./DockedCard.svelte";
  import InboxButton from "./InboxButton.svelte";
  import NavPanel from "./NavPanel.svelte";
  import PanelToggle from "./PanelToggle.svelte";
  import QuickSwitcher from "./QuickSwitcher.svelte";
  import ReorderLine from "./ReorderLine.svelte";
  import Stage from "./Stage.svelte";
  import ToastStack from "./ToastStack.svelte";
  import TopBar from "./TopBar.svelte";
  import WorkspaceMenu from "./WorkspaceMenu.svelte";

  let { boot, options }: { boot: Boot; options: SvelteShellOptions } = $props();
  const shell = createSvelteShell(boot, options);
  const { store, layout } = shell.context;
  const shellLayout = workspaceCurrent(store, (state) => selectShellLayout(state, layout));
  const announcement = controllerState(shell.announcer, (now) => now.text);
  const ready = controllerState(shell.shellTools, (now) => now.ready);
  const menuRequest = controllerState(shell.cardMenu, (now) => now.request);
  const dockOverlay = controllerState(shell.dock, (now) => now.overlay);
  const inbox = controllerState(shell.inbox, (now) => now.model);
  const dragStyle = styleText(dragStyleOf(options.chrome));
  let root: HTMLElement | undefined = $state();
  const requestKeys = new WeakMap<object, number>();
  let requests = 0;
  const keyOf = (request: CardMenuRequest<HTMLElement>) => {
    let key = requestKeys.get(request);
    if (key === undefined) {
      requests += 1;
      key = requests;
      requestKeys.set(request, key);
    }
    return key;
  };
  onMount(() => {
    const stops = [
      shell.panel,
      shell.dock,
      ...(shell.bottomDock ? [shell.bottomDock] : []),
      shell.stage,
      shell.switcher,
      shell.cardMenu,
      shell.actions,
      shell.dialogs,
      shell.inbox,
      shell.toasts,
      shell.announcer,
      shell.drag,
      shell.tileResize,
      shell.keys,
    ].map((controller) => controllerStart(controller));
    stops.push(controllerStart(shell.shellTools, { restartOn: shell.capsVersion }));
    return () => {
      for (const stop of stops.reverse()) stop();
    };
  });
  onMount(() => (root ? shell.start(root) : undefined));
  watch(
    () => shellLayout.current,
    () => {
      if (!nothingFocused()) return;
      root?.querySelector<HTMLElement>(`[${WORKSPACE_MENU_BUTTON_ATTR}]`)?.focus();
    },
  );
</script>

<div
  bind:this={root}
  data-chlorofil-workspace=""
  data-shell-layout={shellLayout.current}
  class={shellRoot[shellLayout.current]}
  style={dragStyle}
>
  {#if ready.current}
    {#snippet cardsRow()}
      <div class={shellStageRow.cards}>
        <NavPanel {shell} />
        <Stage {shell}>
          {#snippet leading()}
            <PanelToggle {shell} />
            <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
            <Breadcrumb {shell} />
            <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
          {/snippet}
          {#snippet trailing()}
            <span aria-hidden="true" class="h-5 w-px shrink-0 bg-border"></span>
            {#if inbox.current}
              <InboxButton {shell} inbox={inbox.current} />
            {/if}
            <WorkspaceMenu {shell} />
          {/snippet}
          {#snippet banner()}
            <Banners {shell} />
          {/snippet}
          {#snippet overlay()}
            {#if dockOverlay.current}
              <DockedCard {shell} overlay />
            {/if}
          {/snippet}
        </Stage>
        {#if !dockOverlay.current}
          <DockedCard {shell} />
        {/if}
      </div>
    {/snippet}
    {#if shellLayout.current === "cards"}
      {#if shell.bottomDock}
        <div class="flex min-h-0 flex-1 flex-col gap-2">
          {@render cardsRow()}
          <DockedCard {shell} controller={shell.bottomDock} />
        </div>
      {:else}
        {@render cardsRow()}
      {/if}
    {:else}
      {#snippet classicRow()}
        <Stage {shell}>
          {#snippet overlay()}
            {#if dockOverlay.current}
              <DockedCard {shell} overlay />
            {/if}
          {/snippet}
        </Stage>
        {#if !dockOverlay.current}
          <DockedCard {shell} />
        {/if}
      {/snippet}
      <TopBar {shell} />
      <div class="flex min-h-0 flex-1">
        <NavPanel {shell} belowTopBar />
        {#if shell.bottomDock}
          <div class={cn(shellStageRow.classic, "min-h-0 flex-col")}>
            <div class="flex min-h-0 flex-1 gap-2">
              {@render classicRow()}
            </div>
            <DockedCard {shell} controller={shell.bottomDock} />
          </div>
        {:else}
          <div class={shellStageRow.classic}>
            {@render classicRow()}
          </div>
        {/if}
      </div>
    {/if}
    {#if menuRequest.current}
      {@const request = menuRequest.current}
      {#key keyOf(request)}
        <CardMenu {shell} {request} />
      {/key}
    {/if}
    <QuickSwitcher {shell} />
    <ReorderLine {shell} />
  {/if}
  <Dialogs {shell} />
  <div aria-live="polite" class="sr-only">{announcement.current}</div>
  <ToastStack {shell} />
</div>
