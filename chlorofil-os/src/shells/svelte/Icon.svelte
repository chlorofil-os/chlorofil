<script lang="ts">
  /**
   * A decorative icon: sanitised inline SVG, a name from the mount's `iconResolver`, or the name's
   * glyph.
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
