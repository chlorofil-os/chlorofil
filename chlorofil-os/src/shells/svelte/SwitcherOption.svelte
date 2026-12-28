<script lang="ts">
  /**
   * A quick switcher row (spec 05-shell §2.7, §7), as the React shell's `SwitcherOption`: a card
   * with its type icon, the match in `font-semibold`, "Current", its summary badge and the parent
   * path truncated from the start; or a command with its target. A `role="option"` named as
   * switcherView.ts `optionView` gives; the pointer moving over it makes it active, a click chooses it.
   */
  import { cn } from "@/lib/cn";
  import { summaryBadge, summaryBadgeTone } from "@/shell-common/classes";
  import type { Option } from "@/shell-common/switcher";
  import { workspaceCurrent } from "./reactive.svelte";
  import type { SvelteShell } from "./shell";
  import { optionView } from "@/shell-common/switcherView";
  import Icon from "./Icon.svelte";

  let {
    shell,
    id,
    option,
    active,
    onhover,
    onchoose,
  }: {
    shell: SvelteShell;
    id: string;
    option: Option;
    active: boolean;
    onhover?: () => void;
    onchoose?: () => void;
  } = $props();
  const tree = workspaceCurrent(shell.context.store, (state) => state.tree);
  const strings = $derived(shell.context.config.strings);
  const view = $derived(optionView(option, tree.current, strings));
  const terminal = { name: "square-terminal" };
  const row = $derived(
    cn(
      "flex cursor-pointer items-start gap-2.5 rounded-sm px-3 py-2",
      active && "bg-accent text-accent-foreground",
    ),
  );
  const muted = $derived(active ? "text-accent-foreground" : "text-muted-foreground");
</script>

<div
  {id}
  role="option"
  aria-selected={active ? "true" : "false"}
  aria-label={view.label}
  class={row}
  onpointermove={() => onhover?.()}
  onclick={() => onchoose?.()}
>
  {#if view.kind === "command"}
    <Icon
      icon={terminal}
      px={16}
      iconClass="mt-0.5 shrink-0 text-muted-foreground"
      resolver={shell.iconResolver}
    />
    <div class="min-w-0 flex-1 truncate text-sm text-foreground">
      {view.title[0]}{#if view.title[1]}<span class="font-semibold">{view.title[1]}</span
        >{/if}{view.title[2]}{#if view.target}<span class={muted}>{` · ${view.target}`}</span>{/if}
    </div>
  {:else}
    <Icon
      icon={view.icon}
      px={16}
      iconClass="mt-0.5 shrink-0 text-muted-foreground"
      resolver={shell.iconResolver}
    />
    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center gap-2">
        <span class="min-w-0 truncate text-sm text-foreground"
          >{view.title[0]}{#if view.title[1]}<span class="font-semibold">{view.title[1]}</span
            >{/if}{view.title[2]}</span
        >
        {#if view.current}
          <span
            class="shrink-0 rounded-sm bg-primary px-1.5 text-[11px] font-medium text-primary-foreground"
            >{strings.switcherCurrent}</span
          >
        {/if}
        {#if view.badge}
          <span
            data-summary-badge=""
            title={view.badge.text}
            class={cn(summaryBadge, summaryBadgeTone[view.badge.tone], "ml-auto")}
            >{view.badge.text}</span
          >
        {/if}
      </div>
      {#if view.snippet}
        <div class={cn("truncate text-xs", muted)}>
          {view.snippet[0]}{#if view.snippet[1]}<span class="font-semibold"
              >{view.snippet[1]}</span
            >{/if}{view.snippet[2]}
        </div>
      {/if}
      {#if view.location}
        <div class={cn("truncate text-left text-xs [direction:rtl]", muted)}>
          <span dir="ltr" class="[unicode-bidi:isolate]">{view.location}</span>
        </div>
      {/if}
    </div>
  {/if}
</div>
