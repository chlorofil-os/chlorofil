/**
 * An icon button (spec 05-shell §4.1), as the React shell's `IconButton`: named by `label`, which
 * is also its themed tooltip (`data-chlorofil-tip`, §6.4). With `reason` it is disabled for now
 * (`aria-disabled`, still in the tab order, decision 67): the reason follows the label in the
 * tooltip and is its `aria-description`, and a click does nothing. Other attributes and native
 * event handlers (`on:…`) go to the `<button>`. `icon` is an icon name or an `IconRef` (a type
 * entry's own icon).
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
export interface IconButtonProps extends JSX.ButtonHTMLAttributes<HTMLButtonElement> {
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
