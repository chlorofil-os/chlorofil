import type { CardNode } from "@/core";
import type { IconComponent } from "@/components/ui";
import { resolveIcon } from "@/components/icons";
import { typeIconRef } from "@/shell-common/icons";

export function typeIconFor(node: CardNode): IconComponent {
  return resolveIcon(typeIconRef(node));
}
