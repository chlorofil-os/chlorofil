<script lang="ts">
  /**
   * An icon (DS §3.8) the Svelte shell draws: `{ svg }` sanitised inline, a name from the mount's
   * `iconResolver`, else the name's glyph (shell-common/dom.ts `iconElement`), decorative.
   */
  import type { IconRef } from "@/core";
  import { iconElement, type IconResolver } from "@/shell-common/dom";

  let {
    icon,
    px = 16,
    iconClass = "",
    resolver,
  }: {
    icon: IconRef;
    px?: number;
    iconClass?: string;
    resolver?: IconResolver | undefined;
  } = $props();
  let box: HTMLElement | undefined = $state();

  $effect(() => {
    box?.replaceChildren(iconElement(icon, resolver, px, iconClass));
  });
</script>

<span bind:this={box} aria-hidden="true" class="contents"></span>
