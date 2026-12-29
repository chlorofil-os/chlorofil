/**
 * An icon button named by `label`, which is also its themed tooltip. With `reason` it stays
 * focusable but does nothing, and the reason shows in its tooltip. Other attributes go to the
 * `<button>`.
 *
 * @jsxImportSource solid-js
 */
import { type JSX, splitProps } from "solid-js";
import { type IconRef, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { iconButton, iconButtonPad } from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import { Icon } from "./Icon";

/** `IconButton`'s own props; the rest are the button's. */
interface IconButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
  icon: string | IconRef;
  label: string;
  size?: keyof typeof iconButtonPad | undefined;
  reason?: string | null | undefined;
  resolver?: IconResolver | undefined;
  buttonClass?: string | undefined;
  onPress?: ((event: MouseEvent) => void) | undefined;
  [attribute: `data-${string}`]: string | undefined;
}

export function IconButton(props: IconButtonProps): JSX.Element {
  const [own, rest] = splitProps(props, [
    "icon",
    "label",
    "size",
    "reason",
    "resolver",
    "buttonClass",
    "onPress",
  ]);
  const size = () => own.size ?? "sm";
  const iconRef = (): IconRef => (typeof own.icon === "string" ? { name: own.icon } : own.icon);
  const onClick = (event: MouseEvent) => {
    if (!own.reason) own.onPress?.(event);
  };
  return (
    <button
      type="button"
      {...rest}
      aria-label={own.label}
      {...{ [TIP_ATTR]: own.reason ? `${own.label}: ${own.reason}` : own.label }}
      aria-description={own.reason ?? undefined}
      aria-disabled={own.reason ? "true" : undefined}
      class={cn(iconButton, iconButtonPad[size()], own.buttonClass)}
      on:click={onClick}
    >
      <Icon icon={iconRef()} px={size() === "md" ? 18 : 16} resolver={own.resolver} />
    </button>
  );
}
