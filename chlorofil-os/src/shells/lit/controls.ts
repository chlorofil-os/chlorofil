/** The Lit shell's icon buttons and decorative icons, as template functions. */
import { html, nothing, type TemplateResult } from "lit";
import { type IconRef, TIP_ATTR } from "@/core";
import { cn } from "@/lib/cn";
import { iconButton as iconButtonClass, iconButtonPad } from "@/shell-common/classes";
import type { IconResolver } from "@/shell-common/dom";
import { attrs as attrsOf, icon as iconOf } from "./element";

interface IconButtonOptions {
  readonly icon: string | IconRef;
  readonly label: string;
  readonly size?: keyof typeof iconButtonPad | undefined;
  readonly reason?: string | null | undefined;
  readonly resolver?: IconResolver | undefined;
  readonly buttonClass?: string | undefined;
  readonly attrs?: Readonly<Record<string, string | undefined>> | undefined;
  readonly onPress?: ((event: MouseEvent) => void) | undefined;
  readonly onKeyDown?: ((event: KeyboardEvent) => void) | undefined;
}

/** A record of attributes without the undefined ones. */
export function definedAttrs(
  record: Readonly<Record<string, string | undefined>> | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(record ?? {})) {
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/**
 * An icon button named by `label`, which is also its themed tooltip. With `reason` it stays
 * focusable but does nothing, and the reason shows in its tooltip. `attrs` are the button's other
 * attributes.
 */
export function iconButton(options: IconButtonOptions): TemplateResult {
  const size = options.size ?? "sm";
  const ref: IconRef = typeof options.icon === "string" ? { name: options.icon } : options.icon;
  const reason = options.reason ?? null;
  const onClick = (event: MouseEvent) => {
    if (!reason) options.onPress?.(event);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    options.onKeyDown?.(event);
  };
  return html`<button
    type="button"
    ${attrsOf({
      ...definedAttrs(options.attrs),
      [TIP_ATTR]: reason ? `${options.label}: ${reason}` : options.label,
    })}
    aria-label=${options.label}
    aria-description=${reason ?? nothing}
    aria-disabled=${reason ? "true" : nothing}
    class=${cn(iconButtonClass, iconButtonPad[size], options.buttonClass)}
    @click=${onClick}
    @keydown=${onKeyDown}
  >
    <span
      aria-hidden="true"
      class="contents"
      ${iconOf(ref, size === "md" ? 18 : 16, "", options.resolver)}
    ></span>
  </button>`;
}

/** A decorative icon of `px` with `cls`. */
export function iconSpan(
  ref: IconRef,
  px: number,
  cls: string,
  resolver: IconResolver | undefined,
): TemplateResult {
  return html`<span aria-hidden="true" class="contents" ${iconOf(ref, px, cls, resolver)}></span>`;
}
