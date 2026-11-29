<script lang="ts">
  /**
   * The card path (spec 05-shell §2.2, 10-shell-conformance §3.4 "Card path"), as the React
   * shell's `WorkspaceBreadcrumb`: root .. current, ancestors as buttons (`data-crumb`), the
   * current card as text (`aria-current="page"`), with `chrome.crumbTrail` the forward trail after
   * it dimmed. Every separator is a crumb menu of the preceding card's children (`CrumbMenu`);
   * folded ancestors sit in a `…` menu of the hidden path. Never wraps; what is shown and folded is
   * crumbs.svelte.ts `useBreadcrumb`'s. A crumb navigates as a zoom. The browser keeps its own
   * context menu here. Each crumb is a drop target that appends the dropped card to its card (spec
   * 03-views §4), ringed while it would; every crumb but the current one is spring-loaded: a card
   * drag resting on it zooms there (decision 192).
   */
  import { cn } from "@/lib/cn";
  import { NATIVE_MENU_ATTR } from "@/lib/dom";
  import { controllerState } from "@/bindings/svelte";
  import { CRUMB_MENU_HEIGHT } from "@/shell-common/breadcrumb";
  import {
    crumb,
    crumbCurrent,
    crumbForward,
    crumbList,
    crumbMore,
    crumbNav,
    nestRing,
  } from "@/shell-common/classes";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import { useBreadcrumb } from "./crumbs.svelte";
  import { crumbListeners } from "./drag.svelte";
  import { useMenuButton } from "./menu.svelte";
  import CrumbMenu from "./CrumbMenu.svelte";
  import PopupMenu from "./PopupMenu.svelte";

  let { shell, navClass }: { shell: SvelteShell; navClass?: string | undefined } = $props();
  const { strings } = shell.context.config;
  let nav: HTMLElement | undefined = $state();
  let list: HTMLElement | undefined = $state();
  const path = useBreadcrumb(
    shell,
    () => nav,
    () => list,
  );
  const more = useMenuButton();
  const navAttrs = { [NATIVE_MENU_ATTR]: "" };
  const navigate = (to: string) => shell.actions.navigate(to);
  const focusId = workspaceCurrent(shell.context.store, (state) => state.ui.focusId);
  const highlightId = controllerState(shell.drag, (now) => now.nest?.id ?? null);
  const drop = (id: string) => crumbListeners(shell, id, focusId.current);
  const ringed = (id: string) => (id === highlightId.current ? nestRing : undefined);
</script>

{#if path.current}
  {@const current = path.current}
  <nav bind:this={nav} aria-label={strings.cardPath} {...navAttrs} class={cn(crumbNav, navClass)}>
    <ol bind:this={list} class={crumbList}>
      {#each path.items as item (item.kind === "crumb" ? item.crumb.id : "more")}
        <li class={cn("flex min-w-0 items-center", item.kind === "more" ? "shrink-0" : "shrink-[4]")}>
          <CrumbMenu {shell} at={path.owners(item.at)} />
          {#if item.kind === "more"}
            <button
              type="button"
              {...more.aria}
              aria-label={strings.showHiddenPath}
              title={strings.showHiddenPath}
              class={crumbMore}
              onclick={more.onClick}
              onkeydown={more.onKeydown}
            >
              …
            </button>
            {#if more.open && more.opener}
              <PopupMenu
                id={more.id}
                label={strings.hiddenPath}
                entries={path.moreEntries()}
                anchor={more.opener}
                initialFocus={more.open}
                heightClass={CRUMB_MENU_HEIGHT}
                opener={more.opener}
                resolver={shell.iconResolver}
                onclose={() => more.close()}
              />
            {/if}
          {:else}
            <button
              type="button"
              data-crumb=""
              title={item.crumb.title}
              {...drop(item.crumb.id)}
              class={cn(crumb, ringed(item.crumb.id))}
              onclick={() => navigate(item.crumb.id)}
            >
              {item.crumb.title}
            </button>
          {/if}
        </li>
      {/each}
      <li class="flex min-w-0 shrink items-center">
        <CrumbMenu {shell} at={path.owners(path.crumbs.length - 1)} />
        <span
          aria-current="page"
          title={current.title}
          {...drop(current.id)}
          class={cn(crumbCurrent, ringed(current.id))}>{current.title}</span
        >
      </li>
      {#each path.forward as next, i (next.id)}
        <li class="flex min-w-0 shrink-[8] items-center">
          <CrumbMenu {shell} at={path.owners(path.crumbs.length + i)} />
          <button
            type="button"
            title={next.title}
            {...drop(next.id)}
            class={cn(crumbForward, ringed(next.id))}
            onclick={() => navigate(next.id)}
          >
            {next.title}
          </button>
        </li>
      {/each}
    </ol>
  </nav>
{/if}
