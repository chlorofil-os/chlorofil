import { type ButtonHTMLAttributes, forwardRef } from "react";
import type { LucideIcon } from "lucide-react";
import { TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { iconButton, iconButtonPad } from "@/shell-common/classes";

export type IconComponent = LucideIcon;

/** `xs` (24px) is for thumbnail headers: 288px tiles cannot fit 28px buttons. */
type Size = "xs" | "sm" | "md";

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: IconComponent;
  label: string;
  size?: Size;
  /**
   * Set: the button is disabled for now, and this is why. It shows in the tooltip after the label
   * and is the `aria-description`.
   */
  disabledReason?: string | null | undefined;
}

const ICON_PX: Record<Size, number> = {
  xs: 16,
  sm: 16,
  md: 18,
};

/**
 * Disabled is `aria-disabled`, not the native attribute: the button stays in the tab order, so
 * keyboard and screen-reader users reach it and its reason, and clicks and keys do nothing.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    icon: Icon,
    label,
    size = "sm",
    className,
    disabled,
    disabledReason,
    onClick,
    onKeyDown,
    ...rest
  },
  ref,
) {
  const why = disabledReason ?? undefined;
  const off = !!why || disabled;
  return (
    <button
      ref={ref}
      type="button"
      {...{ [TIP_ATTR]: why ? `${label}: ${why}` : label }}
      aria-label={label}
      aria-description={why}
      aria-disabled={off ? "true" : undefined}
      onClick={off ? undefined : onClick}
      onKeyDown={off ? undefined : onKeyDown}
      className={cn(iconButton, iconButtonPad[size], className)}
      {...rest}
    >
      <Icon size={ICON_PX[size]} />
    </button>
  );
});
