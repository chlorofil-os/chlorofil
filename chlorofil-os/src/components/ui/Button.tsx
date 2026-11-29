import { type ButtonHTMLAttributes, forwardRef } from "react";
import { cn } from "@/lib/cn";
import { buttonBase, buttonVariant } from "@/shell-common/classes";

type Variant = keyof typeof buttonVariant;

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  variant?: Variant;
  /** Default `button`; `submit` for a form's own button. */
  type?: "button" | "submit";
}

/** Text button for dialog footers and views; `disabled` mutes it. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", type = "button", className, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonBase, buttonVariant[variant], className)}
      {...rest}
    />
  );
});
