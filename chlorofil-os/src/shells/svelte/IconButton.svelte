<script lang="ts">
  /**
   * An icon button named by `label`, which is also its themed tooltip. With `reason` it stays
   * focusable but does nothing, and the reason shows in its tooltip. Other attributes go to the
   * `<button>`.
   */
  import { type IconRef, TIP_ATTR } from "@/core";
  import { cn } from "@/lib/cn";
  import { iconButton, iconButtonPad } from "@/shell-common/classes";
  import type { IconResolver } from "@/shell-common/dom";
  import Icon from "./Icon.svelte";

  let {
    icon,
    label,
    size = "sm",
    reason = null,
    resolver,
    buttonClass = "",
    onclick,
    ...rest
  }: {
    icon: string | IconRef;
    label: string;
    size?: keyof typeof iconButtonPad;
    reason?: string | null | undefined;
    resolver?: IconResolver | undefined;
    buttonClass?: string;
    onclick?: (event: MouseEvent) => void;
    [attribute: string]: unknown;
  } = $props();
  const iconRef = $derived<IconRef>(typeof icon === "string" ? { name: icon } : icon);
  const attrs = $derived({
    [TIP_ATTR]: reason ? `${label}: ${reason}` : label,
    "aria-description": reason ?? undefined,
    "aria-disabled": reason ? "true" : undefined,
  });
  const onClick = (event: MouseEvent) => {
    if (!reason) onclick?.(event);
  };
</script>

<button
  type="button"
  {...rest}
  aria-label={label}
  {...attrs}
  class={cn(iconButton, iconButtonPad[size], buttonClass)}
  onclick={onClick}
>
  <Icon icon={iconRef} px={size === "md" ? 18 : 16} {resolver} />
</button>
