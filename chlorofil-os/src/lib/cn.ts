type ClassValue = string | number | null | boolean | undefined | ClassValue[];

/**
 * Joins the truthy class values. It does not resolve conflicts (no `tailwind-merge`): for two
 * utilities on the same property Tailwind applies the one later in its stylesheet, not in the class
 * list. To override a property a component sets, use the important modifier (`!rounded-none`) or a
 * variant the component does not use.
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
