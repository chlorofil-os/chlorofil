type ClassValue = string | number | null | boolean | undefined | ClassValue[];

/**
 * Joins the truthy class values, in order. It does not resolve conflicts (no `tailwind-merge`):
 * for two utilities on the same property Tailwind applies the one later in its stylesheet, not
 * in the class list. So a consumer `className`, appended last on a frame (spec 05-shell §9), always
 * applies to a property the component does not set; to override one it does set, use the
 * important modifier (`!rounded-none`) or a variant the component does not use.
 */
export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  for (const v of inputs) {
    if (!v) continue;
    if (Array.isArray(v)) out.push(cn(...v));
    else out.push(String(v));
  }
  return out.join(" ");
}
