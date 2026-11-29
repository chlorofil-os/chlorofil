import type { CardNode } from "@/core";
import type { IconComponent } from "@/components/ui";
import { resolveIcon } from "@/components/icons";
import { typeIconRef } from "@/shell-common/icons";

/**
 * A card's icon: its type's `IconRef` (spec 02-card-types §2.1), resolved by the shell; the
 * workspace root keeps `LayoutGrid` (DS §3.8); a type this build does not register gets the
 * unknown-type icon (`typeIconRef`).
 */
export function typeIconFor(node: CardNode): IconComponent {
  return resolveIcon(typeIconRef(node));
}
