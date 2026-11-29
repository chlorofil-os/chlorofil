<script lang="ts">
  /**
   * A collapsible panel section (spec 05-shell §2.3, APG disclosure): an `<h2>` button
   * (`<tree id>-heading`, `aria-expanded`, `aria-controls` its tree) that sets
   * `ui.panel.setSection`, then its tree (`children`); collapsed, an empty hidden tree keeps the
   * id. The button's text is the title alone, no whitespace around it, as React renders it.
   */
  import type { Snippet } from "svelte";
  import type { PanelSection } from "@/core";
  import { cn } from "@/lib/cn";
  import { focusRing, navSectionHeading } from "@/shell-common/classes";
  import { callUi } from "@/shell-common/controller";
  import { NAV_TREE_IDS } from "@/shell-common/tree";
  import type { SvelteShell } from "./shell";
  import Icon from "./Icon.svelte";

  let {
    shell,
    section,
    title,
    collapsed,
    children,
  }: {
    shell: SvelteShell;
    section: PanelSection;
    title: string;
    collapsed: boolean;
    children?: Snippet;
  } = $props();
  const treeId = $derived(NAV_TREE_IDS[section]);
  const chevron = { name: "chevron-down" };
  const toggle = () =>
    void callUi(shell.context, "ui.panel.setSection", { section, collapsed: !collapsed });
</script>

<section aria-labelledby={`${treeId}-label`} class="mt-2 first:mt-0">
  <h2 id={`${treeId}-label`}>
    <button
      id={`${treeId}-heading`}
      type="button"
      aria-expanded={collapsed ? "false" : "true"}
      aria-controls={treeId}
      class={cn(navSectionHeading, focusRing)}
      onclick={toggle}
      ><Icon
        icon={chevron}
        px={12}
        iconClass={cn("shrink-0 transition-transform", collapsed && "-rotate-90")}
        resolver={shell.iconResolver}
      />{title}</button
    >
  </h2>
  {#if collapsed}
    <div id={treeId} role="tree" aria-label={title} hidden></div>
  {:else}
    {@render children?.()}
  {/if}
</section>
